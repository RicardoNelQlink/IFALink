import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installSessionGuard } from '../../router/guard'
import { useNoticeStore } from '../../stores/notices'
import { useSessionStore } from '../../stores/session'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { fakeAuth, sampleMe, seedSession } from '../../test/session'
import { paymentItem, policyView, POLICY_ID } from './fixtures'
import PaymentUpdateCreateView from './PaymentUpdateCreateView.vue'
import { nextNavigation, preloadRoutes } from '../../test/router'

const mounted: VueWrapper[] = []

const PREVIEW = { status: 'Calculated', amount: 108.55, manualRevenueRequired: false, rateSetVersionNo: 7, submissionDate: '2026-11-01' }

function api(options: { policy?: unknown; preview?: unknown; post?: (body: Record<string, unknown>) => unknown } = {}): FakeApi {
  return installFakeApi((path, body) => {
    if (body !== undefined) {
      return options.post === undefined ? paymentItem('p1') : options.post(body as Record<string, unknown>)
    }
    if (path.endsWith('/payments/original-amount')) {
      if (options.preview instanceof Error) {
        throw options.preview
      }
      return options.preview ?? PREVIEW
    }
    if (options.policy instanceof Error) {
      throw options.policy
    }
    return options.policy ?? policyView()
  })
}

async function open(permissions = ['content.view', 'payment.update']) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/policies/${POLICY_ID}/payments/new`)
  const wrapper = mount(PaymentUpdateCreateView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

/** The `requestId` of every create the screen sent, in order. */
function requestIds(fake: FakeApi): unknown[] {
  return fake.post.mock.calls.map((call) => (call[1] as { requestId?: unknown }).requestId)
}

function input(wrapper: VueWrapper, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for')
  return wrapper.get(`#${id ?? 'missing'}`)
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/policies/${POLICY_ID}`))

describe('PaymentUpdateCreateView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E03_R14_TheScreen_ShowsThePolicyReadOnly_AndTheCurrentStatusPreSelected', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('Add a payment update to the policy')
    expect((input(wrapper, 'Policy number').element as HTMLInputElement).value).toBe('P-0001')
    expect(input(wrapper, 'Policy number').attributes('disabled')).toBeDefined()
    expect((input(wrapper, 'Policy ID').element as HTMLInputElement).value).toBe('000001')
    expect(input(wrapper, 'Original Amount').attributes('disabled')).toBeDefined()
    expect((input(wrapper, 'Policy status').element as HTMLSelectElement).value).toBe('Accepted')
    const options = input(wrapper, 'Policy status').findAll('option').map((option) => option.text())
    expect(options).toContain('Cancelled')
    expect(options).not.toContain('Upgrade')
    expect(wrapper.text()).not.toContain('Actual')
    // Frame 07: the read-only policy fields say they are set by the system, and the button names what it saves.
    expect(wrapper.findAll('.form-field__hint, [id$="-hint"]').filter((hint) => hint.text() === 'Set by the system')).toHaveLength(2)
    expect(wrapper.get('button[type="submit"]').text()).toBe('Save payment update')
  })

  it('E03_R14_E16_R02_OriginalAmount_ShowsTheFigureTheCalculatorGivesNow_WithItsRateSetVersionAndSubmissionDate', async () => {
    const fake = api()
    const { wrapper } = await open()

    expect(fake.get.mock.calls.map(([path]) => path)).toContain(`/api/policies/${POLICY_ID}/payments/original-amount`)
    expect((input(wrapper, 'Original Amount').element as HTMLInputElement).value).toBe('R 108.55')
    expect(wrapper.text()).toContain('Calculated from rate set version 7, in force on the submission date (01 Nov 2026). Fixed when the update is saved.')
    expect(wrapper.text()).not.toContain('Manual revenue required')
  })

  it('E16_R12_OriginalAmount_ForANoFormulaRow_ShowsManualRevenueRequired_AndTheZeroTheUpdateWouldStore', async () => {
    api({ preview: { ...PREVIEW, amount: 0, manualRevenueRequired: true } })
    const { wrapper } = await open()

    expect((input(wrapper, 'Original Amount').element as HTMLInputElement).value).toBe('R 0.00')
    expect(wrapper.text()).toContain('Manual revenue required')
    expect(wrapper.text()).toContain('Capture the AH override on the Commissions Calculator; until then the update stores R 0.00.')
  })

  it('E16_R03_OriginalAmount_WithoutASubmissionDateOrRates_SaysWhyThereIsNone', async () => {
    api({ preview: { status: 'SubmissionDateRequired', amount: null, manualRevenueRequired: false, rateSetVersionNo: null, submissionDate: null } })
    const first = await open()
    expect((input(first.wrapper, 'Original Amount').element as HTMLInputElement).value).toBe('')
    expect(first.wrapper.text()).toContain('Not calculated: the policy has no submission date. The update is saved without an Original Amount.')

    api({ preview: { status: 'RatesNotConfigured', amount: null, manualRevenueRequired: false, rateSetVersionNo: null, submissionDate: '2026-11-01' } })
    const second = await open()
    expect(second.wrapper.text()).toContain('Not calculated: no rates are configured for the submission date.')
  })

  it('E03_R14_OriginalAmount_ThatCannotBeRead_LeavesTheFormUsable_AndOffersTryAgain', async () => {
    const fake = api({ preview: problem(500, 'server.error', 'Something went wrong.') })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('The amount could not be shown. It is still calculated and fixed when the update is saved.')
    expect(wrapper.find('form').exists()).toBe(true)
    const retry = wrapper.findAll('button').find((button) => button.text() === 'Try again')
    expect(retry).toBeDefined()
    const before = fake.get.mock.calls.length
    await retry?.trigger('click')
    await flushPromises()
    expect(fake.get.mock.calls.length).toBe(before + 1)
  })

  it('E03_R14_APolicyWithoutANumber_ShowsItNotYetIssued', async () => {
    api({ policy: policyView({ policyNumber: null }) })
    const { wrapper } = await open()

    expect((input(wrapper, 'Policy number').element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).toContain('Not yet issued')
  })

  it('E03_AC23_SavingWithNothingEntered_SendsAnEmptyUpdate_AndReturnsToThePaymentsTab', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith(`/api/policies/${POLICY_ID}/payments`, expect.objectContaining({ paymentAmount: null, paymentDate: null, policyStatus: null }), expect.anything())
    await navigated
    expect(router.currentRoute.value.fullPath).toBe(`/policies/${POLICY_ID}?tab=payments`)
  })

  it('E03_AC23_AnAmountOfZero_IsMarkedAndNothingIsSent', async () => {
    const fake = api()
    const { wrapper } = await open()

    await input(wrapper, 'Payment amount').setValue('0.00')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Payment amount must be an amount in rand greater than 0')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-paymentAmount"]').text()).toContain('Payment amount must be an amount in rand greater than 0')
    expect(document.activeElement).toBe(summary.element)
  })

  it('ADR0040_EverySave_CarriesARequestId_AndADoubleSubmitSendsOneRequest', async () => {
    let release: () => void = () => undefined
    const pending = new Promise<void>((resolve) => { release = resolve })
    const fake = api({ post: () => pending.then(() => paymentItem('p1')) })
    const { wrapper } = await open()

    void wrapper.get('form').trigger('submit')
    void wrapper.get('form').trigger('submit')
    await flushPromises()
    release()
    await flushPromises()

    expect(fake.post).toHaveBeenCalledTimes(1)
    expect(requestIds(fake)).toHaveLength(1)
    expect(requestIds(fake)[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  })

  it('ADR0040_ARetryAfterAFailedRequest_KeepsTheRequestId', async () => {
    let calls = 0
    const fake = api({
      post: () => {
        calls += 1
        if (calls === 1) {
          throw problem(0, 'network.unreachable', 'The server could not be reached.')
        }
        return paymentItem('p1')
      },
    })
    const { wrapper } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('The server could not be reached.')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const ids = requestIds(fake)
    expect(ids).toHaveLength(2)
    expect(ids[1]).toBe(ids[0])
  })

  it('ADR0040_ASuccessMakesANewRequestId_AndAFreshFormHasItsOwn', async () => {
    const random = vi.spyOn(crypto, 'randomUUID')
    const fake = api()
    const { wrapper } = await open()
    expect(random).toHaveBeenCalledTimes(1)

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(random).toHaveBeenCalledTimes(2)
    const second = await open()
    await second.wrapper.get('form').trigger('submit')
    await flushPromises()

    const ids = requestIds(fake)
    expect(ids).toHaveLength(2)
    expect(ids[1]).not.toBe(ids[0])
    random.mockRestore()
  })

  it('ADR0040_ARepeatedRequestAnsweredWithTheFirstUpdate_IsASuccess', async () => {
    const fake = api({ post: () => paymentItem('p1') })
    const { wrapper, router } = await open()

    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledTimes(1)
    await navigated
    expect(router.currentRoute.value.fullPath).toBe(`/policies/${POLICY_ID}?tab=payments`)
    expect(wrapper.find('.error-summary').exists()).toBe(false)
  })

  it('ADR0040_AReplayAnsweredWith200_LeavesANoticeForThePolicyScreen', async () => {
    const fake = api()
    fake.post.mockImplementationOnce((_path, _body, options) => {
      options?.onStatus?.(200)
      return Promise.resolve(paymentItem('p1'))
    })
    const { wrapper, router } = await open()

    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    await navigated
    expect(router.currentRoute.value.fullPath).toBe(`/policies/${POLICY_ID}?tab=payments`)
    expect(useNoticeStore().notice?.text).toContain('already been recorded')
  })

  it('ADR0040_ANewSaveAnsweredWith201_LeavesNoNotice', async () => {
    const fake = api()
    fake.post.mockImplementationOnce((_path, _body, options) => {
      options?.onStatus?.(201)
      return Promise.resolve(paymentItem('p1'))
    })
    const { wrapper, router } = await open()

    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    await navigated
    expect(router.currentRoute.value.fullPath).toBe(`/policies/${POLICY_ID}?tab=payments`)
    expect(useNoticeStore().notice).toBeNull()
  })

  it('ADR0040_ARequestIdReused_IsExplained_AndTheNextSaveUsesANewOne', async () => {
    let calls = 0
    const fake = api({
      post: () => {
        calls += 1
        if (calls === 1) {
          throw problem(409, 'request.reused', 'The request identifier was already used.')
        }
        return paymentItem('p1')
      },
    })
    const { wrapper } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('request identifier was already used for another policy or by another user')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const ids = requestIds(fake)
    expect(ids).toHaveLength(2)
    expect(ids[1]).not.toBe(ids[0])
  })

  it('E03_AC09_ChoosingLapse_EnablesAndRequiresTheLapseFields_AndSendsThem', async () => {
    const fake = api()
    const { wrapper } = await open()
    expect(input(wrapper, 'Lapse amount').element.matches(':disabled')).toBe(true)

    await input(wrapper, 'Policy status').setValue('Lapse')
    expect(input(wrapper, 'Lapse amount').element.matches(':disabled')).toBe(false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Lapse Amount is required')

    await input(wrapper, 'Lapse amount').setValue('40')
    await input(wrapper, 'Lapse date').setValue('2026-10-30')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/policies/${POLICY_ID}/payments`, expect.objectContaining({ policyStatus: 'Lapse', lapseAmount: 40, lapseDate: '2026-10-30' }), expect.anything())
  })

  it('E03_AC10_ChoosingNotTakenUp_ShowsTheReasonCategory_AndTextForOther', async () => {
    api({ policy: policyView({ status: 'Outstanding' }) })
    const { wrapper } = await open()
    expect(wrapper.text()).not.toContain('NTU category')

    await input(wrapper, 'Policy status').setValue('NotTakenUp')
    expect(wrapper.text()).toContain('NTU category')
    await input(wrapper, 'NTU category').setValue('Other')
    expect(wrapper.text()).toContain('Reason for NTU Other')
  })

  it('E03_AC19_AnApiRefusal_IsShownOnTheFieldAndNothingIsLost', async () => {
    api({
      post: () => {
        throw problem(400, 'validation.failed', 'The request is not valid.', { policyStatus: ['Cancelled can be set only on an Accepted policy.'] })
      },
      policy: policyView({ status: 'Outstanding' }),
    })
    const { wrapper } = await open()

    await input(wrapper, 'Policy status').setValue('Cancelled')
    await input(wrapper, 'Comment').setValue('Kept')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Cancelled can be set only on an Accepted policy.')
    expect((input(wrapper, 'Comment').element as HTMLInputElement).value).toBe('Kept')
    expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
  })

  it('PaymentUpdateCreateView_AFailedRead_ShowsTheErrorWithRetry', async () => {
    api({ policy: problem(500, 'internal', 'The policy could not be read.') })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('The policy could not be read.')
    expect(wrapper.text()).toContain('Try again')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('PaymentUpdateCreateView_APolicyOutsideTheCallersScope_IsNotFound', async () => {
    api({ policy: problem(404, 'policy.not-found', 'The policy was not found.') })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('Policy not found')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('E03_AC11_WithoutPaymentUpdate_TheRouteIsNotPermitted', async () => {
    installFakeApi(() => sampleMe({ permissions: ['system.access', 'content.view'] }))
    const router = createAppRouter(createMemoryHistory())
    installSessionGuard(router, { auth: fakeAuth(), session: useSessionStore() })

    await router.push(`/policies/${POLICY_ID}/payments/new`)

    expect(router.currentRoute.value.name).toBe('not-permitted')
  })

  it('IFALink_kd7_PaymentUpdate_UnsavedChange_IsReportedUntilSavedOrUnmounted', async () => {
    api()
    const { wrapper } = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await input(wrapper, 'Payment amount').setValue('1200')
    expect(hasUnsavedChanges()).toBe(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd7_PaymentUpdate_UnsavedChange_IsDroppedWhenTheScreenIsUnmounted', async () => {
    api()
    const { wrapper } = await open()

    await input(wrapper, 'Payment amount').setValue('1200')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })
})

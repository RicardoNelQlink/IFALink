import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { paymentItem, POLICY_ID } from './fixtures'
import PaymentUpdateEditView from './PaymentUpdateEditView.vue'
import { nextNavigation, preloadRoutes } from '../../test/router'

const mounted: VueWrapper[] = []
const PAYMENT_ID = '00000000-0000-4000-8000-000000000f01'
const OTHER_ID = '00000000-0000-4000-8000-000000000f02'

/** The API reads one update by its id (UX-07): an id the policy does not have is answered 404 payment-update.not-found. */
function api(items = [paymentItem(OTHER_ID), paymentItem(PAYMENT_ID, { comment: 'Query raised' })]): FakeApi {
  return installFakeApi((path, body) => {
    if (body !== undefined) {
      return paymentItem(PAYMENT_ID)
    }
    const found = items.find((item) => path === `/api/policies/${POLICY_ID}/payments/${item.id}`)
    if (found === undefined) {
      throw problem(404, 'payment-update.not-found', 'The payment update was not found.')
    }
    return found
  })
}

async function open() {
  seedSession(sampleMe({ permissions: ['content.view', 'payment.update'] }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/policies/${POLICY_ID}/payments/${PAYMENT_ID}/edit`)
  const wrapper = mount(PaymentUpdateEditView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

async function fill(wrapper: VueWrapper, label: string, value: string): Promise<void> {
  const field = wrapper.findAll('label').find((item) => item.text().startsWith(label))
  await wrapper.get(`#${field?.attributes('for') ?? 'missing'}`).setValue(value)
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/policies/${POLICY_ID}`))

describe('PaymentUpdateEditView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
  })

  it('E03_R16_Edit_ShowsTheUpdateWithItsFixedFieldsReadOnly', async () => {
    api()
    const { wrapper } = await open()

    const comment = wrapper.findAll('label').find((item) => item.text().startsWith('Comment'))
    expect((wrapper.get(`#${comment?.attributes('for') ?? 'missing'}`).element as HTMLInputElement).value).toBe('Query raised')
    const original = wrapper.findAll('label').find((item) => item.text().startsWith('Original Amount'))
    expect(wrapper.get(`#${original?.attributes('for') ?? 'missing'}`).attributes('disabled')).toBeDefined()
  })

  it('E03_R16_Edit_Saved_PutsThePaymentFieldsWithTheVersion', async () => {
    const fake = api()
    const { wrapper, router } = await open()
    await fill(wrapper, 'Payment amount', '1300.00')
    expect(hasUnsavedChanges()).toBe(true)

    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put).toHaveBeenCalledWith(`/api/policies/${POLICY_ID}/payments/${PAYMENT_ID}`, {
      paymentAmount: 1300,
      paymentDate: '2026-10-30',
      paymentStatus: 'Ok',
      comment: 'Query raised',
      lapseAmount: null,
      lapseDate: null,
      version: 1,
    })
    await navigated
    expect(router.currentRoute.value.name).toBe('policy')
  })

  it('E03_R16_Edit_InvalidAmount_SendsNothing', async () => {
    const fake = api()
    const { wrapper } = await open()
    await fill(wrapper, 'Payment amount', '-5')

    await wrapper.get('form').trigger('submit')

    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('Payment amount must be an amount in rand greater than 0')
  })

  it('E03_R16_Edit_AnApiFieldError_IsListedInTheSummary_WhichTakesFocus', async () => {
    const fake = api()
    const { wrapper } = await open()
    fake.put.mockRejectedValueOnce(problem(400, 'validation.failed', 'The request is not valid.', { paymentDate: ['Payment Date cannot be before the policy was submitted.'] }))

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-paymentDate"]').text()).toBe('Payment Date cannot be before the policy was submitted.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('E03_R16_Edit_StaleVersion_SaysToReload', async () => {
    const fake = api()
    const { wrapper } = await open()
    fake.put.mockRejectedValueOnce(problem(409, 'concurrency.stale', 'Changed.'))

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('changed since you opened it')
  })

  it('E03_R16_Edit_UnknownUpdate_ShowsTheEmptyState', async () => {
    api([])
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('This payment update was not found.')
  })

  it('UX07_Edit_ReadsTheUpdateByItsId_WithoutScanningTheHistory', async () => {
    const fake = api()
    const { wrapper } = await open()

    expect(fake.get).toHaveBeenCalledTimes(1)
    expect(fake.get).toHaveBeenCalledWith(`/api/policies/${POLICY_ID}/payments/${PAYMENT_ID}`, expect.anything())
    expect(wrapper.text()).not.toContain('This payment update was not found.')
  })

  it('UX07_Edit_APolicyOutsideTheScope_IsAnError_NotAMissingUpdate', async () => {
    installFakeApi(() => {
      throw problem(404, 'policy.not-found', 'The policy was not found.')
    })
    const { wrapper } = await open()

    expect(wrapper.text()).not.toContain('This payment update was not found.')
    expect(wrapper.text()).toContain('The policy was not found.')
  })
})

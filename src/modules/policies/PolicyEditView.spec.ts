import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ApiError } from '../../api/client'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { policyView, POLICY_B_ID, POLICY_ID, SANLAM_AND_FMI } from './fixtures'
import PolicyEditView from './PolicyEditView.vue'
import { nextNavigation, preloadRoutes } from '../../test/router'

const mounted: VueWrapper[] = []

const WARNING = new ApiError({
  status: 409,
  code: 'policy.duplicate-warning',
  title: 'Confirm the duplicate warning with a reason to save.',
  correlationId: 'corr-0001',
  problem: {
    code: 'policy.duplicate-warning',
    warning: {
      rule: 'policy.duplicate-provider-number',
      message: 'Another active policy of this product provider has this policy number. Confirm with a reason to save.',
      candidateFingerprint: 'fp-1',
      candidates: [{ id: POLICY_B_ID, policyId: 2, policyIdDisplay: '000002', policyNumber: 'P-0001', status: 'Accepted' }],
    },
  },
})

function api(options: { put?: (body: Record<string, unknown>) => unknown; policy?: unknown; captureFields?: unknown } = {}): FakeApi {
  return installFakeApi((path, body) => {
    if (path.startsWith('/api/lookups/')) {
      return { items: [], nextCursor: null }
    }
    if (path.startsWith('/api/policies/capture-fields')) {
      return typeof options.captureFields === 'function' ? (options.captureFields as () => unknown)() : (options.captureFields ?? [])
    }
    if (body !== undefined) {
      return options.put === undefined ? policyView() : options.put(body as Record<string, unknown>)
    }
    return options.policy ?? policyView()
  })
}

async function open(permissions = ['content.view', 'policy.update']) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/policies/${POLICY_ID}/edit`)
  const wrapper = mount(PolicyEditView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

function input(wrapper: VueWrapper, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for')
  return wrapper.get(`#${id ?? 'missing'}`)
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/policies/${POLICY_ID}`))

describe('PolicyEditView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E03_AC08_TheEdit_ShowsAndSendsTheThreePremiums_SubmittedAndTheVersion', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    expect(wrapper.get('h1').text()).toBe('Edit policy 000001')
    expect((input(wrapper, 'Monthly premium').element as HTMLInputElement).value).toBe('1284.5')
    expect((input(wrapper, 'Annual premium').element as HTMLInputElement).value).toBe('15414')
    await input(wrapper, 'Single investment').setValue('20000')
    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const [path, body] = fake.put.mock.calls[0] ?? []
    expect(path).toBe(`/api/policies/${POLICY_ID}`)
    expect(body).toMatchObject({ monthlyPremium: 1284.5, annualPremium: 15414, singleInvestmentAmount: 20000, isSubmitted: true, version: 1 })
    expect(body).not.toHaveProperty('premiumFrequency')
    expect(body).not.toHaveProperty('sanlamFmi')
    await navigated
    expect(router.currentRoute.value.name).toBe('policy')
  })

  it('ScreenAudit6_TheActions_AreCancelThenSave_InTheHeaderAndAtTheBottom_AndTheHeaderSaveNamesTheForm', async () => {
    api()
    const { wrapper } = await open()

    const rows = wrapper.findAll('.form-actions')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.findAll('a, button').map((item) => item.text())).toEqual(['Cancel', 'Save policy'])
      expect(row.get('a').attributes('href')).toBe(`/policies/${POLICY_ID}`)
    }
    const headerSave = rows[0]?.get('button')
    expect(headerSave?.attributes('form')).toBe(wrapper.get('form').attributes('id'))
  })

  it('ScreenAudit5_ThePremiums_AcceptRandAndSpaces_AndOfferTheNumberKeyboards', async () => {
    const fake = api()
    const { wrapper } = await open()

    expect(input(wrapper, 'Monthly premium').attributes('inputmode')).toBe('decimal')
    expect(input(wrapper, 'Policy term').attributes('inputmode')).toBe('numeric')
    expect(input(wrapper, '% Commission taken by broker').attributes('inputmode')).toBe('decimal')
    await input(wrapper, 'Monthly premium').setValue('R 1 284.50')
    await input(wrapper, 'Annual premium').setValue('R15 414')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put.mock.calls[0]?.[1]).toMatchObject({ monthlyPremium: 1284.5, annualPremium: 15414 })
  })

  it('E03_AC21_TheSanlamAndFmiSection_IsShownOnlyForAProviderThatHasIt', async () => {
    api({ policy: policyView({ captureFields: [...SANLAM_AND_FMI], escalationPct: 0.05 }), captureFields: [...SANLAM_AND_FMI] })
    const { wrapper } = await open()

    expect(wrapper.findAll('legend').map((item) => item.text())).toContain('Sanlam and FMI')
    expect((input(wrapper, 'Escalation %').element as HTMLInputElement).value).toBe('5')
  })

  it('E03_AC21_WithoutTheSection_NoEscalationIsShown', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.findAll('legend').map((item) => item.text())).not.toContain('Sanlam and FMI')
    expect(wrapper.text()).not.toContain('Escalation')
  })

  it('E03_AC03_ADuplicateWarning_IsConfirmedWithAReason_AndTheSaveIsSentAgainWithIt', async () => {
    let first = true
    const fake = api({
      put: () => {
        if (first) {
          first = false
          throw WARNING
        }
        return policyView()
      },
    })
    const { wrapper, router } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    const dialog = document.body.querySelector('dialog, [role="alertdialog"]')
    expect(dialog?.textContent).toContain('Possible duplicate policy')
    expect(dialog?.textContent).toContain('Policy 000002')
    const reason = document.body.querySelector('textarea')
    if (reason === null) {
      throw new Error('No reason box.')
    }
    reason.value = 'Provider reissued the number'
    reason.dispatchEvent(new Event('input'))
    await flushPromises()
    const confirm = Array.from(document.body.querySelectorAll('button')).find((item) => item.textContent.trim() === 'Save anyway')
    const navigated = nextNavigation(router)
    confirm?.click()
    await flushPromises()

    expect(fake.put).toHaveBeenCalledTimes(2)
    expect(fake.put.mock.calls[1]?.[1]).toMatchObject({ duplicateConfirmation: { reason: 'Provider reissued the number', candidateFingerprint: 'fp-1' } })
    await navigated
    expect(router.currentRoute.value.name).toBe('policy')
  })

  it('E03_R04_FieldErrorsOfTheApi_AreShownOnTheirFields', async () => {
    api({ put: () => { throw problem(400, 'validation.failed', 'The request is not valid.', { groupSchemeId: ['The group scheme must belong to the brokerage selected.'] }) } })
    const { wrapper } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-groupSchemeId"]').text()).toBe('The group scheme must belong to the brokerage selected.')
    expect(document.activeElement).toBe(summary.element)
    expect(wrapper.text()).not.toContain('Some details need attention')
  })

  it('E03_R19_AnApiErrorOnACaptureFieldTheFormDoesNotDraw_IsStillListedInTheSummary', async () => {
    api({ put: () => { throw problem(400, 'validation.failed', 'The request is not valid.', { fundValue: ['The fund value is required for this provider.'] }) } })
    const { wrapper } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('.error-summary').text()).toContain('The fund value is required for this provider.')
  })

  it('E03_R19_ACaptureFieldTheFormDoesNotDraw_IsShownWithItsLabelAndItsError_AndTheSummaryLinksToIt', async () => {
    const fundValue = { sectionCode: 'Sanlam and FMI', fieldCode: 'fund_value', fieldName: 'fundValue', isRequired: true }
    api({
      policy: policyView({ captureFields: [fundValue] }),
      captureFields: [fundValue],
      put: () => {
        throw problem(400, 'validation.failed', 'The request is not valid.', { fundValue: ['The fund value is required for this provider.'] })
      },
    })
    const { wrapper } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const field = wrapper.get('#field-fundValue')
    expect(field.element.tagName).toBe('OUTPUT')
    expect(wrapper.text()).toContain("This field is captured on the case's application form, not here.")
    expect(field.element.closest('.form-field')?.textContent).toContain('The fund value is required for this provider.')
    expect(wrapper.get('.error-summary a[href="#field-fundValue"]').text()).toBe('The fund value is required for this provider.')
  })

  it('E03_R19_ACaptureFieldLookupThatFails_IsSaid_HoldsTheSaveBack_AndCanBeTriedAgain', async () => {
    let fail = true
    const fake = api({
      captureFields: () => {
        if (fail) {
          throw problem(500, 'server.error', 'Something went wrong.')
        }
        return [...SANLAM_AND_FMI]
      },
    })
    const { wrapper } = await open()
    // The provider's capture fields are read once the form is filled from the policy.
    expect(fake.get.mock.calls.some(([path]) => path.startsWith('/api/policies/capture-fields'))).toBe(true)
    expect(wrapper.get('.policy-form__alert').text()).toContain("The provider's own fields could not be loaded")

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.get('.error-summary').text()).toContain("The provider's own fields could not be loaded. Try again before saving.")

    fail = false
    await wrapper.get('.policy-form__alert button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.policy-form__alert').exists()).toBe(false)
    expect(wrapper.findAll('legend').map((item) => item.text())).toContain('Sanlam and FMI')
  })

  it('ScreenAudit4_TheProducts_BrokeragesAndBrokers_AreNarrowedToTheChosenProviderAndBranch', async () => {
    const fake = api()
    const { wrapper } = await open()

    for (const label of ['Product type', 'Brokerage', 'Broker']) {
      const id = wrapper.findAll('label').find((item) => item.text() === label)?.attributes('for')
      await wrapper.get(`#${id ?? 'missing'}`).trigger('focus')
      await flushPromises()
    }

    const paths = fake.get.mock.calls.map(([path]) => path)
    expect(paths).toContain('/api/lookups/products?limit=50&providerId=pv1')
    expect(paths).toContain('/api/lookups/brokerages?limit=50&branchId=b1')
    expect(paths).toContain('/api/lookups/brokers?limit=50&branchId=b1')
  })

  it('E03_R04_TheEdit_ShowsItsErrorState_WhenThePolicyCannotBeRead', async () => {
    installFakeApi(() => {
      throw problem(404, 'policy.not-found', 'The policy was not found.')
    })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('Policy not found')
    expect(wrapper.find('form').exists()).toBe(false)
  })

  it('IFALink_kd7_PolicyEdit_UnsavedChange_IsReportedUntilSavedOrUnmounted', async () => {
    api()
    const { wrapper } = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await input(wrapper, 'Single investment').setValue('20000')
    expect(hasUnsavedChanges()).toBe(true)
    await input(wrapper, 'Single investment').setValue('')
    expect(hasUnsavedChanges()).toBe(false)

    await input(wrapper, 'Single investment').setValue('20000')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd7_PolicyEdit_UnsavedChange_IsDroppedWhenTheScreenIsUnmounted', async () => {
    api()
    const { wrapper } = await open()

    await input(wrapper, 'Single investment').setValue('20000')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })
})

describe('PolicyEditView unsaved draft (IFALink-qe05, ADR-0067)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  function draftKeys(): string[] {
    return Object.keys(window.sessionStorage).filter((key) => key.startsWith('ifalink.draft.'))
  }

  async function typeAndLeave(): Promise<void> {
    const { wrapper } = await open()
    await input(wrapper, 'Comments').setValue('Call the client back')
    await input(wrapper, 'Single investment').setValue('20000')
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
  }

  function offerButton(wrapper: VueWrapper, name: string) {
    return wrapper.get('[data-testid="form-draft-notice"]').findAll('button').find((item) => item.text() === name)
  }

  it('ADR0067_TypedThenLeft_TheDraftIsOffered_AndNothingIsFilledUntilRestore', async () => {
    api()
    await typeAndLeave()
    expect(draftKeys()).toHaveLength(1)

    const { wrapper } = await open()

    expect(wrapper.get('[data-testid="form-draft-notice"]').text()).toContain('Restore your unsaved changes from')
    expect((input(wrapper, 'Comments').element as HTMLInputElement).value).toBe('')
    expect((input(wrapper, 'Single investment').element as HTMLInputElement).value).toBe('')

    await offerButton(wrapper, 'Restore')?.trigger('click')
    await flushPromises()

    expect((input(wrapper, 'Comments').element as HTMLInputElement).value).toBe('Call the client back')
    expect((input(wrapper, 'Single investment').element as HTMLInputElement).value).toBe('20000')
    expect((input(wrapper, 'Monthly premium').element as HTMLInputElement).value).toBe('1284.5')
    expect(wrapper.find('[data-testid="form-draft-notice"]').exists()).toBe(false)
  })

  it('ADR0067_Discard_ClearsTheDraft_AndFillsNothing', async () => {
    api()
    await typeAndLeave()
    const { wrapper } = await open()

    await offerButton(wrapper, 'Discard')?.trigger('click')
    await flushPromises()

    expect(draftKeys()).toEqual([])
    expect(wrapper.find('[data-testid="form-draft-notice"]').exists()).toBe(false)
    expect((input(wrapper, 'Comments').element as HTMLInputElement).value).toBe('')
  })

  it('ADR0067_TheRecordChangedSince_TheNoticeSaysSo_AndTheSaveSendsTheCurrentVersion', async () => {
    api()
    await typeAndLeave()
    const fake = api({ policy: policyView({ version: 2 }) })
    const { wrapper } = await open()

    expect(wrapper.get('[data-testid="form-draft-notice"]').text()).toContain('changed since')
    await offerButton(wrapper, 'Restore')?.trigger('click')
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put.mock.calls[0]?.[1]).toMatchObject({ comments: 'Call the client back', singleInvestmentAmount: 20000, version: 2 })
  })

  it('ADR0067_Saved_ClearsTheDraft', async () => {
    api()
    const { wrapper } = await open()
    await input(wrapper, 'Comments').setValue('Call the client back')
    window.dispatchEvent(new Event('pagehide'))
    expect(draftKeys()).toHaveLength(1)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(draftKeys()).toEqual([])
  })
})

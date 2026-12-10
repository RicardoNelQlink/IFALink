import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installSessionGuard } from '../../router/guard'
import { useSessionStore } from '../../stores/session'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { fakeAuth, sampleMe, seedSession } from '../../test/session'
import type { CommissionOutputs } from './commissionCalculatorApi'
import CommissionCalculatorView from './CommissionCalculatorView.vue'
import { commissionCalculator, POLICY_ID } from './fixtures'

const mounted: VueWrapper[] = []

function baseOutputs(): CommissionOutputs {
  const outputs = commissionCalculator().outputs
  if (outputs === null) {
    throw new Error('The fixture has outputs.')
  }
  return outputs
}

function api(options: { calculator?: unknown; put?: (body: Record<string, unknown>) => unknown } = {}): FakeApi {
  return installFakeApi((path, body) => {
    if (body !== undefined) {
      return options.put === undefined ? commissionCalculator({ isStored: true, version: 1 }) : options.put(body as Record<string, unknown>)
    }
    if (options.calculator instanceof Error) {
      throw options.calculator
    }
    return options.calculator ?? commissionCalculator()
  })
}

async function open(permissions = ['content.view', 'commission.calculate']) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/policies/${POLICY_ID}/commission-calculator`)
  const wrapper = mount(CommissionCalculatorView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

function input(wrapper: VueWrapper, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for')
  return wrapper.get(`#${id ?? 'missing'}`)
}

async function save(wrapper: VueWrapper) {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
}

describe('CommissionCalculatorView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E16_R14_ThePolicysValues_AreShownReadOnly_WithTheOutputsAndTheRateSet', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('Commissions Calculator')
    const text = wrapper.text()
    expect(text).toContain('Sanlam (Sanl Risk)')
    // UX-08: the policy's dates read as the banner's do, never as the stored yyyy-mm-dd.
    expect(text).toContain('Date submitted12 Mar 2023')
    expect(text).toContain('Client date of birth08 Aug 1980')
    expect(text).not.toContain('2023-03-12')
    expect(text).toContain('R 1 200.00')
    expect(text).toContain('R 6 686.55')
    expect(text).toContain('R 76.06')
    expect(wrapper.get('[data-testid="calculator-basis"]').text()).toContain('Calculated with rate set version 1, in effect on the submission date')
    expect(wrapper.get('[data-testid="calculator-basis"]').text()).toContain('Not saved yet')
    // The policy's own values are not inputs here: no field carries them.
    expect(wrapper.findAll('input').map((item) => (item.element as HTMLInputElement).value)).not.toContain('1200')
  })

  it('UX01_ThePpRate_ArrivesAsAFraction_AndIsShownAsItsPercentage', async () => {
    // The API returns AG as a fraction: a maintained rate of 12.5% is 0.125 (IFALink-Api CommissionCalculatorEndpointTests).
    api({ calculator: commissionCalculator({ outputs: { ...baseOutputs(), ag: 0.125 } }) })
    const { wrapper } = await open()

    const rate = wrapper.findAll('dl > div').find((row) => row.get('dt').text() === 'AG PP rate')
    expect(rate?.get('dd').text()).toBe('12.5%')
  })

  it('E03_R04_TheBrokersShare_ArrivesAsAFraction_AndIsShownAsItsPercentage', async () => {
    // The policy holds "% commission taken by broker" as a fraction from 0 to 1 (IFALink-Api PolicyRulesTests.E03_R04).
    api({ calculator: commissionCalculator({ policy: { ...commissionCalculator().policy, commissionPctTakenByBroker: 0.35 } }) })
    const { wrapper } = await open()

    const share = wrapper.findAll('dl > div').find((row) => row.get('dt').text() === '% commission taken by broker')
    expect(share?.get('dd').text()).toBe('35%')
  })

  it('E16_R14_SubtypesAreOffered_OnlyWhereTheProductTypeHasThem', async () => {
    api({ calculator: commissionCalculator({ subtypeOptions: { sanlamAd: ['Risk A', 'Risk B'], sanlamAh: [], cadizAh: [] } }) })
    const { wrapper } = await open()

    expect(input(wrapper, 'Sanlam subtype (AD rate)').findAll('option').map((option) => option.text())).toEqual(['Not chosen', 'Risk A', 'Risk B'])
    expect(wrapper.text()).not.toContain('Sanlam subtype (AH rate)')
    expect(wrapper.text()).not.toContain('there is nothing to choose')
  })

  it('E16_R06_AnOverrideWithoutAReason_IsMarked_AndNothingIsSent', async () => {
    const fake = api()
    const { wrapper } = await open()

    await input(wrapper, 'Manual AD override').setValue('500')
    await save(wrapper)

    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('A reason is required with a manual override.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-overrideReason"]').text()).toBe('A reason is required with a manual override.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('E16_R14_SaveAndRecalculate_SendsTheInputsWithTheVersion_AndShowsTheStoredFigures', async () => {
    const fake = api({
      calculator: commissionCalculator({ isStored: true, version: 4, calculatedByName: 'Aisha Naidoo', calculatedAt: '2026-10-26T09:20:00Z' }),
      put: () => commissionCalculator({ isStored: true, version: 5, inputs: { ...commissionCalculator().inputs, finalRevenuePaid: 100 }, outputs: { ...baseOutputs(), am: 100, ao: 23.94 } }),
    })
    const { wrapper } = await open()
    expect(wrapper.get('[data-testid="calculator-basis"]').text()).toContain('Last saved by Aisha Naidoo')

    await input(wrapper, 'Final IFAnet revenue paid').setValue('100')
    await save(wrapper)

    expect(fake.put).toHaveBeenCalledWith(`/api/policies/${POLICY_ID}/commission-calculator`, expect.objectContaining({ finalRevenuePaid: 100, version: 4, overrideReason: null }))
    expect(wrapper.text()).toContain('Saved and recalculated.')
    expect(wrapper.text()).toContain('R 23.94')
  })

  it('IFALink_kd22_Calculator_UnsavedInput_IsReportedUntilRevertedSavedOrCancelled', async () => {
    api({ put: () => commissionCalculator({ isStored: true, version: 5, inputs: { ...commissionCalculator().inputs, finalRevenuePaid: 100 } }) })
    const { wrapper } = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await input(wrapper, 'Final IFAnet revenue paid').setValue('100')
    expect(hasUnsavedChanges()).toBe(true)
    await input(wrapper, 'Final IFAnet revenue paid').setValue('')
    expect(hasUnsavedChanges()).toBe(false)

    await input(wrapper, 'Final IFAnet revenue paid').setValue('100')
    await save(wrapper)
    expect(hasUnsavedChanges()).toBe(false)

    await input(wrapper, 'Final IFAnet revenue paid').setValue('250')
    expect(hasUnsavedChanges()).toBe(true)
    await wrapper.findAll('button').find((item) => item.text() === 'Cancel')?.trigger('click')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E16_R14_AStaleVersion_AsksToReload', async () => {
    api({ put: () => { throw problem(409, 'concurrency.stale', 'The calculator was changed since it was read. Reload and try again.') } })
    const { wrapper } = await open()

    await save(wrapper)

    expect(wrapper.text()).toContain('changed by someone else since you opened it')
  })

  it('E16_R12_ManualInputRequired_IsShownForTheFlaggedOutputs', async () => {
    api({ calculator: commissionCalculator({ manualInputRequired: true, outputs: { ...baseOutputs(), ad: 0, ah: 0, manualCommissionRequired: true, manualRevenueRequired: true } }) })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('Manual input required: there is no formula for AD (broker commission), AH (IFAnet revenue)')
  })

  it('E16_R03_APolicyWithoutASubmissionDate_ShowsWhyThereAreNoFigures', async () => {
    api({ calculator: commissionCalculator({ status: 'SubmissionDateRequired', outputs: null, rateSetVersionId: null, rateSetVersionNo: null }) })
    const { wrapper } = await open()

    expect(wrapper.get('[data-testid="calculator-basis"]').text()).toContain('no submission date')
    expect(wrapper.text()).toContain('No figures: the calculation did not run.')
  })

  it('ADR0059_Decision4_AMigratedPolicyWithNoCurrentCalculation_ShowsItsImportedValues_NeverNotCalculated', async () => {
    api({
      calculator: commissionCalculator({
        status: 'Historical',
        outputs: null,
        rateSetVersionId: null,
        rateSetVersionNo: null,
        historicalOutputs: { values: { AH: 1520.4, AD: 13400, Z: 20, AG: 0.11346, AX: -250, AP: -12.5 }, importedAt: '2026-11-20T08:00:00Z' },
      }),
    })
    const { wrapper } = await open()

    const basis = wrapper.get('[data-testid="calculator-basis"]').text()
    expect(basis).toContain('No current calculation: this policy was migrated with its historical values')
    expect(basis).not.toContain('Not calculated')
    expect(wrapper.text()).toContain('No current calculation. The imported historical values are shown below.')
    const imported = wrapper.get('[data-testid="calculator-imported"]')
    expect(imported.get('h2').text()).toBe('Imported historical values (read-only)')
    expect(imported.text()).toContain('Imported on 20 Nov 2026 from the legacy system.')
    const rows = imported.findAll('dl > div').map((row) => [row.get('dt').text(), row.get('dd').text()])
    expect(rows).toEqual([
      ['AG PP rate', '0.11346'],
      ['Z Policy term (effective)', '20'],
      ['AD Estimated broker commission', 'R 13 400.00'],
      ['AH Estimated IFAnet revenue', 'R 1 520.40'],
      ['AX Lapse IFAnet revenue', '-R 250.00'],
      ['AP Percentage difference', '-12.5%'],
    ])
    // Read-only: no field holds an imported value.
    expect(imported.findAll('input')).toHaveLength(0)
  })

  it('ADR0059_Decision4_ACalculatedPolicyWithImportedValues_ShowsBoth_TheImportedOnesLabelledAsImported', async () => {
    api({ calculator: commissionCalculator({ historicalOutputs: { values: { AH: 99.99 }, importedAt: '2026-11-20T08:00:00Z' } }) })
    const { wrapper } = await open()

    expect(wrapper.get('[data-testid="calculator-basis"]').text()).toContain('Calculated with rate set version 1')
    expect(wrapper.text()).toContain('R 76.06')
    expect(wrapper.get('[data-testid="calculator-imported"]').text()).toContain('R 99.99')
  })

  it('ADR0059_Decision4_APolicyWithoutImportedValues_HasNoImportedPanel', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.find('[data-testid="calculator-imported"]').exists()).toBe(false)
  })

  it('E16_R14_ARecordImportedWithoutFigures_SaysItIsNotCalculatedYet', async () => {
    api({ calculator: commissionCalculator({ status: 'NotCalculated', outputs: null, rateSetVersionId: null, rateSetVersionNo: null, isStored: true, version: 3 }) })
    const { wrapper } = await open()

    const basis = wrapper.get('[data-testid="calculator-basis"]').text()
    expect(basis).toContain('Not calculated yet: this record was imported without figures.')
    expect(basis).not.toContain('Calculated with rate set version')
    expect(wrapper.text()).toContain('No figures: the calculation did not run.')
  })

  it('CommissionCalculatorView_APolicyOutsideTheCallersScope_IsNotFound', async () => {
    api({ calculator: problem(404, 'policy.not-found', 'The policy was not found.') })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('Policy not found')
  })

  it('CommissionCalculatorView_AFailedRead_ShowsTheErrorWithRetry', async () => {
    api({ calculator: problem(500, 'server.error', 'Something went wrong.') })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('Something went wrong.')
    expect(wrapper.findAll('button').some((button) => button.text().includes('Try again'))).toBe(true)
  })

  it('E16_AC19_WithoutCommissionCalculate_TheRouteIsNotPermitted', async () => {
    installFakeApi(() => sampleMe({ permissions: ['system.access', 'content.view'] }))
    const router = createAppRouter(createMemoryHistory())
    installSessionGuard(router, { auth: fakeAuth(), session: useSessionStore() })

    await router.push(`/policies/${POLICY_ID}/commission-calculator`)

    expect(router.currentRoute.value.name).toBe('not-permitted')
  })
})

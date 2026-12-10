import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import BrokerContractsTab from './BrokerContractsTab.vue'
import type { BrokerContract, BrokerContractProviderOption } from './brokersApi'
import { PROVIDER_EXCLUSION_MESSAGE } from './contracts'
import { BROKER_ID, brokerContract } from './fixtures'

const mounted: VueWrapper[] = []
const BASE = `/api/brokers/${BROKER_ID}/contracts`
const INVEST = '00000000-0000-4000-8000-0000000000c2'
const FLAGGED = '00000000-0000-4000-8000-0000000000c3'
const PLAIN = '00000000-0000-4000-8000-0000000000c4'

const ALL_STATUS_LABELS = ['Contract', 'Sub-Code', 'Transfer to IFANET', 'Transfer from IFANET', 'Suspended', 'Terminated', 'Open Area', 'Cancelled', 'PMCM']

interface State {
  contracts: BrokerContract[]
  providers?: BrokerContractProviderOption[]
  fail?: boolean
  refuse?: Error
}

/** A fake Contracts API: the providers offered are the ones without a contract, as the API answers them. */
function api(state: State): FakeApi {
  return installFakeApi((path, body) => {
    if (body === undefined && state.fail === true) {
      state.fail = false
      throw problem(500, 'internal', 'The contracts could not be read.')
    }
    if (path === `${BASE}/available-providers`) {
      return {
        items: state.providers ?? [
          { id: FLAGGED, code: 'FLAG', name: 'Example Flagged', allowsPmcmContracts: true },
          { id: PLAIN, code: 'PLAIN', name: 'Example Plain', allowsPmcmContracts: false },
        ],
        nextCursor: null,
      }
    }
    if (body !== undefined && state.refuse !== undefined) {
      const refusal = state.refuse
      state.refuse = undefined
      throw refusal
    }
    if (path === BASE) {
      if (body !== undefined) {
        const added = brokerContract('00000000-0000-4000-8000-0000000000c9', { ...(body as Partial<BrokerContract>), productProviderName: 'Example Plain' })
        state.contracts = [...state.contracts, added]
        return added
      }
      return { items: state.contracts, nextCursor: null }
    }
    if (path.startsWith(`${BASE}/`) && body !== undefined) {
      const id = path.slice(BASE.length + 1)
      const current = state.contracts.find((item) => item.id === id)
      const saved = { ...current, ...(body as Partial<BrokerContract>), id, version: 99 } as BrokerContract
      state.contracts = state.contracts.map((item) => (item.id === id ? saved : item))
      return saved
    }
    throw new Error(`unexpected ${path}`)
  })
}

async function open(membershipNumber: string | null = 'MEM0001') {
  seedSession(sampleMe({ permissions: ['content.view', 'contract.manage'] }))
  const wrapper = mount(BrokerContractsTab, { props: { brokerId: BROKER_ID, membershipNumber }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

function field(wrapper: VueWrapper, label: string) {
  const labels = wrapper.findAll('label')
  const found = labels.find((item) => item.text() === label) ?? labels.find((item) => item.text().startsWith(label))
  const id = found?.attributes('for')
  if (id === undefined) {
    throw new Error(`no field ${label}`)
  }
  return wrapper.get(`#${id}`)
}

function optionLabels(wrapper: VueWrapper, label: string): string[] {
  return field(wrapper, label).findAll('option').map((item) => item.text())
}

describe('BrokerContractsTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E09_R08_Contracts_Loading_ShowsTheLoadingState', async () => {
    api({ contracts: [] })
    seedSession(sampleMe({ permissions: ['contract.manage'] }))
    const wrapper = mount(BrokerContractsTab, { props: { brokerId: BROKER_ID, membershipNumber: 'MEM0001' }, attachTo: document.body })
    mounted.push(wrapper)

    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    await flushPromises()
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
  })

  it('E09_R08_Contracts_Data_ListsEachContract_WithItsStatusLabelAndStatusChangeDate', async () => {
    api({
      contracts: [
        brokerContract('00000000-0000-4000-8000-0000000000e1', { status: 'TransferToIfanet', statusChangedOn: '2026-10-05' }),
        brokerContract('00000000-0000-4000-8000-0000000000e2', { productProviderName: 'Example Invest', accreditedWithProvider: false, code: null, dateCodeAwarded: null, caseCountPerYear: null, status: 'SubCode' }),
      ],
    })
    const wrapper = await open()

    expect(wrapper.get('h2').text()).toBe('Contracts')
    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    for (const text of ['Example Life', 'Yes', 'EX-0001', '01 Oct 2026', 'Transfer to IFANET', '24', '05 Oct 2026', 'Edit']) {
      expect(rows[0], text).toContain(text)
    }
    for (const text of ['Example Invest', 'No', '–', 'Sub-Code']) {
      expect(rows[1], text).toContain(text)
    }
  })

  it('E09_R08_Contracts_Empty_SaysSo_AndOffersToAddOne', async () => {
    api({ contracts: [] })
    const wrapper = await open()

    expect(wrapper.text()).toContain('No contracts have been loaded for this broker.')
    expect(button(wrapper, 'Add contract')).toBeDefined()
  })

  it('E09_R08_Contracts_Error_ShowsTheProblem_AndRetries', async () => {
    api({ contracts: [brokerContract('00000000-0000-4000-8000-0000000000e1')], fail: true })
    const wrapper = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('could not be read')
    expect(button(wrapper, 'Add contract')).toBeUndefined()
    await button(wrapper, 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('IFALink_kd7_Contracts_AddForm_IsUnsavedOnlyAfterAChange_AndCleanOnceCancelledOrUnmounted', async () => {
    api({ contracts: [] })
    const wrapper = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await button(wrapper, 'Add contract')?.trigger('click')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
    await field(wrapper, 'Code').setValue('C-100')
    expect(hasUnsavedChanges()).toBe(true)
    await button(wrapper, 'Cancel')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)

    await button(wrapper, 'Add contract')?.trigger('click')
    await flushPromises()
    await field(wrapper, 'Code').setValue('C-100')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E09_AC01_AddContract_OffersOnlyTheProvidersWithoutAContract_AndShowsTheMessage', async () => {
    const fake = api({ contracts: [brokerContract('00000000-0000-4000-8000-0000000000e1'), brokerContract('00000000-0000-4000-8000-0000000000e2', { productProviderId: INVEST, productProviderName: 'Example Invest' })] })
    const wrapper = await open()
    await button(wrapper, 'Add contract')?.trigger('click')
    await flushPromises()

    expect(fake.get).toHaveBeenCalledWith(`${BASE}/available-providers`, undefined)
    expect(optionLabels(wrapper, 'Product provider')).toEqual(['Choose a product provider', 'Example Flagged', 'Example Plain'])
    expect(wrapper.get('form').text()).toContain(PROVIDER_EXCLUSION_MESSAGE)
    expect(PROVIDER_EXCLUSION_MESSAGE).toBe('If a Product Provider is not in this list, a Contract value is already loaded against it, which can be updated by means of the Edit function')
    expect(wrapper.get('form').text()).toContain('Broker (IFAnet membership number)')
    expect(wrapper.get('form').text()).toContain('MEM0001')
  })

  it('E09_AC08_AddContract_OffersPMCM_OnlyForAProviderThatAllowsIt_AndClearsItWhenTheProviderChanges', async () => {
    api({ contracts: [] })
    const wrapper = await open()
    await button(wrapper, 'Add contract')?.trigger('click')
    await flushPromises()

    expect(optionLabels(wrapper, 'Status')).toEqual(['Choose a status', ...ALL_STATUS_LABELS.filter((label) => label !== 'PMCM')])
    await field(wrapper, 'Product provider').setValue(FLAGGED)
    expect(optionLabels(wrapper, 'Status')).toEqual(['Choose a status', ...ALL_STATUS_LABELS])
    await field(wrapper, 'Status').setValue('PMCM')

    await field(wrapper, 'Product provider').setValue(PLAIN)
    await flushPromises()
    expect(optionLabels(wrapper, 'Status')).not.toContain('PMCM')
    expect((field(wrapper, 'Status').element as HTMLSelectElement).value).toBe('')
  })

  it('E09_R08_AddContract_SendsTheFields_BlankAsNull_AndListsTheNewContract', async () => {
    const fake = api({ contracts: [] })
    const wrapper = await open()
    await button(wrapper, 'Add contract')?.trigger('click')
    await flushPromises()

    await field(wrapper, 'Product provider').setValue(PLAIN)
    await field(wrapper, 'Code').setValue(' EX-9 ')
    await field(wrapper, 'Date code awarded').setValue('2026-11-01')
    await field(wrapper, 'Status').setValue('OpenArea')
    await field(wrapper, 'Case count per year').setValue('36')
    await field(wrapper, 'Accredited with product provider').setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith(BASE, { productProviderId: PLAIN, accreditedWithProvider: true, code: 'EX-9', dateCodeAwarded: '2026-11-01', status: 'OpenArea', caseCountPerYear: 36 })
    expect(wrapper.text()).toContain('The contract was added.')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.get('tbody tr').text()).toContain('Open Area')
  })

  it('E09_R08_AddContract_ACaseCountThatIsNotAWholeNumber_IsRefusedBeforeItIsSent', async () => {
    const fake = api({ contracts: [] })
    const wrapper = await open()
    await button(wrapper, 'Add contract')?.trigger('click')
    await flushPromises()

    await field(wrapper, 'Product provider').setValue(PLAIN)
    await field(wrapper, 'Code').setValue('EX-9')
    await field(wrapper, 'Date code awarded').setValue('2026-11-01')
    await field(wrapper, 'Status').setValue('Contract')
    await field(wrapper, 'Case count per year').setValue('2.5')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).not.toHaveBeenCalled()
    expect(wrapper.get('form').text()).toContain('Case count per year must be a whole number of zero or more.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-caseCountPerYear"]').text()).toBe('Case count per year must be a whole number of zero or more.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('E09_AC08_AddContract_ARefusalByTheApi_ShowsTheFieldMessages', async () => {
    api({ contracts: [], refuse: problem(400, 'validation.failed', 'The request is not valid.', { status: ['PMCM is allowed only for a product provider that the System Administrator has flagged as allowing PMCM contracts.'], productProviderId: ['This broker already has a contract with this product provider. Use Edit on that contract to update it.'] }) })
    const wrapper = await open()
    await button(wrapper, 'Add contract')?.trigger('click')
    await flushPromises()
    await field(wrapper, 'Product provider').setValue(FLAGGED)
    await field(wrapper, 'Code').setValue('EX-9')
    await field(wrapper, 'Date code awarded').setValue('2026-11-01')
    await field(wrapper, 'Status').setValue('PMCM')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('form').text()).toContain('PMCM is allowed only for a product provider')
    expect(wrapper.get('form').text()).toContain('Use Edit on that contract to update it.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-productProviderId"]').text()).toContain('Use Edit on that contract to update it.')
    expect(summary.get('a[href="#field-status"]').text()).toContain('PMCM is allowed only for a product provider')
    expect(document.activeElement).toBe(summary.element)
  })

  it('E09_R08_BA2Nov_AddContract_WithoutTheCodeDateCodeAwardedOrStatus_IsRefusedBeforeItIsSent_TheCaseCountMayBeLeftOut', async () => {
    const fake = api({ contracts: [] })
    const wrapper = await open()
    await button(wrapper, 'Add contract')?.trigger('click')
    await flushPromises()

    const labels = wrapper.get('form').findAll('label').map((item) => item.text())
    for (const label of ['Product provider', 'Code', 'Date code awarded', 'Status']) {
      expect(labels, label).toContain(`${label} (required)`)
    }
    expect(labels).toContain('Case count per year')
    await field(wrapper, 'Product provider').setValue(PLAIN)
    await field(wrapper, 'Code').setValue('   ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).not.toHaveBeenCalled()
    const text = wrapper.get('form').text()
    for (const message of ['Code is required.', 'Date code awarded is required.', 'Status is required.']) {
      expect(text, message).toContain(message)
    }
    expect(wrapper.get('.error-summary').findAll('a').map((link) => link.attributes('href'))).toEqual(['#field-code', '#field-dateCodeAwarded', '#field-status'])

    await field(wrapper, 'Code').setValue('EX-9')
    await field(wrapper, 'Date code awarded').setValue('2026-11-01')
    await field(wrapper, 'Status').setValue('Contract')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith(BASE, { productProviderId: PLAIN, accreditedWithProvider: false, code: 'EX-9', dateCodeAwarded: '2026-11-01', status: 'Contract', caseCountPerYear: null })
  })

  it('E09_R08_BA2Nov_EditContract_OfAContractWithoutACodeOrDateCodeAwarded_AsksForThemBeforeSaving', async () => {
    const fake = api({ contracts: [brokerContract('00000000-0000-4000-8000-0000000000e1', { code: null, dateCodeAwarded: null })] })
    const wrapper = await open()
    await button(wrapper, 'Edit')?.trigger('click')
    await flushPromises()
    await field(wrapper, 'Status').setValue('Terminated')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.get('form').text()).toContain('Code is required.')
    expect(wrapper.get('form').text()).toContain('Date code awarded is required.')
  })

  it('E09_R08_BA2Nov_Contracts_AreNeverDeleted_TheTabOffersNoDelete', async () => {
    api({ contracts: [brokerContract('00000000-0000-4000-8000-0000000000e1')] })
    const wrapper = await open()

    const labels = wrapper.findAll('button').map((item) => `${item.text()} ${item.attributes('aria-label') ?? ''}`.toLowerCase())
    expect(labels.some((label) => label.includes('delete') || label.includes('remove'))).toBe(false)
    expect(labels.some((label) => label.includes('edit'))).toBe(true)
  })

  it('E09_R08_EditContract_KeepsTheProvider_SendsTheVersion_AndShowsTheSavedContract', async () => {
    const contract = brokerContract('00000000-0000-4000-8000-0000000000e1', { providerAllowsPmcmContracts: false })
    const fake = api({ contracts: [contract] })
    const wrapper = await open()
    await button(wrapper, 'Edit')?.trigger('click')
    await flushPromises()

    const form = wrapper.get('form')
    expect(form.text()).toContain('Example Life')
    expect(form.text()).toContain('01 Oct 2026')
    expect(form.findAll('label').map((item) => item.text())).not.toContain('Product provider')
    expect(optionLabels(wrapper, 'Status')).not.toContain('PMCM')
    expect((field(wrapper, 'Code').element as HTMLInputElement).value).toBe('EX-0001')

    await field(wrapper, 'Status').setValue('Terminated')
    await field(wrapper, 'Case count per year').setValue('')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put).toHaveBeenCalledWith(`${BASE}/${contract.id}`, { accreditedWithProvider: true, code: 'EX-0001', dateCodeAwarded: '2026-10-01', status: 'Terminated', caseCountPerYear: null, version: 21 })
    expect(wrapper.text()).toContain('The contract was saved.')
    expect(wrapper.get('tbody tr').text()).toContain('Terminated')
  })

  it('OI_67_EditContract_OfAProviderThatAllowsPMCM_OffersIt', async () => {
    api({ contracts: [brokerContract('00000000-0000-4000-8000-0000000000e1', { providerAllowsPmcmContracts: true })] })
    const wrapper = await open()
    await button(wrapper, 'Edit')?.trigger('click')
    await flushPromises()

    expect(optionLabels(wrapper, 'Status')).toEqual(['Choose a status', ...ALL_STATUS_LABELS])
  })

  it('E09_R08_EditContract_AStaleVersion_SaysSo_AndReloadsTheList', async () => {
    const fake = api({ contracts: [brokerContract('00000000-0000-4000-8000-0000000000e1')], refuse: problem(409, 'concurrency.stale', 'The contract changed since it was read. Reload and try again.') })
    const wrapper = await open()
    await button(wrapper, 'Edit')?.trigger('click')
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('This contract was changed since the list was loaded. The list has been reloaded.')
    expect(wrapper.find('form').exists()).toBe(false)
    expect(fake.get.mock.calls.filter(([path]) => path === BASE)).toHaveLength(2)
  })
})

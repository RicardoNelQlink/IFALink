import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { LookupItem } from '../../api/lookups'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import BrokerTrainingTab from './BrokerTrainingTab.vue'
import type { BrokerTrainingRecord } from './brokersApi'
import { BROKER_ID, brokerTraining } from './fixtures'

const mounted: VueWrapper[] = []
const BASE = `/api/brokers/${BROKER_ID}/training`
const ACADEMY = '00000000-0000-4000-8000-0000000000f1'
const LIFE = '00000000-0000-4000-8000-0000000000f2'
const INVEST = '00000000-0000-4000-8000-0000000000f4'
const COVER = '00000000-0000-4000-8000-0000000000f3'
const FUND = '00000000-0000-4000-8000-0000000000f5'

interface State {
  records: BrokerTrainingRecord[]
  trainingProviders?: LookupItem[]
  fail?: boolean
  refuse?: Error
}

const PRODUCTS: Record<string, LookupItem[]> = {
  [LIFE]: [{ id: COVER, code: 'COVER', name: 'Example Cover' }],
  [INVEST]: [{ id: FUND, code: 'FUND', name: 'Example Fund' }],
}

/** A fake Training API with the lookups the form reads: products are answered for the provider named in the query only. */
function api(state: State): FakeApi {
  return installFakeApi((path, body) => {
    if (path.startsWith('/api/lookups/')) {
      const url = new URL(path, 'http://localhost')
      const list = url.pathname.slice('/api/lookups/'.length)
      if (list === 'training-providers') {
        return { items: state.trainingProviders ?? [{ id: ACADEMY, code: 'ACADEMY', name: 'Example Academy' }], nextCursor: null }
      }
      if (list === 'providers') {
        return { items: [{ id: LIFE, code: 'LIFE', name: 'Example Life' }, { id: INVEST, code: 'INVEST', name: 'Example Invest' }], nextCursor: null }
      }
      if (list === 'products') {
        return { items: PRODUCTS[url.searchParams.get('providerId') ?? ''] ?? [], nextCursor: null }
      }
    }
    if (body === undefined && state.fail === true) {
      state.fail = false
      throw problem(500, 'internal', 'The training could not be read.')
    }
    if (path === BASE) {
      if (body !== undefined) {
        if (state.refuse !== undefined) {
          throw state.refuse
        }
        const added = brokerTraining('00000000-0000-4000-8000-0000000000f9', { ...(body as Partial<BrokerTrainingRecord>), trainingDate: '2026-11-01', notes: 'Added.' })
        state.records = [added, ...state.records]
        return added
      }
      return { items: state.records, nextCursor: null }
    }
    throw new Error(`unexpected ${path}`)
  })
}

async function open() {
  seedSession(sampleMe({ permissions: ['content.view', 'relationship.manage'] }))
  const wrapper = mount(BrokerTrainingTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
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

describe('BrokerTrainingTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E09_R07_Training_Loading_ShowsTheLoadingState', async () => {
    api({ records: [] })
    seedSession(sampleMe({ permissions: ['relationship.manage'] }))
    const wrapper = mount(BrokerTrainingTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
    mounted.push(wrapper)

    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    await flushPromises()
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
  })

  it('E09_R07_Training_Data_ListsTheRegister_WithProviderProductAndNotes', async () => {
    api({ records: [brokerTraining('00000000-0000-4000-8000-0000000000e1'), brokerTraining('00000000-0000-4000-8000-0000000000e2', { trainingDate: '2026-08-01', trainingProviderId: null, trainingProviderName: null, productId: null, productName: null, notes: null })] })
    const wrapper = await open()

    expect(wrapper.get('h2').text()).toBe('Training')
    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('15 Sept 2026')
    expect(rows[0]).toContain('Example Academy')
    expect(rows[0]).toContain('Example Life')
    expect(rows[0]).toContain('Example Cover')
    expect(rows[0]).toContain('Product launch.')
    expect(rows[1]).toContain('–')
    expect(wrapper.text()).not.toContain('Edit')
  })

  it('IFALink_w9c_Training_Data_ShowsTheAuthorName_AndADashWhenItIsAbsent', async () => {
    api({ records: [brokerTraining('00000000-0000-4000-8000-0000000000e1'), brokerTraining('00000000-0000-4000-8000-0000000000e2', { createdByUserId: null, createdByName: null, notes: 'Second.', productName: 'Other Cover' })] })
    const wrapper = await open()

    const column = wrapper.findAll('thead th').findIndex((cell) => cell.text() === 'Added by')
    expect(column).toBeGreaterThan(-1)
    const cells = wrapper.findAll('tbody tr').map((row) => row.findAll('td').map((cell) => cell.text()))
    expect(cells[0]?.[column]).toBe('Ada Example')
    expect(cells[1]?.[column]).toBe('–')
  })

  it('E09_R07_Training_Empty_SaysSo_AndOffersToAddOne', async () => {
    api({ records: [] })
    const wrapper = await open()

    expect(wrapper.text()).toContain('No training has been recorded for this broker.')
    expect(button(wrapper, 'Add training')).toBeDefined()
  })

  it('E09_R07_Training_Error_ShowsTheProblem_AndRetries', async () => {
    api({ records: [brokerTraining('00000000-0000-4000-8000-0000000000e1')], fail: true })
    const wrapper = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('could not be read')
    await button(wrapper, 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('IFALink_kd7_Training_AddForm_IsUnsavedOnlyAfterAChange_AndCleanOnceCancelledOrUnmounted', async () => {
    api({ records: [] })
    const wrapper = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await button(wrapper, 'Add training')?.trigger('click')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
    await field(wrapper, 'Notes').setValue('Completed the module.')
    expect(hasUnsavedChanges()).toBe(true)
    await button(wrapper, 'Cancel')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)

    await button(wrapper, 'Add training')?.trigger('click')
    await flushPromises()
    await field(wrapper, 'Notes').setValue('Completed the module.')
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E09_R07_Training_TheProductDropdown_OffersOnlyTheChosenProvidersProducts', async () => {
    api({ records: [] })
    const wrapper = await open()
    await button(wrapper, 'Add training')?.trigger('click')
    await flushPromises()

    expect(optionLabels(wrapper, 'Training provider')).toEqual(['Not recorded', 'Example Academy'])
    expect(optionLabels(wrapper, 'Product provider')).toEqual(['Not recorded', 'Example Life', 'Example Invest'])
    expect(field(wrapper, 'Product').attributes('disabled')).toBeDefined()

    await field(wrapper, 'Product provider').setValue(LIFE)
    await flushPromises()
    expect(optionLabels(wrapper, 'Product')).toEqual(['Not recorded', 'Example Cover'])
    await field(wrapper, 'Product').setValue(COVER)

    await field(wrapper, 'Product provider').setValue(INVEST)
    await flushPromises()
    expect(optionLabels(wrapper, 'Product')).toEqual(['Not recorded', 'Example Fund'])
    expect((field(wrapper, 'Product').element as HTMLSelectElement).value).toBe('')
  })

  it('E09_R07_Training_Add_SendsTheChoices_BlankAsNull_AndListsTheNewEntry', async () => {
    const fake = api({ records: [] })
    const wrapper = await open()
    await button(wrapper, 'Add training')?.trigger('click')
    await flushPromises()

    await field(wrapper, 'Training date').setValue('2026-11-01')
    await field(wrapper, 'Training provider').setValue(ACADEMY)
    await field(wrapper, 'Product provider').setValue(LIFE)
    await flushPromises()
    await field(wrapper, 'Product').setValue(COVER)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith(BASE, { trainingDate: '2026-11-01', trainingProviderId: ACADEMY, productProviderId: LIFE, productId: COVER, notes: null })
    expect(wrapper.text()).toContain('The training was added.')
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('OI_73_Training_WithNoTrainingProvidersSetUp_SaysWhoMaintainsTheList', async () => {
    api({ records: [], trainingProviders: [] })
    const wrapper = await open()
    await button(wrapper, 'Add training')?.trigger('click')
    await flushPromises()

    expect(optionLabels(wrapper, 'Training provider')).toEqual(['Not recorded'])
    expect(wrapper.get('form').text()).toContain('The System Administrator maintains the list.')
  })

  it('E09_R07_Training_ARefusedAdd_ShowsTheFieldMessages', async () => {
    api({ records: [], refuse: problem(400, 'validation.failed', 'The request is not valid.', { trainingDate: ['Training date is required.'], productId: ['Choose a product of the selected product provider.'] }) })
    const wrapper = await open()
    await button(wrapper, 'Add training')?.trigger('click')
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('form').text()).toContain('Training date is required.')
    expect(wrapper.get('form').text()).toContain('Choose a product of the selected product provider.')
  })

  it('IFALink_kar_Training_AnAddRefusedForWithdrawnConsent_ShowsTheMessage_AndKeepsTheForm', async () => {
    api({ records: [], refuse: problem(409, 'broker.consent-withdrawn', 'The broker has withdrawn consent, so meeting notes and training cannot be added or edited.') })
    const wrapper = await open()
    await button(wrapper, 'Add training')?.trigger('click')
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('The broker has withdrawn consent, so meeting notes and training cannot be added or edited.')
    expect(wrapper.find('form').exists()).toBe(true)
  })
})

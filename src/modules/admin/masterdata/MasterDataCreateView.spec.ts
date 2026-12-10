import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { createAppRouter } from '../../../router'
import { problem } from '../../../test/api'
import { sampleMe, seedSession } from '../../../test/session'
import { BRANCH, BRANCH_ID, BROKER_CONSULTANT_ID, BROKERAGE_ID, CLASSIFICATION_ID, fakeMasterDataApi, NEW_ID, PROVIDER_ID, REGION_ID } from './fixtures'
import MasterDataCreateView from './MasterDataCreateView.vue'

const mounted: VueWrapper[] = []

async function open(kindId: string, url: string) {
  seedSession(sampleMe({ permissions: ['config.masterdata.manage', 'brokerage.manage', 'broker.manage', 'groupscheme.manage'] }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(url)
  const wrapper = mount(MasterDataCreateView, { props: { kindId }, global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

function field(wrapper: VueWrapper, label: string) {
  const labelElement = wrapper.findAll('label').find((item) => item.text().replace(' (required)', '') === label)
  return wrapper.get(`#${CSS.escape(labelElement?.attributes('for') ?? 'missing')}`)
}

async function chooseLookup(wrapper: VueWrapper, label: string, name: string): Promise<void> {
  await field(wrapper, label).trigger('focus')
  await flushPromises()
  await wrapper.findAll('[role="option"]').find((option) => option.text().startsWith(name))?.trigger('click')
  await flushPromises()
}

async function submit(wrapper: VueWrapper): Promise<void> {
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  await vi.dynamicImportSettled()
  await flushPromises()
}

describe('MasterDataCreateView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('IFALink_kd7_MasterDataCreate_UnsavedChange_IsReportedUntilSavedOrUnmounted', async () => {
    fakeMasterDataApi(() => ({ ...BRANCH, id: NEW_ID }))
    const { wrapper } = await open('branches', '/admin/branches/new')
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, 'Name').setValue('Example Branch')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, 'Name').setValue('')
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, 'Name').setValue('Example Branch')
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('MasterDataCreate_Branch_PostsFieldsWithoutACodeThenOpensTheRecord', async () => {
    const api = fakeMasterDataApi(() => ({ ...BRANCH, id: NEW_ID }))
    const { wrapper, router } = await open('branches', '/admin/branches/new')

    expect(wrapper.get('h1').text()).toBe('Add branch')
    expect(wrapper.text()).toContain('The code is generated when the branch is saved.')
    expect(wrapper.text()).not.toContain('Code')
    await field(wrapper, 'Name').setValue('  Sample Office ')
    await chooseLookup(wrapper, 'Region', 'Example Region')
    await field(wrapper, 'Reason for the change').setValue('  New office  ')
    await submit(wrapper)

    // E02-R20: the IFANET Branch fields go with it, empty ones as null.
    expect(api.post).toHaveBeenCalledWith('/api/admin/branches', {
      name: 'Sample Office',
      regionId: REGION_ID,
      legacyReference: null,
      abbreviation: null,
      area: null,
      crmId: null,
      licenceHolderName: null,
      licenceHolderSurname: null,
      registeredCompanyName: null,
      tradingName: null,
      registrationNumber: null,
      vatNumber: null,
      telAreaCode: null,
      tel: null,
      cell: null,
      faxAreaCode: null,
      fax: null,
      email: null,
      physicalAddress: null,
      postalAddress: null,
      postalCode: null,
      reason: 'New office',
    })
    expect(router.currentRoute.value.fullPath).toBe(`/admin/branches/${NEW_ID}`)
  })

  it('MasterDataCreate_ApiRefusesFields_ShowsMessagesOnTheFieldsAndASummary', async () => {
    fakeMasterDataApi(() => {
      throw problem(400, 'validation.failed', 'The request is not valid.', { name: ['Name is required.'], regionId: ['Region was not found.'] })
    })
    const { wrapper, router } = await open('branches', '/admin/branches/new')

    await submit(wrapper)

    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-name"]').text()).toBe('Name is required.')
    expect(summary.get('a[href="#field-regionId"]').text()).toBe('Region was not found.')
    expect(document.activeElement).toBe(summary.element)
    expect(field(wrapper, 'Name').attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('Name is required.')
    expect(wrapper.text()).toContain('Region was not found.')
    expect(router.currentRoute.value.fullPath).toBe('/admin/branches/new')
  })

  it('MasterDataCreate_NumberingRuleMissing409_ShowsTheApiExplanation', async () => {
    fakeMasterDataApi(() => {
      throw problem(409, 'numbering.rule-missing', 'No branch code can be generated: the organisation has no numbering rule for it.')
    })
    const { wrapper } = await open('branches', '/admin/branches/new')

    await submit(wrapper)

    expect(wrapper.get('.error-summary').text()).toContain('no numbering rule')
  })

  it('MasterDataCreate_Brokerage_ShowsOtherEntityFieldOnlyForOtherAndSendsNullWhenHidden', async () => {
    const api = fakeMasterDataApi(() => ({ id: NEW_ID }))
    const { wrapper } = await open('brokerages', '/admin/brokerages/new')

    expect(wrapper.findAll('label').some((label) => label.text() === 'Other business entity type')).toBe(false)
    await field(wrapper, 'Business entity type').setValue('Other')
    expect(wrapper.findAll('label').some((label) => label.text() === 'Other business entity type')).toBe(true)
    await field(wrapper, 'Other business entity type').setValue('Trust')
    await field(wrapper, 'Business entity type').setValue('Partnership')
    await field(wrapper, 'Name').setValue('Sample Brokerage')
    await chooseLookup(wrapper, 'Branch', 'Example Branch')
    await field(wrapper, 'Reason for the change').setValue('  New brokerage  ')
    await submit(wrapper)

    expect(api.post).toHaveBeenCalledWith('/api/admin/brokerages', expect.objectContaining({ name: 'Sample Brokerage', branchId: BRANCH_ID, businessEntityType: 'Partnership', businessEntityOther: null, telephone: null, reason: 'New brokerage' }))
  })

  it('MasterDataCreate_Broker_UsesBrokerageBranchAndBrokerListLookups', async () => {
    const api = fakeMasterDataApi(() => ({ id: NEW_ID }))
    const { wrapper } = await open('brokers', '/admin/brokers/new')

    await field(wrapper, 'First names').setValue('Ada')
    await field(wrapper, 'Surname').setValue('Example')
    await field(wrapper, 'E-mail address').setValue('ada.example@example.org')
    await chooseLookup(wrapper, 'Brokerage', 'Example Brokerage')
    await chooseLookup(wrapper, 'Branch', 'Example Branch')
    await chooseLookup(wrapper, 'Classification', 'A (+R1 000 000)')
    await chooseLookup(wrapper, 'Broker Consultant', 'Sam Example')
    await field(wrapper, 'Status in FSP').setValue('RepresentativeSubAgent')
    await field(wrapper, 'Reason for the change').setValue('New broker')
    await submit(wrapper)

    expect(api.get).toHaveBeenCalledWith(expect.stringContaining('/api/lookups/broker-classifications'), expect.anything())
    expect(api.get).toHaveBeenCalledWith(expect.stringContaining('/api/lookups/staff?limit=50&roleType=BrokerConsultant'), expect.anything())
    expect(api.post).toHaveBeenCalledWith('/api/admin/brokers', {
      firstNames: 'Ada',
      surname: 'Example',
      knownAs: null,
      brokerageId: BROKERAGE_ID,
      branchId: BRANCH_ID,
      statusInFsp: 'RepresentativeSubAgent',
      classificationId: CLASSIFICATION_ID,
      statusId: null,
      brokerConsultantStaffId: BROKER_CONSULTANT_ID,
      marketingAssistantStaffId: null,
      email: 'ada.example@example.org',
      cellPhone: null,
      telephone: null,
      legacyReference: null,
      reason: 'New broker',
    })
  })

  it('E02_R22_MasterDataCreate_Staff_OffersTheElevenRoleTypes', async () => {
    // 28 October 2026 (E02-R22): Broker Sales Desk Consultant and Manager, Sales Manager and Finance Manager are added.
    const api = fakeMasterDataApi(() => ({ id: NEW_ID }))
    const { wrapper } = await open('staff', '/admin/staff/new')

    expect(field(wrapper, 'Business role').findAll('option').map((option) => option.text())).toEqual([
      'Select',
      'Marketing Assistant',
      'Broker Consultant',
      'Broker Sales Desk Consultant',
      'Broker Sales Desk Manager',
      'Administration Manager',
      'Business Information Manager',
      'General Assistant',
      'Licence Holder',
      'Sales Manager',
      'Finance Manager',
      'Other',
    ])
    expect(wrapper.text()).toContain('Required for a Broker Sales Desk Consultant, who belongs to exactly one branch.')
    await field(wrapper, 'Full name').setValue('Sam Example')
    await field(wrapper, 'Business role').setValue('MarketingAssistant')
    await field(wrapper, 'Reason for the change').setValue('New assistant')
    await submit(wrapper)

    expect(api.post).toHaveBeenCalledWith('/api/admin/staff', { fullName: 'Sam Example', roleType: 'MarketingAssistant', branchId: null, email: null, phone: null, legacyReference: null, reason: 'New assistant' })
  })

  it('MasterDataCreate_ProductUnderProvider_PostsToTheProvidersProductsAndOpensItThere', async () => {
    const api = fakeMasterDataApi(() => ({ id: NEW_ID }))
    const { wrapper, router } = await open('products', `/admin/providers/${PROVIDER_ID}/products/new`)

    expect(wrapper.get('h1').text()).toBe('Add product')
    expect(wrapper.find('.back-button').exists()).toBe(true)
    expect(wrapper.findAll('nav a').map((link) => link.attributes('href'))).toContain(`/admin/providers/${PROVIDER_ID}`)
    await field(wrapper, 'Name').setValue('Example Cover')
    await field(wrapper, 'Product type').setValue('DL')
    await field(wrapper, 'Reason for the change').setValue('New product')
    await submit(wrapper)

    expect(api.post).toHaveBeenCalledWith(`/api/admin/providers/${PROVIDER_ID}/products`, { name: 'Example Cover', productTypeCode: 'DL', legacyReference: null, reason: 'New product' })
    expect(router.currentRoute.value.fullPath).toBe(`/admin/providers/${PROVIDER_ID}/products/${NEW_ID}`)
  })

  it('MasterDataCreate_ReferenceValue_PostsNumberAndNoCode', async () => {
    const api = fakeMasterDataApi(() => ({ id: NEW_ID }))
    const { wrapper, router } = await open('reference-values', '/admin/reference-lists/priorities/new')

    expect(wrapper.get('h1').text()).toBe('Add value')
    expect(wrapper.text()).toContain('The code is derived from the name')
    await field(wrapper, 'Name').setValue('Urgent')
    await field(wrapper, 'Sort order').setValue('4')
    await field(wrapper, 'Reason for the change').setValue('A higher priority')
    await submit(wrapper)

    expect(api.post).toHaveBeenCalledWith('/api/admin/reference-lists/priorities', { name: 'Urgent', sortOrder: 4, reason: 'A higher priority' })
    expect(router.currentRoute.value.fullPath).toBe(`/admin/reference-lists/priorities/${NEW_ID}`)
  })

  it('K8a_MasterDataCreate_EveryKindOfConfigurationAsksForTheReason_ABrokerageAndAGroupSchemeToo', async () => {
    fakeMasterDataApi(() => ({ id: NEW_ID }))
    const region = await open('regions', '/admin/regions/new')
    expect(region.wrapper.findAll('label').some((label) => label.text().startsWith('Reason for the change'))).toBe(true)
    region.wrapper.unmount()

    for (const [kind, path] of [['brokerages', '/admin/brokerages/new'], ['brokers', '/admin/brokers/new'], ['group-schemes', '/admin/group-schemes/new']] as const) {
      const opened = await open(kind, path)
      expect(opened.wrapper.findAll('label').some((label) => label.text().startsWith('Reason for the change'))).toBe(true)
      opened.wrapper.unmount()
    }
  })

  it('MasterDataCreate_CodeSupplied409CodeExists_ShowsTheConflict', async () => {
    fakeMasterDataApi(() => {
      throw problem(409, 'region.code-exists', 'Another region already has this code.')
    })
    const { wrapper } = await open('regions', '/admin/regions/new')

    await submit(wrapper)

    expect(wrapper.get('.error-summary').text()).toContain('Another region already has this code.')
  })
})

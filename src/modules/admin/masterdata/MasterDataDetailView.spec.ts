import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { createAppRouter } from '../../../router'
import { problem } from '../../../test/api'
import { sampleMe, seedSession } from '../../../test/session'
import {
  BRANCH,
  BRANCH_ID,
  BRANCH_INACTIVE,
  BROKER,
  BROKER_CONSULTANT_ID,
  fakeMasterDataApi,
  MARKETING_ASSISTANT_ID,
  page,
  PRODUCT,
  PRODUCT_ID,
  PROVIDER,
  PROVIDER_ID,
  STAFF,
  VALUE,
  VALUE_ID,
} from './fixtures'
import MasterDataDetailView from './MasterDataDetailView.vue'

const mounted: VueWrapper[] = []

async function open(kindId: string, url: string, permissions = ['config.masterdata.manage', 'broker.manage']) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(url)
  const wrapper = mount(MasterDataDetailView, { props: { kindId }, global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

function field(wrapper: VueWrapper, label: string) {
  const labelElement = wrapper.findAll('label').find((item) => item.text().replace(' (required)', '') === label)
  return wrapper.get(`#${CSS.escape(labelElement?.attributes('for') ?? 'missing')}`)
}

describe('MasterDataDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('MasterDataDetail_Branch_ShowsTitleStatusReadOnlyCodeAndFieldsWithNamesNotIdentifiers', async () => {
    const api = fakeMasterDataApi(() => BRANCH)

    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`)

    expect(api.get).toHaveBeenCalledWith(`/api/admin/branches/${BRANCH_ID}`, { signal: expect.any(AbortSignal) })
    expect(wrapper.get('h1').text()).toBe('Example Branch')
    expect(wrapper.find('.back-button').exists()).toBe(true)
    expect(wrapper.get('.status-pill').text()).toBe('Active')
    expect(wrapper.get('.facts').text()).toContain('BR0001')
    expect(wrapper.findAll('input').some((input) => (input.element as HTMLInputElement).value === 'BR0001')).toBe(false)
    expect((field(wrapper, 'Name').element as HTMLInputElement).value).toBe('Example Branch')
    expect((field(wrapper, 'Legacy reference').element as HTMLInputElement).value).toBe('CPT01')
    expect(wrapper.get('.lookup__chip').text()).toContain('Example Region')
    expect(wrapper.text()).not.toContain(BRANCH.regionId)
  })

  it('IFALink_kd7_MasterDataDetail_UnsavedChange_IsReportedUntilSaved_AndNeverWithoutTheRightToManage', async () => {
    const updated = { ...BRANCH, name: 'Renamed Branch', version: 4 }
    fakeMasterDataApi((_path, body) => (body === undefined ? BRANCH : updated))
    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`)
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, 'Name').setValue('Renamed Branch')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, 'Reason for the change').setValue('Office renamed')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)

    const readOnly = await open('branches', `/admin/branches/${BRANCH_ID}`, ['content.view'])
    expect(readOnly.wrapper.find('input:not([disabled])').exists()).toBe(false)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('ScreenAudit7_MasterDataDetail_CancelAndSave_AreInTheHeaderAndAtTheBottom', async () => {
    fakeMasterDataApi(() => BRANCH)
    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`)

    const rows = wrapper.findAll('.form-actions')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.findAll('a, button').map((item) => item.text())).toEqual(['Cancel', 'Save changes'])
    }
    expect(rows[0]?.get('button').attributes('form')).toBe(wrapper.get('form').attributes('id'))
  })

  it('MasterDataDetail_Save_PutsFieldsWithVersionAndNeverTheCode', async () => {
    const updated = { ...BRANCH, name: 'Renamed Branch', version: 4 }
    const api = fakeMasterDataApi((_path, body) => (body === undefined ? BRANCH : updated))
    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`)

    await field(wrapper, 'Name').setValue('Renamed Branch')
    await field(wrapper, 'Reason for the change').setValue('  Office renamed ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/branches/${BRANCH_ID}`, {
      name: 'Renamed Branch',
      regionId: BRANCH.regionId,
      legacyReference: 'CPT01',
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
      version: 3,
      reason: 'Office renamed',
    })
    expect(wrapper.get('[role="status"]').text()).toContain('Changes saved.')
    expect(wrapper.get('h1').text()).toBe('Renamed Branch')
  })

  it('MasterDataDetail_StaleVersion409_AsksToReloadAndReloadRestoresLatest', async () => {
    let latest = BRANCH
    const api = fakeMasterDataApi((_path, body) => {
      if (body !== undefined) {
        throw problem(409, 'concurrency.stale', 'The branch was changed since it was read. Reload and try again.')
      }
      return latest
    })
    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`)
    await field(wrapper, 'Name').setValue('My change')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('changed by someone else')

    latest = { ...BRANCH, name: 'Their change', version: 5 }
    await button(wrapper, 'Reload latest details')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.filter(([path]) => path.startsWith('/api/admin/branches'))).toHaveLength(2)
    expect((field(wrapper, 'Name').element as HTMLInputElement).value).toBe('Their change')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('MasterDataDetail_FieldErrors400_ShownOnFields', async () => {
    fakeMasterDataApi((_path, body) => {
      if (body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { name: ['Name must be at most 150 characters.'] })
      }
      return BRANCH
    })
    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(field(wrapper, 'Name').attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('Name must be at most 150 characters.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-name"]').text()).toBe('Name must be at most 150 characters.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('MasterDataDetail_Deactivate_AsksThenPostsTheVerbAndShowsInactiveWithReactivate', async () => {
    const api = fakeMasterDataApi((path) => (path.endsWith('/deactivate') ? { ...BRANCH, isActive: false, version: 4 } : BRANCH))
    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`)

    await button(wrapper, 'Deactivate')?.trigger('click')
    expect(wrapper.get('dialog').text()).toContain('stays on historical records')
    expect(api.post).not.toHaveBeenCalled()
    await wrapper.get('dialog textarea').setValue('Branch closed')
    await wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Deactivate')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/branches/${BRANCH_ID}/deactivate`, { reason: 'Branch closed' })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.get('.status-pill').text()).toBe('Inactive')
    expect(wrapper.get('[role="status"]').text()).toContain('no longer offered for new ones')
    expect(button(wrapper, 'Reactivate')).toBeDefined()
  })

  it('MasterDataDetail_Reactivate_AsksThenPostsTheVerb', async () => {
    const api = fakeMasterDataApi((path) => (path.endsWith('/reactivate') ? { ...BRANCH_INACTIVE, isActive: true, version: 8 } : BRANCH_INACTIVE))
    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_INACTIVE.id}`)
    expect(wrapper.get('.status-pill').text()).toBe('Inactive')

    await button(wrapper, 'Reactivate')?.trigger('click')
    await wrapper.get('dialog textarea').setValue('Branch reopened')
    await wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Reactivate')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/branches/${BRANCH_INACTIVE.id}/reactivate`, { reason: 'Branch reopened' })
    expect(wrapper.get('.status-pill').text()).toBe('Active')
    expect(button(wrapper, 'Deactivate')).toBeDefined()
  })

  it('MasterDataDetail_DeactivateRefused403_StaysInTheDialogWithTheReason', async () => {
    fakeMasterDataApi((path) => {
      if (path.endsWith('/deactivate')) {
        throw problem(403, 'permission.beyond-own', 'You cannot give or change access beyond your own.')
      }
      return STAFF
    })
    const { wrapper } = await open('staff', `/admin/staff/${STAFF.id}`)

    await button(wrapper, 'Deactivate')?.trigger('click')
    await wrapper.get('dialog textarea').setValue('Left the company')
    await wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Deactivate')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain('You are not permitted to do this. You cannot give or change access beyond your own.')
  })

  it('MasterDataDetail_NotFound_ShowsScopeMessageNotAnotherTenantsData', async () => {
    fakeMasterDataApi(() => {
      throw problem(404, 'branch.not-found', 'The branch was not found.')
    })

    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`)

    expect(wrapper.get('[role="alert"]').text()).toContain('does not exist or is outside your scope')
  })

  it('MasterDataDetail_Loading_ShowsLoadingState', async () => {
    fakeMasterDataApi(() => new Promise(() => undefined))
    seedSession(sampleMe({ permissions: ['config.masterdata.manage'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(`/admin/branches/${BRANCH_ID}`)

    const wrapper = mount(MasterDataDetailView, { props: { kindId: 'branches' }, global: { plugins: [router] } })

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  it('MasterDataDetail_WithoutPermission_ShowsFieldsDisabledAndNoActions', async () => {
    fakeMasterDataApi(() => BRANCH)

    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`, ['system.access'])

    expect((field(wrapper, 'Name').element as HTMLInputElement).disabled).toBe(true)
    expect(button(wrapper, 'Save changes')).toBeUndefined()
    expect(button(wrapper, 'Deactivate')).toBeUndefined()
  })

  it('MasterDataDetail_Broker_ShowsLookupNamesForBrokerageBranchClassificationAndStatus', async () => {
    fakeMasterDataApi(() => BROKER)

    const { wrapper } = await open('brokers', `/admin/brokers/${BROKER.id}`)

    expect(wrapper.get('h1').text()).toBe('Ada Example')
    expect(wrapper.findAll('.lookup__chip').map((chip) => chip.text().replace(/\s*×$/, '').trim())).toEqual(['Example Brokerage', 'Example Branch', 'A (+R1 000 000)', 'Active', 'Sam Example', 'Max Example'])
    expect((field(wrapper, 'Status in FSP').element as HTMLSelectElement).value).toBe('KeyIndividualPrincipal')
    expect((field(wrapper, 'E-mail address').element as HTMLInputElement).value).toBe('ada.example@example.org')
  })

  it('E09_R01_MasterDataDetail_Broker_LinksToTheBrokerProfile_OnlyWithContentView', async () => {
    fakeMasterDataApi(() => BROKER)
    const linked = await open('brokers', `/admin/brokers/${BROKER.id}`, ['broker.manage', 'content.view'])
    const link = linked.wrapper.findAll('a.button').find((item) => item.text() === 'Open broker profile')
    expect(link?.attributes('href')).toBe(`/brokers/${BROKER.id}`)

    const unlinked = await open('brokers', `/admin/brokers/${BROKER.id}`, ['broker.manage'])
    expect(unlinked.wrapper.text()).not.toContain('Open broker profile')
  })

  it('MasterDataDetail_BrokerSaved_SendsBothStaffFieldsAndNullWhenCleared', async () => {
    const api = fakeMasterDataApi((_path, body) => (body === undefined ? BROKER : { ...BROKER, version: 4 }))
    const { wrapper } = await open('brokers', `/admin/brokers/${BROKER.id}`)

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(api.put).toHaveBeenLastCalledWith(
      `/api/admin/brokers/${BROKER.id}`,
      expect.objectContaining({ brokerConsultantStaffId: BROKER_CONSULTANT_ID, marketingAssistantStaffId: MARKETING_ASSISTANT_ID }),
    )

    await wrapper.get('button[aria-label="Remove Max Example"]').trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(api.put).toHaveBeenLastCalledWith(
      `/api/admin/brokers/${BROKER.id}`,
      expect.objectContaining({ brokerConsultantStaffId: BROKER_CONSULTANT_ID, marketingAssistantStaffId: null }),
    )
  })

  it('MasterDataDetail_Provider_ListsItsProductsWithLinksAndAddAction', async () => {
    const api = fakeMasterDataApi((path) => (path.includes('/products') ? page(PRODUCT) : path.includes('/capture-fields') ? { items: [] } : PROVIDER))

    const { wrapper } = await open('providers', `/admin/providers/${PROVIDER_ID}`)

    expect(wrapper.get('h1').text()).toBe('Example Provider')
    expect(api.get).toHaveBeenCalledWith(`/api/admin/providers/${PROVIDER_ID}/products?limit=50&sort=name`, { signal: expect.any(AbortSignal) })
    const products = wrapper.get('section[aria-labelledby="products-heading"]')
    expect(products.get('tbody a').text()).toBe('Example Cover')
    expect(products.get('tbody tr').text()).toContain('Life')
    expect(products.get('tbody tr').text()).not.toMatch(/\bL\b/)
    expect(products.get('tbody a').attributes('href')).toBe(`/admin/providers/${PROVIDER_ID}/products/${PRODUCT_ID}`)
    expect(products.get('a[href$="/products/new"]').text()).toBe('Add product')
    // E02-R17: the provider's capture sections show beside its products.
    expect(api.get).toHaveBeenCalledWith(`/api/admin/providers/${PROVIDER_ID}/capture-fields`, { signal: expect.any(AbortSignal) })
    expect(wrapper.get('section[aria-labelledby="capture-fields-heading"]').text()).toContain('This provider shows no provider-specific sections.')
  })

  it('OI_67_MasterDataDetail_Provider_TheSystemAdministratorTicksAllowsPmcmContracts_AndItIsSent', async () => {
    const api = fakeMasterDataApi((path, body) =>
      path.includes('/products') ? page() : path.includes('/capture-fields') ? { items: [] } : body === undefined ? PROVIDER : { ...PROVIDER, allowsPmcmContracts: true, version: 4 },
    )
    const { wrapper } = await open('providers', `/admin/providers/${PROVIDER_ID}`)

    const flag = field(wrapper, 'Allows PMCM contracts')
    expect((flag.element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.get('form').text()).toContain('Only a provider with this ticked can hold a broker contract with status PMCM.')
    await flag.setValue(true)
    await field(wrapper, 'Reason for the change').setValue('PMCM contracts allowed')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/providers/${PROVIDER_ID}`, { name: 'Example Provider', ppAbbr: 'EXP', submissionMode: 'Manual', allowsPmcmContracts: true, legacyReference: null, version: PROVIDER.version, reason: 'PMCM contracts allowed' })
  })

  it('OI_67_BA2Nov_MasterDataDetail_Provider_ClearingTheFlagWhileItHoldsAPmcmContract_ShowsTheRefusal', async () => {
    const title = 'Allows PMCM contracts cannot be cleared while a broker contract with this provider has status PMCM. Change the status of those contracts first.'
    const api = fakeMasterDataApi((path, body) => {
      if (path.includes('/products')) {
        return page()
      }
      if (path.includes('/capture-fields')) {
        return { items: [] }
      }
      if (body === undefined) {
        return { ...PROVIDER, allowsPmcmContracts: true }
      }
      throw problem(409, 'provider.pmcm-contracts-held', title)
    })
    const { wrapper } = await open('providers', `/admin/providers/${PROVIDER_ID}`)

    const flag = field(wrapper, 'Allows PMCM contracts')
    expect((flag.element as HTMLInputElement).checked).toBe(true)
    await flag.setValue(false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain(title)
    expect(button(wrapper, 'Reload latest details')).toBeUndefined()
  })

  it('MasterDataDetail_ProviderWithoutProducts_ShowsEmptyState', async () => {
    fakeMasterDataApi((path) => (path.includes('/products') ? page() : path.includes('/capture-fields') ? { items: [] } : PROVIDER))

    const { wrapper } = await open('providers', `/admin/providers/${PROVIDER_ID}`)

    expect(wrapper.text()).toContain('This provider has no products yet.')
  })

  it('MasterDataDetail_Product_EditsUnderItsProviderAndBackLeadsToTheProvider', async () => {
    const api = fakeMasterDataApi((_path, body) => (body === undefined ? PRODUCT : { ...PRODUCT, name: 'Renamed Cover', version: 4 }))
    const { wrapper } = await open('products', `/admin/providers/${PROVIDER_ID}/products/${PRODUCT_ID}`)

    expect(wrapper.get('h1').text()).toBe('Example Cover')
    expect(wrapper.findAll('nav a').map((link) => link.attributes('href'))).toContain(`/admin/providers/${PROVIDER_ID}`)
    await field(wrapper, 'Name').setValue('Renamed Cover')
    await field(wrapper, 'Reason for the change').setValue('Product renamed')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.get).toHaveBeenCalledWith(`/api/admin/providers/${PROVIDER_ID}/products/${PRODUCT_ID}`, { signal: expect.any(AbortSignal) })
    expect(api.put).toHaveBeenCalledWith(`/api/admin/providers/${PROVIDER_ID}/products/${PRODUCT_ID}`, { name: 'Renamed Cover', productTypeCode: 'L', legacyReference: null, version: 3, reason: 'Product renamed' })
  })

  it('MasterDataDetail_ReferenceValue_ShowsDerivedCodeAndEditsNameAndSortOrder', async () => {
    const api = fakeMasterDataApi((_path, body) => (body === undefined ? VALUE : { ...VALUE, sortOrder: 5, version: 4 }))
    const { wrapper } = await open('reference-values', `/admin/reference-lists/priorities/${VALUE_ID}`)

    expect(wrapper.get('.facts').text()).toContain('NORMAL')
    await field(wrapper, 'Sort order').setValue('5')
    await field(wrapper, 'Reason for the change').setValue('Moved down')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/reference-lists/priorities/${VALUE_ID}`, { name: 'Normal', sortOrder: 5, version: 3, reason: 'Moved down' })
  })

  it('MasterDataDetail_ReferenceValueDeactivate_PostsTheListVerb', async () => {
    const api = fakeMasterDataApi((path) => (path.endsWith('/deactivate') ? { ...VALUE, isActive: false } : VALUE))
    const { wrapper } = await open('reference-values', `/admin/reference-lists/priorities/${VALUE_ID}`)

    await button(wrapper, 'Deactivate')?.trigger('click')
    await wrapper.get('dialog textarea').setValue('No longer used')
    await wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Deactivate')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/reference-lists/priorities/${VALUE_ID}/deactivate`, { reason: 'No longer used' })
  })

  it('E09_R15_MasterDataDetail_BrokerListValue_OffersNoDeactivateOrReactivate_ButKeepsTheNameEditable', async () => {
    const active = { ...VALUE, code: 'ACTIVE', name: 'Active', sortOrder: 1 }
    const api = fakeMasterDataApi(() => active)
    const { wrapper } = await open('reference-values', `/admin/reference-lists/broker-statuses/${VALUE_ID}`)

    expect(button(wrapper, 'Deactivate')).toBeUndefined()
    expect(button(wrapper, 'Reactivate')).toBeUndefined()
    await field(wrapper, 'Name').setValue('Active broker')
    await field(wrapper, 'Reason for the change').setValue('Wording')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(api.put).toHaveBeenCalledWith(`/api/admin/reference-lists/broker-statuses/${VALUE_ID}`, { name: 'Active broker', sortOrder: 1, version: 3, reason: 'Wording' })

    fakeMasterDataApi(() => ({ ...active, code: 'GOLD', name: 'Gold', isActive: false }))
    const withdrawn = await open('reference-values', `/admin/reference-lists/broker-classifications/${VALUE_ID}`)
    expect(button(withdrawn.wrapper, 'Reactivate')).toBeUndefined()
  })

  it('K8a_MasterDataDetail_Branch_ShowsTheChangeHistoryOfTheBranches', async () => {
    const api = fakeMasterDataApi((path) =>
      path.startsWith('/api/admin/branches/history')
        ? { items: [{ id: 'h1', occurredAt: '2026-11-03T08:00:00Z', actorUserId: null, actorName: 'Lerato Mokoena', isCrossTenant: false, entityType: 'Branch', entityId: BRANCH_ID, action: 'Updated', beforeValues: null, afterValues: null, reason: 'Office renamed' }], nextCursor: null }
        : BRANCH,
    )
    const { wrapper } = await open('branches', `/admin/branches/${BRANCH_ID}`)

    await button(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/branches/history?limit=50')
    expect(wrapper.text()).toContain('Office renamed')
  })

  it('Kau_MasterDataDetail_Broker_AsksForTheReasonAndShowsItsHistory', async () => {
    const api = fakeMasterDataApi((path) => (path.endsWith('/deactivate') ? { ...BROKER, isActive: false } : BROKER))
    const { wrapper } = await open('brokers', `/admin/brokers/${BROKER.id}`)

    expect(wrapper.findAll('label').some((label) => label.text().startsWith('Reason for the change'))).toBe(true)
    expect(button(wrapper, 'Show change history')).toBeDefined()
    await button(wrapper, 'Deactivate')?.trigger('click')
    expect(wrapper.find('dialog textarea').exists()).toBe(true)
    const box = wrapper.get<HTMLTextAreaElement>('dialog textarea')
    await box.setValue('  Left the brokerage  ')
    await wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Deactivate')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/brokers/${BROKER.id}/deactivate`, { reason: 'Left the brokerage' })
  })

})

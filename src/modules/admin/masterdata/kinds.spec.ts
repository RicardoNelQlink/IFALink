import { describe, expect, it } from 'vitest'
import { createAppRouter } from '../../../router'
import { createMemoryHistory } from 'vue-router'
import { apiPath } from '../../../api/path'
import { BRANCH_ID, PROVIDER_ID, VALUE_ID } from './fixtures'
import { findKind, productTypeName, HUB_KINDS, KINDS, paramPattern, PRODUCT_TYPE_CODES, REFERENCE_LISTS, referenceListLabel, STAFF_ROLE_TYPES } from './kinds'

describe('master data kinds', () => {
  it('Kinds_EveryKind_HasConsistentColumnsFieldsAndGroups', () => {
    for (const kind of KINDS) {
      const keys = kind.fields.map((field) => field.key)
      expect(new Set(keys).size, kind.id).toBe(keys.length)
      expect(kind.groups.flatMap((group) => group.keys).sort(), kind.id).toEqual([...keys].sort())
      expect(keys, kind.id).not.toContain('code')
      expect(kind.fields.filter((field) => field.type === 'lookup').every((field) => field.list !== undefined), kind.id).toBe(true)
      expect(kind.columns.some((column) => column.sort === kind.defaultSort), kind.id).toBe(true)
      expect(kind.permission, kind.id).toMatch(/\.manage$/)
    }
  })

  it('Kinds_PermissionsPerScreen_FollowTheRolesAndPermissionsSpecification', () => {
    expect(findKind('regions')?.permission).toBe('config.masterdata.manage')
    expect(findKind('brokerages')?.permission).toBe('brokerage.manage')
    expect(findKind('brokers')?.permission).toBe('broker.manage')
    expect(findKind('group-schemes')?.permission).toBe('groupscheme.manage')
    expect(findKind('staff')?.permission).toBe('config.masterdata.manage')
  })

  it('E02_R22_StaffRoleTypes_IncludeTheBusinessRolesOf28October_AndTheBranchFieldStatesTheBsdRule', () => {
    expect(STAFF_ROLE_TYPES.map((option) => option.value)).toEqual([
      'MarketingAssistant',
      'BrokerConsultant',
      'BrokerSalesDeskConsultant',
      'BrokerSalesDeskManager',
      'AdministrationManager',
      'BusinessInformationManager',
      'GeneralAssistant',
      'LicenceHolder',
      'SalesManager',
      'FinanceManager',
      'Other',
    ])
    expect(findKind('staff')?.fields.find((field) => field.key === 'branchId')?.hint).toContain('Broker Sales Desk Consultant')
  })

  it('Kinds_ShowFieldReferencesAnExistingField', () => {
    for (const kind of KINDS) {
      for (const field of kind.fields) {
        if (field.showWhen !== undefined) {
          expect(kind.fields.some((other) => other.key === field.showWhen?.field)).toBe(true)
        }
      }
    }
  })

  it('Kinds_ProductsUseGuardedNestedApiPaths', () => {
    const products = findKind('products')

    expect(products?.apiPath({ providerId: PROVIDER_ID })).toBe(`/api/admin/providers/${PROVIDER_ID}/products`)
    expect(() => products?.apiPath({ providerId: '../x' })).toThrow()
    expect(products?.recordPath({ providerId: PROVIDER_ID }, 'p1')).toBe(`/admin/providers/${PROVIDER_ID}/products/p1`)
  })

  it('Kinds_ReferenceValues_UseTheListNameInApiAndBrowserPaths', () => {
    const values = findKind('reference-values')

    expect(values?.apiPath({ list: 'priorities' })).toBe('/api/admin/reference-lists/priorities')
    expect(values?.newPath({ list: 'priorities' })).toBe('/admin/reference-lists/priorities/new')
    expect(referenceListLabel('broker-statuses')).toBe('Broker statuses')
    expect(REFERENCE_LISTS).toHaveLength(9)
  })

  it('Kinds_ProductTypeName_UsesSpecifiedNamesAndFallsBackToTheCode', () => {
    expect(productTypeName('DL')).toBe('Deferred Life')
    expect(productTypeName('FedGroup')).toBe('FedGroup')
    expect(findKind('products')?.fields.find((field) => field.key === 'productTypeCode')?.options?.[0]).toEqual({ value: 'L', label: 'Life' })
  })

  it('BRS17_Kinds_NoQueueKind_QueueAdministrationIsRemoved', () => {
    expect(findKind('queues')).toBeUndefined()
  })

  it('Kinds_HubKinds_ExcludeNestedKinds', () => {
    expect(HUB_KINDS.map((kind) => kind.id)).toEqual(['regions', 'branches', 'brokerages', 'brokers', 'staff', 'group-schemes', 'providers'])
  })

  it('Kinds_ParamPattern_ConstrainsIdentifiersAndListNames', () => {
    expect(paramPattern('providerId')).toContain('[0-9a-fA-F]{8}')
    expect(paramPattern('list')).toContain('servicing-types|priorities')
  })

  it('Kinds_ProductTypes_AreTheCalculatorList', () => {
    expect(PRODUCT_TYPE_CODES).toHaveLength(29)
    expect(PRODUCT_TYPE_CODES).toContain('Hollard Life MLM')
  })

  it('Routes_GeneratedForEveryKind_ResolveAndGuardTheirParameters', () => {
    const router = createAppRouter(createMemoryHistory())

    expect(router.resolve('/admin/branches').name).toBe('md-branches')
    expect(router.resolve('/admin/branches/new').name).toBe('md-branches-new')
    expect(router.resolve(`/admin/branches/${BRANCH_ID}`).name).toBe('md-branches-record')
    expect(router.resolve('/admin/branches/not-a-guid').name).toBe('not-found')
    expect(router.resolve(`/admin/providers/${PROVIDER_ID}/products/new`).name).toBe('md-products-new')
    expect(router.resolve(`/admin/providers/${PROVIDER_ID}/products/${VALUE_ID}`).params).toEqual({ providerId: PROVIDER_ID, id: VALUE_ID })
    expect(router.resolve('/admin/providers/not-a-guid/products/new').name).toBe('not-found')
    expect(router.resolve('/admin/reference-lists').name).toBe('md-reference-lists')
    expect(router.resolve('/admin/reference-lists/priorities').name).toBe('md-reference-values')
    expect(router.resolve('/admin/reference-lists/unknown-list').name).toBe('not-found')
    expect(router.resolve('/admin/branches').meta.permission).toEqual(['config.masterdata.manage'])
    expect(router.resolve('/admin/brokers').meta.permission).toEqual(['broker.manage'])
    expect(apiPath('/api/admin/branches', BRANCH_ID)).toContain(BRANCH_ID)
  })

  it('IFALink_kf9_Products_HaveNoListOfTheirOwn_NoMenuEntryNoHubCardAndNoListRoute', () => {
    const router = createAppRouter(createMemoryHistory())

    expect(HUB_KINDS.map((kind) => kind.id)).not.toContain('products')
    expect(router.hasRoute('md-products')).toBe(false)
    expect(router.resolve('/admin/products').matched.map((record) => record.path)).toEqual(['/:pathMatch(.*)*'])
    expect(router.hasRoute('md-products-record')).toBe(true)
    expect(findKind('providers')?.heading).toBe('Product Providers and Products')
  })
})

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../../router'
import { problem } from '../../../test/api'
import { sampleMe, seedSession } from '../../../test/session'
import { BRANCH, BRANCH_ID, BRANCH_INACTIVE, BROKER, BROKERAGE, fakeMasterDataApi, page, REGION, REGION_ID, STAFF, VALUE } from './fixtures'
import MasterDataListView from './MasterDataListView.vue'

const mounted: VueWrapper[] = []

async function open(kindId: string, url: string, permissions = ['config.masterdata.manage', 'brokerage.manage', 'broker.manage']) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(url)
  const wrapper = mount(MasterDataListView, { props: { kindId }, global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

function firstColumn(wrapper: VueWrapper): string[] {
  return wrapper.findAll('tbody tr').map((row) => row.get('td a').text())
}

describe('MasterDataListView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('MasterDataList_Branches_ReadsFirstPageAndShowsNamesCodesRegionAndStatus', async () => {
    const api = fakeMasterDataApi(() => page(BRANCH, BRANCH_INACTIVE))

    const { wrapper } = await open('branches', '/admin/branches')

    expect(api.get).toHaveBeenCalledWith('/api/admin/branches?limit=50&sort=name', { signal: expect.any(AbortSignal) })
    expect(wrapper.get('h1').text()).toBe('Branches')
    expect(firstColumn(wrapper)).toEqual(['Example Branch', 'Closed Branch'])
    expect(wrapper.findAll('tbody tr')[0]?.text()).toContain('BR0001')
    expect(wrapper.findAll('tbody tr')[0]?.text()).toContain('Example Region')
    expect(wrapper.findAll('tbody tr')[1]?.text()).toContain('–')
    expect(wrapper.findAll('.status-pill').map((pill) => pill.text())).toEqual(['Active', 'Inactive'])
    expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/branches/${BRANCH_ID}`)
    expect(wrapper.get('a[href="/admin/branches/new"]').text()).toBe('Add branch')
  })

  it('MasterDataList_StatusRegionAndSearchChosen_AreSentToTheApiAndKeptInTheRouteQuery', async () => {
    const api = fakeMasterDataApi(() => page(BRANCH))
    const { wrapper, router } = await open('branches', '/admin/branches')

    await wrapper.get('#filter-bar-status').setValue('Active')
    await flushPromises()
    await wrapper.get('#filter-bar-regionId').setValue(REGION_ID)
    await flushPromises()
    await wrapper.get('input[type="search"]').setValue('example')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith(`/api/admin/branches?limit=50&search=example&isActive=true&sort=name&regionId=${REGION_ID}`, { signal: expect.any(AbortSignal) })
    expect(router.currentRoute.value.query).toEqual({ status: 'Active', regionId: REGION_ID, q: 'example' })
  })

  it('MasterDataList_OpenedWithQuery_RestoresFiltersSearchAndSort', async () => {
    const api = fakeMasterDataApi(() => page(BRANCH))

    const { wrapper } = await open('branches', `/admin/branches?status=Inactive&regionId=${REGION_ID}&q=cape&sort=code&dir=desc`)

    expect(api.get).toHaveBeenCalledWith(`/api/admin/branches?limit=50&search=cape&isActive=false&sort=-code&regionId=${REGION_ID}`, { signal: expect.any(AbortSignal) })
    expect((wrapper.get('#filter-bar-status').element as HTMLSelectElement).value).toBe('Inactive')
    expect((wrapper.get('#filter-bar-regionId').element as HTMLSelectElement).value).toBe(REGION_ID)
    expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('cape')
    expect(wrapper.findAll('th')[1]?.attributes('aria-sort')).toBe('descending')
  })

  it('MasterDataList_SortHeaderClicked_AsksTheApiForThatSortAndToggles', async () => {
    const api = fakeMasterDataApi(() => page(BRANCH))
    const { wrapper, router } = await open('branches', '/admin/branches')

    await wrapper.findAll('th button')[1]?.trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenLastCalledWith(expect.stringContaining('sort=code'), expect.anything())
    expect(router.currentRoute.value.query).toEqual({ sort: 'code', dir: 'asc' })

    await wrapper.findAll('th button')[1]?.trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenLastCalledWith(expect.stringContaining('sort=-code'), expect.anything())
  })

  it('MasterDataList_MorePages_LoadMoreSendsTheCursor', async () => {
    const api = fakeMasterDataApi((path) => (path.includes('cursor=') ? page(BRANCH_INACTIVE) : { items: [BRANCH], nextCursor: 'c1' }))
    const { wrapper } = await open('branches', '/admin/branches')

    await wrapper.findAll('button').find((button) => button.text() === 'Load more')?.trigger('click')
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith(expect.stringContaining('cursor=c1'), expect.anything())
    expect(firstColumn(wrapper)).toEqual(['Example Branch', 'Closed Branch'])
  })

  it('MasterDataList_Empty_ShowsMessageWithAddActionOrFilterMessage', async () => {
    fakeMasterDataApi(() => page())
    const unfiltered = await open('regions', '/admin/regions')
    expect(unfiltered.wrapper.text()).toContain('There are no regions yet.')
    expect(unfiltered.wrapper.findAll('a[href="/admin/regions/new"]')).toHaveLength(2)

    const filtered = await open('regions', '/admin/regions?q=zzz')
    expect(filtered.wrapper.text()).toContain('No regions match these filters.')
  })

  it('MasterDataList_ApiFails_ShowsRetryableErrorWithCorrelationId', async () => {
    let fail = true
    fakeMasterDataApi(() => {
      if (fail) {
        throw problem(500, 'internal', 'The list could not be read.')
      }
      return page(REGION)
    })
    const { wrapper } = await open('regions', '/admin/regions')

    expect(wrapper.get('[role="alert"]').text()).toContain('The list could not be read.')
    fail = false
    await wrapper.findAll('button').find((button) => button.text() === 'Try again')?.trigger('click')
    await flushPromises()

    expect(firstColumn(wrapper)).toEqual(['Example Region'])
  })

  it('MasterDataList_WithoutPermission_HidesAddAction', async () => {
    fakeMasterDataApi(() => page(REGION))

    const { wrapper } = await open('regions', '/admin/regions', ['system.access'])

    expect(wrapper.find('a[href="/admin/regions/new"]').exists()).toBe(false)
  })

  it('MasterDataList_Brokers_ShowsFullNameBrokerageAndBranchNamesAndFourLookupFilters', async () => {
    const api = fakeMasterDataApi(() => page(BROKER))

    const { wrapper } = await open('brokers', '/admin/brokers')

    expect(api.get).toHaveBeenCalledWith('/api/admin/brokers?limit=50&sort=surname', { signal: expect.any(AbortSignal) })
    expect(firstColumn(wrapper)).toEqual(['Ada Example'])
    expect(wrapper.get('tbody tr').text()).toContain('Example Brokerage')
    expect(wrapper.get('tbody tr').text()).toContain('Example Branch')
    expect(wrapper.findAll('select').map((select) => select.attributes('id'))).toEqual([
      'filter-bar-status',
      'filter-bar-brokerageId',
      'filter-bar-branchId',
      'filter-bar-classificationId',
      'filter-bar-statusId',
    ])
    expect(wrapper.findAll('#filter-bar-classificationId option').map((option) => option.text())).toEqual(['All classifications', 'A (+R1 000 000)'])
  })

  it('MasterDataList_BrokerageFilter_SendsBrokerageId', async () => {
    const api = fakeMasterDataApi(() => page(BROKER))
    const { wrapper } = await open('brokers', '/admin/brokers')

    await wrapper.get('#filter-bar-brokerageId').setValue(BROKERAGE.id)
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith(`/api/admin/brokers?limit=50&sort=surname&brokerageId=${BROKERAGE.id}`, expect.anything())
  })

  it('MasterDataList_Staff_ShowsRoleTypeLabelAndFiltersByRoleType', async () => {
    const api = fakeMasterDataApi(() => page(STAFF))
    const { wrapper } = await open('staff', '/admin/staff')

    expect(wrapper.get('tbody tr').text()).toContain('Broker Consultant')
    // Figma frames 14g and 14n: the column and the filter are the business role.
    expect(wrapper.findAll('th').map((cell) => cell.text())).toContain('Business role')
    expect(wrapper.get('#filter-bar-roleType option').text()).toBe('All business roles')
    await wrapper.get('#filter-bar-roleType').setValue('MarketingAssistant')
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith('/api/admin/staff?limit=50&sort=name&roleType=MarketingAssistant', expect.anything())
  })

  it('Frame14k_MasterDataList_Brokerages_ShowTheOriginalBranchColumn_AndTheFootnote', async () => {
    fakeMasterDataApi(() => page({ ...BROKERAGE, originalBranchId: BRANCH_ID }))
    const { wrapper } = await open('brokerages', '/admin/brokerages')

    expect(wrapper.findAll('th').map((cell) => cell.text())).toEqual(expect.arrayContaining(['Branch', 'Original Branch']))
    expect(wrapper.findAll('th').map((cell) => cell.text())).not.toContain('FSP registration')
    expect(wrapper.get('.list-footnote').text()).toBe(
      'Showing 1 brokerage. Original Branch is set on the first branch change and cannot be edited; the parent brokerage is on the brokerage record.',
    )
  })

  it('Frame14l_MasterDataList_GroupSchemes_SayHowManyAreShownAndWhoMaintainsThem', async () => {
    fakeMasterDataApi(() => ({ items: [BROKERAGE, { ...BROKERAGE, id: 'second' }], nextCursor: null }))
    const { wrapper } = await open('group-schemes', '/admin/group-schemes', ['groupscheme.manage'])

    expect(wrapper.get('.list-footnote').text()).toBe('Showing 2 group schemes. Maintained by the System Administrator, Operational Manager and Marketing Assistant.')
  })

  it('Frame14l_MasterDataList_WhileMorePagesRemain_TheCountIsOfTheRowsLoaded', async () => {
    fakeMasterDataApi(() => ({ items: [BRANCH], nextCursor: 'next' }))
    const { wrapper } = await open('branches', '/admin/branches')

    expect(wrapper.get('.list-footnote').text()).toBe('Showing the first 1 branch; load more to see the rest.')
  })

  it('MasterDataList_Brokerages_UsesBrokeragePermissionForAddAction', async () => {
    fakeMasterDataApi(() => page(BROKERAGE))

    const withManage = await open('brokerages', '/admin/brokerages', ['brokerage.manage'])
    expect(withManage.wrapper.find('a[href="/admin/brokerages/new"]').exists()).toBe(true)

    const without = await open('brokerages', '/admin/brokerages', ['config.masterdata.manage'])
    expect(without.wrapper.find('a[href="/admin/brokerages/new"]').exists()).toBe(false)
  })

  it('K8a_MasterDataList_HistoryOnlyWithThePermissionThatManagesTheKind_ABrokerageToo', async () => {
    fakeMasterDataApi(() => page(BROKERAGE))

    const brokerages = await open('brokerages', '/admin/brokerages')
    expect(brokerages.wrapper.text()).toContain('Show change history')
    brokerages.wrapper.unmount()

    const unpermitted = await open('brokerages', '/admin/brokerages', ['system.access'])
    expect(unpermitted.wrapper.text()).not.toContain('Show change history')

    const regions = await open('regions', '/admin/regions', ['system.access'])
    expect(regions.wrapper.text()).not.toContain('Show change history')
  })

  it('MasterDataList_ReferenceValues_UsesTheListPathTitleAndSortOrderDefault', async () => {
    const api = fakeMasterDataApi(() => page(VALUE))

    const { wrapper } = await open('reference-values', '/admin/reference-lists/priorities')

    expect(api.get).toHaveBeenCalledWith('/api/admin/reference-lists/priorities?limit=50&sort=sortOrder', { signal: expect.any(AbortSignal) })
    expect(wrapper.get('h1').text()).toBe('Priorities')
    expect(wrapper.get('tbody tr').text()).toContain('NORMAL')
    expect(wrapper.get('a[href="/admin/reference-lists/priorities/new"]').text()).toBe('Add value')
    expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/reference-lists/priorities/${VALUE.id}`)
  })

  it('E09_R15_MasterDataList_BrokerClassificationsAndStatuses_OfferNoAdd_WhileAnotherListDoes', async () => {
    const classification = { ...VALUE, id: '00000000-0000-4000-8000-000000000e21', code: 'MED', name: 'MED (Medical)', sortOrder: 8 }
    fakeMasterDataApi(() => page(classification))

    for (const list of ['broker-classifications', 'broker-statuses']) {
      const { wrapper } = await open('reference-values', `/admin/reference-lists/${list}`)
      expect(wrapper.find(`a[href="/admin/reference-lists/${list}/new"]`).exists()).toBe(false)
      expect(wrapper.text()).not.toContain('Add value')
      expect(wrapper.text()).toContain('no value can be added or deactivated')
      expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/reference-lists/${list}/${classification.id}`)
    }

    fakeMasterDataApi(() => page())
    const titles = await open('reference-values', '/admin/reference-lists/titles')
    expect(titles.wrapper.findAll('a[href="/admin/reference-lists/titles/new"]').length).toBeGreaterThan(0)
    expect(titles.wrapper.text()).not.toContain('no value can be added or deactivated')
  })

  it('MasterDataList_Providers_ReadsProvidersNotProducts', async () => {
    const api = fakeMasterDataApi(() => page())
    await open('providers', '/admin/providers')

    expect(api.get).toHaveBeenCalledWith('/api/admin/providers?limit=50&sort=name', expect.anything())
  })

  it('IFALink_kf9_MasterDataList_Providers_ShowsTheHeadingProductProvidersAndProducts', async () => {
    fakeMasterDataApi(() => page())
    const { wrapper } = await open('providers', '/admin/providers')

    expect(wrapper.get('h1').text()).toBe('Product Providers and Products')
  })
})

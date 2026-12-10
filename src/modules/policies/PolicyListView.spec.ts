import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { POLICY_B_ID, POLICY_ID, policyItem } from './fixtures'
import PolicyListView from './PolicyListView.vue'

const LOOKUPS: Record<string, { id: string; code: string; name: string }[]> = {
  providers: [{ id: 'pv1', code: 'PV1', name: 'Example Provider' }],
  products: [{ id: 'pr1', code: 'PR1', name: 'Example Product' }],
  brokers: [{ id: 'br1', code: 'BR1', name: 'Example Brokers' }],
  branches: [{ id: 'b1', code: 'B1', name: 'Example Branch' }],
}

describe('PolicyListView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  function api(pages: { items: ReturnType<typeof policyItem>[]; nextCursor: string | null; totalCount?: number }[] = [{ items: [policyItem(POLICY_ID, 1), policyItem(POLICY_B_ID, 2, { policyNumber: null, status: 'NotTakenUp' })], nextCursor: null }]) {
    let page = 0
    return installFakeApi((path) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: LOOKUPS[path.split('?')[0]?.replace('/api/lookups/', '') ?? ''] ?? [], nextCursor: null }
      }
      const result = pages[Math.min(page, pages.length - 1)]
      page += 1
      return { totalCount: result?.items.length ?? 0, ...result }
    })
  }

  async function open(url = '/policies', permissions = ['content.view']) {
    seedSession(sampleMe({ permissions }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(PolicyListView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  function chip(wrapper: Awaited<ReturnType<typeof open>>['wrapper'], label: string) {
    return wrapper.findAll('label.chip').find((item) => item.text().startsWith(`${label}:`))?.get('select, input') ?? wrapper.get('#missing')
  }

  async function searchFor(wrapper: Awaited<ReturnType<typeof open>>['wrapper'], text: string, inField = 'auto') {
    await wrapper.get('#policy-search-text').setValue(text)
    await wrapper.get('#policy-search-field').setValue(inField)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
  }

  function policyCalls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/policies'))
  }

  it('PolicyList_Loaded_ShowsRowsLinkingToThePolicyView', async () => {
    const fake = api()
    const { wrapper } = await open()

    expect(policyCalls(fake)).toEqual(['/api/policies?limit=50'])
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    expect(wrapper.get('tbody tr a').attributes('href')).toBe(`/policies/${POLICY_ID}`)
    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('P-0001')
    expect(wrapper.get('h1').text()).toBe('Policy search')
    expect(rows[0]).toContain('A. Example')
    expect(rows[0]).toContain('Example Provider')
    expect(rows[0]).toContain('Example Product')
    expect(rows[0]).toContain('01 Oct 2026')
    expect(rows[1]).toContain('Not yet issued')
    expect(rows[1]).toContain('Not Taken Up (NTU)')
  })

  it('E03_R07_PolicyList_ShowsTheMonthlyAndAnnualPremiumInRandAndADashWhenNotCaptured', async () => {
    api([{ items: [policyItem(POLICY_ID, 1, { monthlyPremium: 1234.5, annualPremium: 14814 }), policyItem(POLICY_B_ID, 2, { monthlyPremium: null, annualPremium: null })], nextCursor: null }])
    const { wrapper } = await open()

    expect(wrapper.findAll('thead th').map((cell) => cell.text())).toEqual(expect.arrayContaining(['Monthly premium', 'Annual premium']))
    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('R 1 234.50')
    expect(rows[0]).toContain('R 14 814.00')
    expect(rows[1]).not.toContain('R ')
  })

  it('E03_R10_PolicyList_ShowsHowManyPoliciesMatchWhateverThePage', async () => {
    api([{ items: [policyItem(POLICY_ID, 1)], nextCursor: 'c2', totalCount: 123 }])
    const { wrapper } = await open()

    expect(wrapper.get('.total').text()).toBe('123 policies found')
  })

  it('E03_R10_PolicyList_OnePolicy_SaysSoInTheSingular', async () => {
    api([{ items: [policyItem(POLICY_ID, 1)], nextCursor: null, totalCount: 1 }])
    const { wrapper } = await open()

    expect(wrapper.get('.total').text()).toBe('1 policy found')
  })

  it('E03_R10_PolicyList_NothingFound_ShowsNoCount', async () => {
    api([{ items: [], nextCursor: null, totalCount: 0 }])
    const { wrapper } = await open()

    expect(wrapper.find('.total').exists()).toBe(false)
  })

  it('E03_AC17_PolicyList_ShowsThePolicyIdZeroPaddedToSixDigits', async () => {
    api([{ items: [policyItem(POLICY_ID, 42)], nextCursor: null }])
    const { wrapper } = await open()

    expect(wrapper.get('tbody tr').text()).toContain('000042')
  })

  it('OI_31_PolicyList_OffersCreatePolicy_OnlyWithMasterDataManagement', async () => {
    api()
    const { wrapper: viewer } = await open()
    expect(viewer.text()).not.toContain('Create policy')

    api()
    const { wrapper: administrator } = await open('/policies', ['content.view', 'config.masterdata.manage'])
    expect(administrator.get('a.button').attributes('href')).toBe('/policies/new')
  })

  it('PolicyList_Loading_ShowsLoadingState', async () => {
    installFakeApi(() => new Promise(() => undefined))
    seedSession(sampleMe({ permissions: ['content.view'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/policies')
    const wrapper = mount(PolicyListView, { global: { plugins: [router] } })
    await flushPromises()

    expect(wrapper.find('[role="status"]').exists()).toBe(true)
  })

  it('PolicyList_NoPolicies_ShowsEmptyMessage', async () => {
    api([{ items: [], nextCursor: null }])
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('There are no policies in your scope yet.')
  })

  it('PolicyList_SearchMatchesNothing_ShowsNoMatchMessage', async () => {
    api([{ items: [], nextCursor: null }])
    const { wrapper, router } = await open('/policies?client=Nobody')

    expect(wrapper.text()).toContain('No policies match "Nobody".')
    expect(wrapper.text()).toContain('Results only include policies in your scope.')
    const clear = wrapper.findAll('button').filter((item) => item.text() === 'Clear filters')
    expect(clear).toHaveLength(2)
    await clear[1]?.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('PolicyList_Failure_ShowsRetryableErrorWithReference', async () => {
    let fail = true
    installFakeApi((path) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      if (fail) {
        throw problem(500, 'internal', 'The policies could not be read.')
      }
      return { items: [policyItem(POLICY_ID, 1)], nextCursor: null }
    })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The policies could not be read.')
    expect(wrapper.get('[role="alert"]').text()).toContain('corr-0001')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('E03_R10_PolicyList_OneSearchBox_ReadsTheTextAsTheFieldItLooksLike', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    await searchFor(wrapper, ' 4219 ')
    expect(policyCalls(fake).at(-1)).toBe('/api/policies?limit=50&policyId=4219')
    await searchFor(wrapper, 'HLL870233')
    expect(policyCalls(fake).at(-1)).toBe('/api/policies?limit=50&policyNumber=HLL870233')
    await searchFor(wrapper, 'Smith')
    expect(policyCalls(fake).at(-1)).toBe('/api/policies?limit=50&client=Smith')
    expect(router.currentRoute.value.query).toEqual({ client: 'Smith' })
    await searchFor(wrapper, 'LEG-77', 'legacyReference')
    expect(policyCalls(fake).at(-1)).toBe('/api/policies?limit=50&legacyReference=LEG-77')
  })

  it('E03_R10_PolicyList_FilterChips_SendEveryCriterion', async () => {
    const fake = api()
    const { wrapper } = await open()

    await searchFor(wrapper, '4691', 'policyNumber')
    await chip(wrapper, 'Text').setValue('prefix')
    await flushPromises()
    await chip(wrapper, 'Status').setValue('Lapse')
    await flushPromises()
    await chip(wrapper, 'Provider').setValue('pv1')
    await flushPromises()
    await chip(wrapper, 'Branch').setValue('b1')
    await flushPromises()
    await chip(wrapper, 'Broker').setValue('br1')
    await flushPromises()
    await chip(wrapper, 'Submitted from').setValue('2026-10-01')
    await chip(wrapper, 'Submitted from').trigger('change')
    await flushPromises()

    expect(policyCalls(fake).at(-1)).toBe('/api/policies?limit=50&policyNumber=4691&match=prefix&brokerId=br1&branchId=b1&productProviderId=pv1&status=Lapse&from=2026-10-01')
    expect(wrapper.findAll('label.chip--set')).toHaveLength(6)
  })

  it('PolicyList_OpenedWithQuery_RestoresSearchChipsAndSort', async () => {
    const fake = api()
    const { wrapper } = await open('/policies?policyId=12&status=Accepted&sort=-dateSubmitted&from=2026-10-01')

    expect(policyCalls(fake)).toEqual(['/api/policies?limit=50&policyId=12&status=Accepted&from=2026-10-01&sort=-dateSubmitted'])
    expect((wrapper.get('#policy-search-text').element as HTMLInputElement).value).toBe('12')
    expect((chip(wrapper, 'Status').element as HTMLSelectElement).value).toBe('Accepted')
    expect(wrapper.get('th[aria-sort="descending"]').text()).toContain('Date submitted')
  })

  it('PolicyList_ClearChosen_RemovesFilters', async () => {
    const fake = api()
    const { wrapper, router } = await open('/policies?client=Smith')

    const clear = wrapper.findAll('button').find((item) => item.text() === 'Clear filters')
    await clear?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({})
    expect(policyCalls(fake).at(-1)).toBe('/api/policies?limit=50')
  })

  it('PolicyList_ColumnHeaderChosen_SortsByTheApiField', async () => {
    const fake = api()
    const { wrapper } = await open()

    await wrapper.findAll('thead button').find((item) => item.text().startsWith('Policy owner'))?.trigger('click')
    await flushPromises()

    expect(policyCalls(fake).at(-1)).toBe('/api/policies?limit=50&sort=policyOwnerSurname')
  })

  it('PolicyList_LoadMore_AppendsNextPageWithCursor', async () => {
    const fake = api([
      { items: [policyItem(POLICY_ID, 1)], nextCursor: 'next-1' },
      { items: [policyItem(POLICY_B_ID, 2)], nextCursor: null },
    ])
    const { wrapper } = await open()

    await wrapper.findAll('button').find((item) => item.text() === 'Load more')?.trigger('click')
    await flushPromises()

    expect(policyCalls(fake).at(-1)).toBe('/api/policies?limit=50&cursor=next-1')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    expect(wrapper.findAll('button').some((item) => item.text() === 'Load more')).toBe(false)
  })
})

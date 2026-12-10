import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { BROKER_ID, brokerSearchItem } from './fixtures'
import BrokerSearchView from './BrokerSearchView.vue'

const OTHER_ID = '00000000-0000-4000-8000-000000000b02'

describe('BrokerSearchView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  function api(pages: { items: ReturnType<typeof brokerSearchItem>[]; nextCursor: string | null }[] = [{ items: [brokerSearchItem(), brokerSearchItem({ id: OTHER_ID, displayName: 'Jo Jones', code: 'BRK000002', membershipNumber: null, status: null, isActive: false })], nextCursor: null }]) {
    let page = 0
    return installFakeApi((path) => {
      if (path.startsWith('/api/lookups/branches')) {
        return { items: [{ id: 'br1', code: 'B1', name: 'Johannesburg' }, { id: 'br2', code: 'B2', name: 'Durban' }], nextCursor: null }
      }
      const result = pages[Math.min(page, pages.length - 1)]
      page += 1
      return result
    })
  }

  async function open(url = '/brokers') {
    seedSession(sampleMe({ permissions: ['content.view'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(BrokerSearchView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  function calls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/brokers'))
  }

  it('IFALink_kao_BrokerSearch_Loaded_ShowsRowsLinkingToTheBrokerProfile', async () => {
    const fake = api()
    const { wrapper } = await open()

    expect(calls(fake)).toEqual(['/api/brokers?limit=50'])
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(wrapper.get('tbody tr a').attributes('href')).toBe(`/brokers/${BROKER_ID}`)
    expect(rows[0]?.text()).toContain('Sam Example')
    expect(rows[0]?.text()).toContain('BRK000001')
    expect(rows[0]?.text()).toContain('MEM0001')
    expect(rows[0]?.text()).toContain('Example Brokers')
    expect(rows[0]?.text()).toContain('Johannesburg')
    expect(rows[0]?.text()).toContain('Active')
    expect(rows[1]?.text()).toContain('Jo Jones')
    expect(rows[1]?.text()).not.toContain('MEM')
  })

  it('Frame58_TheFootnote_SaysHowManyAreShown_TheSortAndThatTheListIsReadOnly', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.get('.footnote').text()).toBe(
      'Showing 2 brokers · sorted by surname. Read-only: only brokers in your data scope are listed. Rows open the broker profile.',
    )
  })

  it('Frame58_WithMoreToLoad_TheFootnoteSaysSo', async () => {
    api([{ items: [brokerSearchItem()], nextCursor: 'next' }])
    const { wrapper } = await open()

    expect(wrapper.get('.footnote').text()).toContain('Showing the first 1 broker; load more to see the rest · sorted by surname.')
  })

  it('IFALink_kao_BrokerSearch_Loading_ShowsLoadingState', async () => {
    installFakeApi(() => new Promise(() => undefined))
    seedSession(sampleMe({ permissions: ['content.view'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/brokers')
    const wrapper = mount(BrokerSearchView, { global: { plugins: [router] } })
    await flushPromises()

    expect(wrapper.find('[role="status"]').exists()).toBe(true)
  })

  it('IFALink_kao_BrokerSearch_NoBrokers_ShowsEmptyMessage', async () => {
    api([{ items: [], nextCursor: null }])
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('There are no brokers in your scope yet.')
  })

  it('IFALink_kao_BrokerSearch_SearchMatchesNothing_ShowsNoMatchMessage', async () => {
    api([{ items: [], nextCursor: null }])
    const { wrapper } = await open('/brokers?search=Nobody')

    expect(wrapper.text()).toContain('No brokers match this search.')
  })

  it('IFALink_kao_BrokerSearch_Failure_ShowsRetryableErrorWithReference', async () => {
    let fail = true
    installFakeApi(() => {
      if (fail) {
        throw problem(500, 'internal', 'The brokers could not be read.')
      }
      return { items: [brokerSearchItem()], nextCursor: null }
    })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The brokers could not be read.')
    expect(wrapper.get('[role="alert"]').text()).toContain('corr-0001')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
  })

  it('IFALink_kao_BrokerSearch_SearchSubmitted_SendsTheTextAndKeepsItInTheRouteQuery', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    await wrapper.get('input').setValue('  MEM0001 ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(calls(fake).at(-1)).toBe('/api/brokers?limit=50&search=MEM0001')
    expect(router.currentRoute.value.query).toEqual({ search: 'MEM0001' })
  })

  it('IFALink_kf7_BrokerSearch_BranchChosen_SendsTheBranchAndKeepsItInTheRouteQuery', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    await wrapper.get('select').setValue('br2')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(calls(fake).at(-1)).toBe('/api/brokers?limit=50&branchId=br2')
    expect(router.currentRoute.value.query).toEqual({ branchId: 'br2' })
  })

  it('IFALink_kf7_BrokerSearch_OpenedWithABranch_RestoresTheChoice_AndClearRemovesIt', async () => {
    const fake = api()
    const { wrapper, router } = await open('/brokers?branchId=br2')

    expect(calls(fake)).toEqual(['/api/brokers?limit=50&branchId=br2'])
    expect((wrapper.get('select').element as HTMLSelectElement).value).toBe('br2')
    await wrapper.findAll('button').find((item) => item.text() === 'Clear')?.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
  })

  it('IFALink_kao_BrokerSearch_OpenedWithQuery_RestoresTheText', async () => {
    const fake = api()
    const { wrapper } = await open('/brokers?search=Jones')

    expect(calls(fake)).toEqual(['/api/brokers?limit=50&search=Jones'])
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('Jones')
  })

  it('IFALink_kao_BrokerSearch_ClearChosen_RemovesTheText', async () => {
    const fake = api()
    const { wrapper, router } = await open('/brokers?search=Jones')

    await wrapper.findAll('button').find((item) => item.text() === 'Clear')?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({})
    expect(calls(fake).at(-1)).toBe('/api/brokers?limit=50')
  })

  it('IFALink_kao_BrokerSearch_LoadMore_AppendsNextPageWithCursor', async () => {
    const fake = api([
      { items: [brokerSearchItem()], nextCursor: 'next-1' },
      { items: [brokerSearchItem({ id: OTHER_ID, displayName: 'Jo Jones' })], nextCursor: null },
    ])
    const { wrapper } = await open()

    await wrapper.findAll('button').find((item) => item.text() === 'Load more')?.trigger('click')
    await flushPromises()

    expect(calls(fake).at(-1)).toBe('/api/brokers?limit=50&cursor=next-1')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('IFALink_kao_BrokersRoute_OpensTheSearch_NotAPlaceholder', async () => {
    const router = createAppRouter(createMemoryHistory())
    const route = router.resolve('/brokers')

    expect(route.name).toBe('brokers')
    expect(route.meta.permission).toEqual(['content.view'])
    const load = route.matched[0]?.components?.default as (() => Promise<{ default: unknown }>) | undefined
    expect((await load?.())?.default).toBe(BrokerSearchView)
  })
})

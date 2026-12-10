import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { FRESHNESS_PATH, REPORT_MENU_PATH, whtob, reportFreshness } from './fixtures'
import WhtobReportView from './WhtobReportView.vue'

describe('WhtobReportView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function api(handler: (path: string) => unknown) {
    return installFakeApi((path) => (path === FRESHNESS_PATH ? reportFreshness() : path.startsWith('/api/lookups/') ? { items: [{ id: 'p1', name: 'Provider One' }], nextCursor: null } : handler(path)))
  }

  function reportCalls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/reports') && path !== FRESHNESS_PATH && path !== REPORT_MENU_PATH)
  }

  async function open(url = '/reports/whtob') {
    seedSession(sampleMe({ permissions: ['system.access', 'reports.view'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(WhtobReportView, {
      global: { plugins: [router], stubs: { ReportBarChart: { props: ['label', 'categories', 'series', 'suffix'], template: '<div class="chart-stub" :data-categories="categories.join(\'|\')" :data-values="series[0].values.join(\'|\')" :data-suffix="suffix" />' } } },
      attachTo: document.body,
    })
    await flushPromises()
    return { wrapper, router }
  }

  function rows(wrapper: Awaited<ReturnType<typeof open>>['wrapper'], table: number): string[][] {
    const found = wrapper.findAll('table').at(table)?.findAll('tr') ?? []
    return found.map((row) => row.findAll('th, td').map((cell) => cell.text()))
  }

  it('Route_Report4_RequiresReportsView', () => {
    const route = createAppRouter(createMemoryHistory()).getRoutes().find((item) => item.name === 'report-whtob')

    expect(route?.meta.permission).toEqual(['reports.view'])
  })

  it('E12_AC12_Whtob_ShowsTheTwelveMonthsWithTotals_AndTheBusinessLostWithItsCategoryPercentages', async () => {
    const fake = api(() => whtob())
    const { wrapper } = await open()

    expect(reportCalls(fake)).toEqual(['/api/reports/whtob'])
    expect(wrapper.get('h1').text()).toBe('Report 4: WHTOB')
    const months = rows(wrapper, 0)
    expect(months).toHaveLength(14)
    expect(months[0]).toEqual(['Submission month', 'Submitted (A)', 'Issued (B)', 'B/A', 'Un-issued', 'NTU Other', 'NTU Declined', 'NTU Fall-Off', 'Lapsed (L)'])
    expect(months[1]?.[0]).toBe('Nov 2025')
    expect(months[8]).toEqual(['Jun 2026', 'R 100 000.00', 'R 60 000.00', '60.0%', 'R 20 000.00', 'R 4 000.00', 'R 3 000.00', 'R 2 000.00', 'R 8 000.00'])
    // A month with no submission has no B/A.
    expect(months[1]?.[3]).toBe('')
    expect(months[13]?.slice(0, 4)).toEqual(['Total', 'R 100 000.00', 'R 60 000.00', '60.0%'])
    const lost = rows(wrapper, 1)
    expect(lost[4]).toEqual(['Un-issued (FO + OP + O)', 'R 20 000.00', '20.0%'])
    expect(lost[8]).toEqual(['Total business lost', 'R 29 000.00', '29.0%'])
    expect(lost[9]).toEqual(['Lapsed (L), not in the total', 'R 8 000.00', '8.0%'])
    expect(wrapper.text()).toContain('Business submitted from 01 Nov 2025 to 31 Oct 2026.')
  })

  it('ADR0057_Whtob_TheChartOfIssuedValue_HasTheSameFiguresInATable', async () => {
    api(() => whtob())
    const { wrapper } = await open()

    const chart = wrapper.get('.chart-stub')
    expect(chart.attributes('data-categories')).toBe('M1|M2|M3|M4|M5|M6|M7|M8|M9|M10')
    expect(chart.attributes('data-values')).toBe('66.67|0|33.33|0|0|0|0|0|0|0')
    expect(chart.attributes('data-suffix')).toBe('%')
    const issued = rows(wrapper, 2)
    expect(issued[1]).toEqual(['M1', 'R 40 000.00', '66.7%'])
    expect(issued[3]).toEqual(['M3', 'R 20 000.00', '33.3%'])
    expect(issued).toHaveLength(11)
  })

  it('E12_R06_Whtob_Apply_PutsTheEndDateInTheRouteQuery_AndTheExportCarriesIt', async () => {
    const fake = api(() => whtob())
    fake.download.mockResolvedValue({ blob: new Blob(['x']), fileName: 'report.xlsx' })
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:fake'), revokeObjectURL: vi.fn() })
    const { wrapper, router } = await open()

    await wrapper.get('input[type="date"]').setValue('2026-10-31')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ endDate: '2026-10-31' })
    expect(reportCalls(fake).at(-1)).toBe('/api/reports/whtob?endDate=2026-10-31')
    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()
    expect(fake.download).toHaveBeenCalledWith('/api/reports/whtob/export?endDate=2026-10-31')
    vi.unstubAllGlobals()
  })

  it('Whtob_NothingSubmitted_ShowsEmptyState_AndAFailureRetries_AndLoadingShowsItsState', async () => {
    const empty = whtob()
    api(() => ({ ...empty, totals: { ...empty.totals, submitted: 0 } }))
    const nothing = await open()
    expect(nothing.wrapper.text()).toContain('No business was submitted in these twelve months within your scope.')
    // D4: an empty report still says when its figures are from.
    expect(nothing.wrapper.text()).toContain('Figures as at')

    let fail = true
    api(() => {
      if (fail) {
        throw problem(503, 'report.timed-out', 'The report took too long.')
      }
      return whtob()
    })
    const { wrapper } = await open()
    expect(wrapper.get('[role="alert"]').text()).toContain('The report took too long.')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('table')).toHaveLength(3)

    api(() => new Promise(() => undefined))
    const loading = await open()
    expect(loading.wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  it('E12_AC06_Whtob_AFigureListsTheApplicationsBehindIt_AndEachOpensItsPolicy', async () => {
    const fake = api((path) => ({
      ...whtob(),
      drill: path.includes('listMonth')
        ? {
            month: '2026-06-01',
            issued: path.includes('listMeasure=Issued'),
            applications: [
              { policyId: '33333333-3333-4333-8333-333333333333', policyNo: 4102, policyNumber: 'SL-7781204', productProvider: 'Provider One', broker: 'B Example', dateSubmitted: '2026-06-10', dateAccepted: '2026-06-25', status: 'Accepted', value: 40000, isIncrease: false },
              // Client ruling 12: two Increases of one policy, each at the value of its increase.
              { policyId: '44444444-4444-4444-8444-444444444444', policyNo: 3907, policyNumber: 'SL-6610032', productProvider: 'Provider One', broker: 'B Example', dateSubmitted: '2026-06-12', dateAccepted: '2026-07-05', status: 'Accepted', value: 6000, isIncrease: true },
              { policyId: '44444444-4444-4444-8444-444444444444', policyNo: 3907, policyNumber: 'SL-6610032', productProvider: 'Provider One', broker: 'B Example', dateSubmitted: '2026-06-20', dateAccepted: null, status: 'Accepted', value: 2400, isIncrease: true },
            ],
            count: 30,
            page: path.includes('page=2') ? 2 : 1,
            pageSize: 25,
          }
        : null,
    }))
    const { wrapper, router } = await open()

    // Only a month with business has links: June's submitted and issued figures.
    const links = wrapper.findAll('table').at(0)?.findAll('a') ?? []
    expect(links.map((link) => link.attributes('href'))).toEqual(['/reports/whtob?listMonth=2026-06-01&listMeasure=Submitted#applications', '/reports/whtob?listMonth=2026-06-01&listMeasure=Issued#applications'])
    expect(wrapper.find('#applications').exists()).toBe(false)

    await router.push('/reports/whtob?listMonth=2026-06-01&listMeasure=Issued')
    await flushPromises()

    expect(reportCalls(fake).at(-1)).toBe('/api/reports/whtob?listMonth=2026-06-01&listMeasure=Issued')
    expect(wrapper.get('#applications').text()).toContain('Applications issued, submission month Jun 2026')
    expect(wrapper.get('#applications').text()).toContain('30 applications')
    const list = rows(wrapper, 1)
    expect(list[1]).toEqual(['4102', 'Policy', 'SL-7781204', 'Provider One', 'B Example', '10 Jun 2026', '25 Jun 2026', 'Accepted', 'R 40 000.00'])
    expect(wrapper.findAll('table').at(1)?.get('a').attributes('href')).toBe('/policies/33333333-3333-4333-8333-333333333333')
    // An Increase is marked as one, and opens its policy; two of one policy are two rows.
    expect(list[2]).toEqual(['3907', 'Increase', 'SL-6610032', 'Provider One', 'B Example', '12 Jun 2026', '05 Jul 2026', 'Accepted', 'R 6 000.00'])
    expect(list[3]).toEqual(['3907', 'Increase', 'SL-6610032', 'Provider One', 'B Example', '20 Jun 2026', '', 'Accepted', 'R 2 400.00'])
    expect(wrapper.findAll('table').at(1)?.findAll('.status-pill')).toHaveLength(2)
    expect(wrapper.findAll('table').at(1)?.findAll('a').at(1)?.attributes('href')).toBe('/policies/44444444-4444-4444-8444-444444444444')

    await wrapper.findAll('button').find((button) => button.text() === 'Next page')?.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ listMonth: '2026-06-01', listMeasure: 'Issued', page: '2' })

    // Applying the filters again closes the list.
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({})
  })
})

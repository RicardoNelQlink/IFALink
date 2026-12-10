import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { FRESHNESS_PATH, REPORT_MENU_PATH, taskCompletion, reportFreshness } from './fixtures'
import TaskCompletionReportView from './TaskCompletionReportView.vue'

describe('TaskCompletionReportView', () => {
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

  async function open(url = '/reports/task-completion') {
    seedSession(sampleMe({ permissions: ['system.access', 'reports.view'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(TaskCompletionReportView, {
      global: { plugins: [router], stubs: { ReportBarChart: { props: ['label', 'categories', 'series'], template: '<div class="chart-stub" :data-categories="categories.join(\'|\')" :data-values="series[0].values.join(\'|\')" />' } } },
      attachTo: document.body,
    })
    await flushPromises()
    return { wrapper, router }
  }

  function rows(wrapper: Awaited<ReturnType<typeof open>>['wrapper'], table: number): string[][] {
    const found = wrapper.findAll('table').at(table)?.findAll('tr') ?? []
    return found.map((row) => row.findAll('th, td').map((cell) => cell.text()))
  }

  it('Route_Report5_RequiresReportsView', () => {
    const route = createAppRouter(createMemoryHistory()).getRoutes().find((item) => item.name === 'report-task-completion')

    expect(route?.meta.permission).toEqual(['reports.view'])
  })

  it('E12_R02_Report5_ShowsTheGroupsWithTheirAverages_AndTheChartOfTheSameFigures', async () => {
    const fake = api(() => taskCompletion())
    const { wrapper } = await open()

    expect(reportCalls(fake)).toEqual(['/api/reports/task-completion'])
    expect(wrapper.get('h1').text()).toBe('Report 5: Task Completion')
    expect(rows(wrapper, 0)).toEqual([
      ['Product provider', 'Case type', 'Completed', 'Average business days'],
      ['Provider One', 'New Business', '214', '6.2'],
      ['No provider', 'Quotes', '12', '1.3'],
      ['Total', '', '226', '5.9'],
    ])
    const chart = wrapper.get('.chart-stub')
    expect(chart.attributes('data-categories')).toBe('New Business|Quotes')
    expect(chart.attributes('data-values')).toBe('6.2|1.3')
    expect(rows(wrapper, 1)).toEqual([
      ['Case type', 'Completed', 'Average business days'],
      ['New Business', '214', '6.2'],
      ['Quotes', '12', '1.3'],
    ])
    expect(wrapper.text()).toContain('Cases completed from 01 Nov 2025 to 31 Oct 2026.')
  })

  it('E12_AC08_Report5_TheCompletedCases_ShowTheirDaysToComplete_AndOpenTheCase', async () => {
    api(() => taskCompletion())
    const { wrapper } = await open()

    const list = rows(wrapper, 2)
    expect(list[0]).toEqual(['Case ID', 'Case status', 'Case type', 'Description', 'Product provider', 'Policy ID', 'Policy number', 'Date created', 'Completion date', 'Days to complete'])
    expect(list[1]).toEqual(['NB-26-00418', 'Completed', 'New Business', 'Life cover application', 'Provider One', '4102', 'SL-7781204', '13 Nov 2026', '16 Nov 2026', '1'])
    expect(list[2]?.slice(7)).toEqual(['17 Nov 2026', '17 Nov 2026', '0'])
    expect((wrapper.findAll('table').at(2)?.findAll('a') ?? []).map((link) => link.attributes('href'))).toEqual(['/cases/11111111-1111-4111-8111-111111111111', '/cases/22222222-2222-4222-8222-222222222222'])
  })

  it('Report5_Pager_AndApply_KeepTheFiltersInTheRouteQuery_AndTheExportOmitsThePage', async () => {
    const fake = api((path) => taskCompletion({ page: path.includes('page=2') ? 2 : 1 }))
    fake.download.mockResolvedValue({ blob: new Blob(['x']), fileName: 'report.xlsx' })
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:fake'), revokeObjectURL: vi.fn() })
    const { wrapper, router } = await open('/reports/task-completion?caseType=Quotes')

    expect(wrapper.text()).toContain('Page 1 of 10')
    await wrapper.findAll('button').find((button) => button.text() === 'Next page')?.trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ caseType: 'Quotes', page: '2' })
    expect(reportCalls(fake).at(-1)).toBe('/api/reports/task-completion?caseType=Quotes&page=2')

    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()
    expect(fake.download).toHaveBeenCalledWith('/api/reports/task-completion/export?caseType=Quotes')

    await wrapper.get('input[type="date"]').setValue('2026-11-01')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ from: '2026-11-01', caseType: 'Quotes' })
    vi.unstubAllGlobals()
  })

  it('Report5_NothingCompleted_ShowsEmptyState_AndAFailureRetries_AndLoadingShowsItsState', async () => {
    api(() => taskCompletion({ groups: [], byCaseType: [], completed: 0, averageDays: null, cases: [], caseCount: 0 }))
    const nothing = await open()
    expect(nothing.wrapper.text()).toContain('No case was completed in this period within your scope.')
    // D4: an empty report still says when its figures are from.
    expect(nothing.wrapper.text()).toContain('Figures as at')

    let fail = true
    api(() => {
      if (fail) {
        throw problem(500, 'Failure', 'The report could not be read.')
      }
      return taskCompletion()
    })
    const { wrapper } = await open()
    expect(wrapper.get('[role="alert"]').text()).toContain('The report could not be read.')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('table')).toHaveLength(3)

    api(() => new Promise(() => undefined))
    const loading = await open()
    expect(loading.wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  it('E12_AC06_Report5_AGroupsFigureListsTheCompletedCasesBehindIt', async () => {
    const fake = api(() => taskCompletion())
    const { wrapper, router } = await open('/reports/task-completion?from=2026-11-01')

    // A group with a provider links; the group with none does not.
    const links = wrapper.findAll('table').at(0)?.findAll('a') ?? []
    expect(links.map((link) => link.attributes('href'))).toEqual(['/reports/task-completion?from=2026-11-01&listProductProviderId=p1&listCaseType=NewBusiness#cases'])

    await router.push('/reports/task-completion?from=2026-11-01&listProductProviderId=p1&listCaseType=NewBusiness')
    await flushPromises()

    expect(reportCalls(fake).at(-1)).toBe('/api/reports/task-completion?from=2026-11-01&listProductProviderId=p1&listCaseType=NewBusiness')
    expect(wrapper.get('#cases').text()).toContain('Completed cases in the period: Provider One, New Business')
    const all = wrapper.findAll('a').find((link) => link.text() === 'Show all the completed cases of the period')
    expect(all?.attributes('href')).toBe('/reports/task-completion?from=2026-11-01#cases')
  })

  it('ADR0057_Report5_ALargeExport_IsPreparedInTheBackground_AndTheScreenSaysSo', async () => {
    const fake = api(() => taskCompletion())
    fake.download.mockResolvedValue({ blob: new Blob(['{"exportId":"e1"}'], { type: 'application/json' }), fileName: null })
    const create = vi.fn(() => 'blob:fake')
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() })
    const { wrapper } = await open()

    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('.export [role="status"]').text()).toContain('it is being prepared in the background')
    expect(wrapper.get('.export [role="status"] a').attributes('href')).toBe('/reports')
    // Nothing is saved as a file.
    expect(create).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })

  it('Report5_ExportRefused_ShowsTheReason', async () => {
    const fake = api(() => taskCompletion())
    fake.download.mockRejectedValue(problem(429, 'report.rate-limited', 'Your organisation has run too many reports for now. Try again shortly.'))
    const { wrapper } = await open()

    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('.export [role="alert"]').text()).toContain('too many reports')
  })
})

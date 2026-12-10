import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { FRESHNESS_PATH, REPORT_MENU_PATH, tasksNewBusiness, reportFreshness } from './fixtures'
import TasksNewBusinessReportView from './TasksNewBusinessReportView.vue'

describe('TasksNewBusinessReportView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function api(handler: (path: string) => unknown) {
    return installFakeApi((path) => (path === FRESHNESS_PATH ? reportFreshness() : path.startsWith('/api/lookups/') ? { items: [{ id: 'x1', name: 'Listed' }], nextCursor: null } : handler(path)))
  }

  function reportCalls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/reports') && path !== FRESHNESS_PATH && path !== REPORT_MENU_PATH)
  }

  async function open(url = '/reports/tasks-new-business-servicing') {
    seedSession(sampleMe({ permissions: ['system.access', 'reports.view'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(TasksNewBusinessReportView, {
      global: { plugins: [router], stubs: { ReportBarChart: { props: ['label', 'categories', 'series'], template: '<div class="chart-stub" :data-categories="categories.join(\'|\')" :data-series="JSON.stringify(series)" />' } } },
      attachTo: document.body,
    })
    await flushPromises()
    return { wrapper, router }
  }

  function rows(wrapper: Awaited<ReturnType<typeof open>>['wrapper'], table: number): string[][] {
    const found = wrapper.findAll('table').at(table)?.findAll('tr') ?? []
    return found.map((row) => row.findAll('th, td').map((cell) => cell.text()))
  }

  it('Route_Report2_RequiresReportsView', () => {
    const route = createAppRouter(createMemoryHistory()).getRoutes().find((item) => item.name === 'report-tasks-new-business-servicing')

    expect(route?.meta.permission).toEqual(['reports.view'])
  })

  it('E12_AC04_Report2_ShowsTheCategoriesThePercentageAndTheChartOfTheSameFigures', async () => {
    const fake = api(() => tasksNewBusiness())
    const { wrapper } = await open()

    expect(reportCalls(fake)).toEqual(['/api/reports/tasks-new-business-servicing'])
    expect(wrapper.get('h1').text()).toBe('Report 2: Tasks, New Business vs Servicing')
    expect(rows(wrapper, 0)).toEqual([
      ['Category', 'Completed', 'Open', 'Total'],
      ['Existing Business (Servicing)', '690', '36', '726'],
      ['Increase', '58', '4', '62'],
      ['New Business', '280', '31', '311'],
      ['Quotes', '12', '3', '15'],
      ['Total', '1\u00a0040', '74', '1\u00a0114'],
    ])
    expect(wrapper.get('.percentage__value').text()).toBe('33.48%')
    expect(wrapper.get('.percentage').text()).toContain('373')
    const chart = wrapper.get('.chart-stub')
    expect(chart.attributes('data-categories')).toBe('Existing|Increase|New Business|Quotes')
    expect(JSON.parse(chart.attributes('data-series') ?? '[]')).toEqual([
      { name: 'Completed', values: [690, 58, 280, 12], tone: 'primary' },
      { name: 'Open', values: [36, 4, 31, 3], tone: 'secondary' },
    ])
    // One stamp per report: "Data as at" under the title, none in the body (frames 59n to 59q).
    expect(wrapper.text()).not.toContain('Figures as at')
    expect(wrapper.text()).toContain('Cases created from 01 Nov 2025 to 31 Oct 2026.')
  })

  it('E12_R03_Report2_TheCasesOfThePeriod_OpenTheCase', async () => {
    api(() => tasksNewBusiness())
    const { wrapper } = await open()

    const list = rows(wrapper, 1)
    expect(list[0]).toEqual(['Case ID', 'Case title', 'Product provider', 'Broker', 'BC', 'MA', 'Case status', 'Case type', 'Date created', 'Completion date', 'Description', 'Submit application', 'Policy number', 'Policy ID'])
    expect(list[1]?.slice(0, 8)).toEqual(['NB-26-00418', 'Life cover', 'Provider One', 'B Example', 'Cindy Example', 'Mary Example', 'Completed', 'New Business'])
    expect(list[2]?.[9]).toBe('')
    expect((wrapper.findAll('table').at(1)?.findAll('a') ?? []).map((link) => link.attributes('href'))).toEqual(['/cases/11111111-1111-4111-8111-111111111111', '/cases/22222222-2222-4222-8222-222222222222'])
  })

  it('Report2_Pager_KeepsThePageInTheRouteQuery_AndApplyReturnsToTheFirstPage', async () => {
    const fake = api((path) => tasksNewBusiness({ page: path.includes('page=2') ? 2 : 1 }))
    const { wrapper, router } = await open('/reports/tasks-new-business-servicing?caseType=Quotes')

    expect(wrapper.text()).toContain('Page 1 of 45')
    await wrapper.findAll('button').find((button) => button.text() === 'Next page')?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ caseType: 'Quotes', page: '2' })
    expect(reportCalls(fake).at(-1)).toBe('/api/reports/tasks-new-business-servicing?caseType=Quotes&page=2')
    expect(wrapper.text()).toContain('Page 2 of 45')

    await wrapper.get('input[type="date"]').setValue('2026-10-01')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ from: '2026-10-01', caseType: 'Quotes' })
  })

  it('E12_R08_Report2_Export_SendsTheFiltersWithoutThePage', async () => {
    const fake = api(() => tasksNewBusiness())
    fake.download.mockResolvedValue({ blob: new Blob(['x']), fileName: 'report.xlsx' })
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:fake'), revokeObjectURL: vi.fn() })
    const { wrapper } = await open('/reports/tasks-new-business-servicing?from=2026-10-01&page=3')

    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()

    expect(fake.download).toHaveBeenCalledWith('/api/reports/tasks-new-business-servicing/export?from=2026-10-01')
    vi.unstubAllGlobals()
  })

  it('Report2_NoCase_ShowsEmptyState_WithoutExport', async () => {
    api(() => tasksNewBusiness({ categories: [], totals: { caseType: 'Total', completed: 0, open: 0, total: 0 }, newBusinessPercentage: null, cases: [], caseCount: 0 }))
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('No case of the four categories was created in this period within your scope.')
    // D4: an empty report still says when its figures are from.
    expect(wrapper.text()).toContain('Figures as at')
    expect(wrapper.findAll('button').some((button) => button.text() === 'Export to Excel')).toBe(false)
  })

  it('Report2_LoadFails_ShowsErrorAndRetries_AndLoadingShowsItsState', async () => {
    let fail = true
    api(() => {
      if (fail) {
        throw problem(503, 'report.timed-out', 'The report took too long.')
      }
      return tasksNewBusiness()
    })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The report took too long.')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('table')).toHaveLength(2)

    api(() => new Promise(() => undefined))
    const loading = await open()
    expect(loading.wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  it('E12_AC06_Report2_AFigureListsTheCasesBehindIt', async () => {
    const fake = api(() => tasksNewBusiness())
    const { wrapper, router } = await open('/reports/tasks-new-business-servicing?from=2026-10-01&page=3')

    const links = wrapper.findAll('table').at(0)?.findAll('a') ?? []
    expect(links).toHaveLength(12)
    expect(links[0]?.attributes('href')).toBe('/reports/tasks-new-business-servicing?from=2026-10-01&listCaseType=Servicing&listState=Completed#cases')
    expect(links[1]?.attributes('href')).toBe('/reports/tasks-new-business-servicing?from=2026-10-01&listCaseType=Servicing&listState=Open#cases')
    expect(links[2]?.attributes('href')).toBe('/reports/tasks-new-business-servicing?from=2026-10-01&listCaseType=Servicing#cases')
    expect(links[0]?.attributes('aria-label')).toBe('690 completed Existing Business (Servicing) cases: list them')

    await router.push('/reports/tasks-new-business-servicing?from=2026-10-01&listCaseType=NewBusiness&listState=Open')
    await flushPromises()

    expect(reportCalls(fake).at(-1)).toBe('/api/reports/tasks-new-business-servicing?from=2026-10-01&listCaseType=NewBusiness&listState=Open')
    expect(wrapper.get('#cases').text()).toContain('Cases in the period: New Business, open')
    const all = wrapper.findAll('a').find((link) => link.text() === 'Show all the cases of the period')
    expect(all?.attributes('href')).toBe('/reports/tasks-new-business-servicing?from=2026-10-01#cases')
  })
})

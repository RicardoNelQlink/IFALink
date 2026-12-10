import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import ExecutiveDashboardView from './ExecutiveDashboardView.vue'
import { executiveDashboard } from './fixtures'

describe('ExecutiveDashboardView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function api(handler: (path: string) => unknown) {
    return installFakeApi((path) => (path.startsWith('/api/lookups/') ? { items: [], nextCursor: null } : handler(path)))
  }

  async function open(url = '/dashboards/executive', extraPermissions: string[] = []) {
    seedSession(sampleMe({ permissions: ['system.access', 'dashboard.executive.view', ...extraPermissions] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(ExecutiveDashboardView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  it('Route_Executive_RequiresExecutivePermission', () => {
    const route = createAppRouter(createMemoryHistory()).getRoutes().find((item) => item.name === 'dashboard-executive')

    expect(route?.meta.permission).toEqual(['dashboard.executive.view'])
  })

  it('E11_R09_Loaded_ShowsEverySectionAndTheTrendsByMonth', async () => {
    const fake = api(() => executiveDashboard())
    const { wrapper } = await open('/dashboards/executive?from=2026-01-01&to=2026-02-28')

    expect(fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/dashboards'))).toEqual(['/api/dashboards/executive?from=2026-01-01&to=2026-02-28'])
    for (const heading of ['Trends', 'Business activity', 'Existing business and servicing', 'Cases opened and completed', 'Cases, tasks and SLA performance by branch and provider']) {
      expect(wrapper.findAll('h2').map((item) => item.text())).toContain(heading)
    }
    const trendRows = wrapper.findAll('section[aria-labelledby="executive-trends"] tbody tr')
    expect(trendRows.map((row) => row.find('th').text())).toEqual(['Jan 2026', 'Feb 2026'])
    expect(wrapper.text()).toContain('Beneficiary change')
    expect(wrapper.text()).toContain('75.0%')
    expect(wrapper.findAll('a').map((link) => link.attributes('href'))).toContain('/cases?view=all&createdFrom=2026-01-01&createdTo=2026-02-28&branchId=b1&productProviderId=p1&caseType=Servicing')
  })

  it('E11_R02_OutstandingTasks_OpenTheTaskListOfTheRow', async () => {
    api(() => executiveDashboard({ tasks: [{ branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', created: 4, completed: 1, outstanding: 4 }] }))
    const { wrapper } = await open('/dashboards/executive?from=2026-01-01&to=2026-02-28', ['task.manage'])

    const link = wrapper.findAll('section[aria-labelledby="executive-tasks"] a').at(0)

    expect(link?.attributes('href')).toContain('/tasks?view=team')
    expect(link?.attributes('href')).not.toContain('status=')
    expect(link?.attributes('href')).toContain('branchId=b1')
    expect(link?.attributes('aria-label')).toBe('4 outstanding tasks: open the list')
  })

  it('E11_R02_OutstandingTasks_WithoutTaskManage_ShowTheCountWithoutALink', async () => {
    api(() => executiveDashboard({ tasks: [{ branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', created: 4, completed: 1, outstanding: 4 }] }))
    const { wrapper } = await open('/dashboards/executive?from=2026-01-01&to=2026-02-28')

    const section = wrapper.get('section[aria-labelledby="executive-tasks"]')
    expect(section.findAll('a')).toHaveLength(0)
    expect(section.text()).toContain('4')
  })

  it('E11_R05_Export_DownloadsTheDashboardAsCsvAndAsExcel', async () => {
    const fake = api(() => executiveDashboard())
    fake.download.mockResolvedValue({ blob: new Blob(['x']), fileName: 'executive.xlsx' })
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:fake'), revokeObjectURL: vi.fn() })
    const { wrapper } = await open('/dashboards/executive?from=2026-01-01&to=2026-02-28')

    for (const label of ['Export to CSV', 'Export to Excel']) {
      await wrapper.findAll('button').find((button) => button.text() === 'Export')?.trigger('click')
      expect(wrapper.get('#executive-export').text()).toContain('The dashboard as filtered')
      await wrapper.findAll('button').find((button) => button.text() === label)?.trigger('click')
      await flushPromises()
    }

    expect(fake.download.mock.calls.map(([path]) => path)).toEqual([
      '/api/dashboards/executive/export?from=2026-01-01&to=2026-02-28&format=csv',
      '/api/dashboards/executive/export?from=2026-01-01&to=2026-02-28&format=xlsx',
    ])
    vi.unstubAllGlobals()
  })

  it('Executive_HeadlineFigures_AddUpTheTrendsAndTheSlaShare', async () => {
    api(() => executiveDashboard())
    const { wrapper } = await open()

    const tiles = wrapper.findAll('ul[aria-label="Headline figures"] li').map((tile) => tile.findAll('span, strong').map((part) => part.text()).join(' '))
    expect(tiles).toEqual([
      'Submitted (New Business and Increase) 2 in the period',
      'Issued 1 completed with a policy number',
      'Servicing cases completed 0 of 1 opened',
      'Tasks within SLA 75.0% 1 breach',
      'Tasks created 4 in the period',
      'Tasks completed 4 100.0% of created',
      'Tasks outstanding 0 at period end',
    ])
  })

  it('FR11_2_CasesTasksAndSla_AreOneTableByBranchAndProvider', async () => {
    api(() =>
      executiveDashboard({
        cases: [
          { caseType: 'Servicing', branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', opened: 3, completed: 1 },
          { caseType: 'NewBusiness', branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', opened: 1200, completed: 2 },
        ],
        tasks: [
          { branchId: 'b1', branchName: 'Durban', productProviderId: 'p1', providerName: 'Sanlam', created: 4, completed: 4, outstanding: 0 },
          { branchId: 'b2', branchName: 'Cape Town', productProviderId: 'p1', providerName: 'Sanlam', created: 2, completed: 0, outstanding: 2 },
        ],
      }),
    )
    const { wrapper } = await open()

    const rows = wrapper.findAll('section[aria-labelledby="executive-tasks"] tbody tr').map((row) => row.findAll('th, td').map((cell) => cell.text()))
    expect(rows).toEqual([
      ['Cape Town', 'Sanlam', '0', '0', '2', '0', '2', '–', '0', '0', '–', '0'],
      ['Durban', 'Sanlam', '1\u00a0203', '3', '4', '4', '0', '75.0%', '1', '0', '–', '0'],
    ])
  })

  it('E11_R03_Header_SaysWhenTheFiguresWereCounted', async () => {
    api(() => executiveDashboard())
    const { wrapper } = await open()

    expect(wrapper.get('[data-testid="data-as-at"]').text()).toBe('Data as at 28 Oct 2026')
  })

  it('E11_R09_NothingInThePeriod_ShowsEmptyState', async () => {
    const empty = executiveDashboard()
    api(() => ({
      ...empty,
      businessActivity: [],
      servicing: [],
      cases: [],
      tasks: [],
      slaPerformance: [],
      trends: empty.trends.map((row) => ({ ...row, submitted: 0, issued: 0, casesOpened: 0, casesCompleted: 0, tasksCreated: 0, tasksCompleted: 0, tasksOutstanding: 0 })),
    }))
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('There was no business activity in this period for these filters.')
  })

  it('E11_R09_LoadRefused_ShowsTheError', async () => {
    api(() => {
      throw problem(403, 'permission.not-granted', 'You do not have permission to do this.')
    })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('You do not have permission to do this.')
  })

  it('E11_R09_Loading_ShowsLoadingState', async () => {
    api(() => new Promise(() => undefined))
    const { wrapper } = await open()

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
  })
})

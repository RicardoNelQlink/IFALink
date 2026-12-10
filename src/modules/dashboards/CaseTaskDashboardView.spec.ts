import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import CaseTaskDashboardView from './CaseTaskDashboardView.vue'
import { initiatedCase, managerDashboard, ownDashboard, ownView } from './fixtures'

describe('CaseTaskDashboardView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function api(handler: (path: string) => unknown) {
    return installFakeApi((path) => (path.startsWith('/api/lookups/') ? { items: [], nextCursor: null } : handler(path)))
  }

  function dashboardCalls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/dashboards'))
  }

  async function open(url = '/dashboards/case-task', permissions = ['system.access', 'dashboard.progress.view', 'task.manage'], roles = ['OperationalManager']) {
    seedSession(sampleMe({ permissions, roles }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(CaseTaskDashboardView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  it('Route_CaseTaskDashboard_RequiresProgressPermission', () => {
    const route = createAppRouter(createMemoryHistory()).getRoutes().find((item) => item.name === 'dashboard-case-task')

    expect(route?.meta.permission).toEqual(['dashboard.progress.view'])
  })

  it('E11_R07_ManagerView_ShowsTheThreeTablesWithDrillDownLinks', async () => {
    const fake = api(() => managerDashboard())
    const { wrapper } = await open('/dashboards/case-task?branchId=b1')

    expect(dashboardCalls(fake)).toEqual(['/api/dashboards/case-task?branchId=b1&limit=25'])
    expect(wrapper.get('h1').text()).toBe("Case/Task dashboard: My team's cases")
    expect(wrapper.text()).toContain('New cases opened')
    expect(wrapper.text()).toContain('Karen Example')
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'))
    expect(hrefs).toContain('/cases?view=all&createdFrom=2026-10-28&createdTo=2026-10-28&branchId=b1&productProviderId=p1')
    expect(hrefs).toContain('/tasks?view=team&branchId=b1&productProviderId=p1')
    expect(hrefs).toContain('/tasks?view=team&due=Breached&branchId=b1')
  })

  it('FR01_3_ManagerView_ShowsTheFourCaseStates_EachOpeningTheCaseListWithTheSameFilters', async () => {
    api(() => managerDashboard())
    const { wrapper } = await open('/dashboards/case-task?branchId=b1&caseType=Servicing')

    const states = wrapper.get('[aria-labelledby="manager-case-states"]')
    expect(states.get('h2').text()).toBe('Cases by state')
    const items = states.findAll('li').map((item) => [item.find('.states__label').text(), item.find('a').text()])
    expect(items).toEqual([
      ['Not Yet Started', '6'],
      ['In Progress', '11'],
      ['SLA breached', '2'],
      ['Completed', '4'],
    ])
    expect(states.findAll('a').map((link) => link.attributes('href'))).toEqual([
      '/cases?view=all&status=NotYetStarted&branchId=b1&caseType=Servicing',
      '/cases?view=all&status=InProgress&branchId=b1&caseType=Servicing',
      '/cases?view=all&due=Breached&branchId=b1&caseType=Servicing',
      '/cases?view=all&completedFrom=2026-10-28&completedTo=2026-10-28&branchId=b1&caseType=Servicing',
    ])
    expect(states.find('.states__note--alert').text()).toBe('open, past due or breached')
  })

  it('FR01_3_ManagerView_NoCasesInAnyState_ShowsZeroesWithoutAnAlert', async () => {
    api(() => managerDashboard({ manager: { tenantWide: true, newCases: [], tasks: [], slaBreaches: [], caseStates: { notYetStarted: 0, inProgress: 0, slaBreached: 0, completed: 0 } } }))
    const { wrapper } = await open()

    const states = wrapper.get('[aria-labelledby="manager-case-states"]')
    expect(states.findAll('a').map((link) => link.text())).toEqual(['0', '0', '0', '0'])
    expect(states.find('.states__note--alert').exists()).toBe(false)
    expect(states.text()).toContain('none open')
  })

  it('ManagerView_HeadlineFigures_AddUpTheTables', async () => {
    api(() => managerDashboard())
    const { wrapper } = await open()

    const tiles = wrapper.findAll('ul[aria-label="Headline figures"] li').map((tile) => tile.findAll('span, strong').map((part) => part.text()).join(' '))
    expect(tiles).toEqual([
      'New cases opened 5 in the range',
      'Tasks created 3 in the range',
      'Tasks completed 2 in the range',
      'Outstanding tasks 4 4 SLA breaches in the range',
    ])
    expect(wrapper.findAll('.kpi__note--alert').map((note) => note.text())).toEqual(['4 SLA breaches in the range'])
  })

  it('OwnView_HeadlineFigures_AddUpOpenWorkByDueState', async () => {
    api(() => ownDashboard())
    const { wrapper } = await open('/dashboards/case-task?view=own')

    const tiles = wrapper.findAll('ul[aria-label="Headline figures"] li').map((tile) => tile.findAll('span, strong').map((part) => part.text()).join(' '))
    expect(tiles).toEqual([
      'Open cases and tasks 11 7 cases · 4 tasks',
      'SLA breached 1 Open cases and tasks past their due date',
      'Due today 3 open cases and tasks',
      'Initiated by me 1 cases your staff record initiated',
    ])
  })

  it('E11_R02_ManagerView_WithoutTaskManage_HasNoTeamTaskLinks', async () => {
    api(() => managerDashboard())
    const { wrapper } = await open('/dashboards/case-task', ['system.access', 'dashboard.progress.view'])

    expect(wrapper.findAll('a').some((link) => (link.attributes('href') ?? '').startsWith('/tasks'))).toBe(false)
  })

  it('E11_R06_BothViews_ShowTabs_AndChoosingOneRequestsIt', async () => {
    const fake = api((path) => (path.includes('view=own') ? ownDashboard({ views: ['Manager', 'Own'] }) : managerDashboard({ views: ['Manager', 'Own'] })))
    const { wrapper, router } = await open()

    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs.map((tab) => tab.text())).toEqual(["My team's cases", 'My cases'])
    expect(tabs[0]?.attributes('aria-selected')).toBe('true')
    await tabs[1]?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query).toMatchObject({ view: 'own' })
    expect(dashboardCalls(fake).at(-1)).toBe('/api/dashboards/case-task?view=own&limit=25')
    expect(wrapper.get('h1').text()).toBe('Case/Task dashboard: My cases')
    expect(wrapper.text()).toContain('My open cases: 7')
  })

  it('E11_R08_OwnView_SaysWhatTheOpenWorkCounts', async () => {
    api(() => ownDashboard())
    const { wrapper } = await open('/dashboards/case-task?view=own')

    expect(wrapper.get('[data-testid="own-work-scope"]').text()).toBe('Showing: assigned to me.')
  })

  it('BRS16_AppendixA_SystemAdministrator_LandsOnMyCases_AndSwitchesToAllCasesOverTheOrganisation', async () => {
    const tenant = managerDashboard({ views: ['Own', 'Manager'] })
    if (tenant.manager !== null) {
      tenant.manager.tenantWide = true
    }
    const fake = api((path) => (path.includes('view=manager') ? tenant : ownDashboard({ views: ['Own', 'Manager'] })))
    const { wrapper, router } = await open('/dashboards/case-task', undefined, ['SystemAdministrator'])

    const tabs = wrapper.findAll('[role="tab"]')
    expect(tabs.map((tab) => tab.text())).toEqual(['My cases', 'All cases'])
    expect(tabs[0]?.attributes('aria-selected')).toBe('true')
    expect(wrapper.get('h1').text()).toBe('Case/Task dashboard: My cases')

    await tabs[1]?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query).toMatchObject({ view: 'manager' })
    expect(dashboardCalls(fake).at(-1)).toBe('/api/dashboards/case-task?view=manager')
    expect(wrapper.get('h1').text()).toBe('Case/Task dashboard: All cases')
    expect(wrapper.text()).toContain('Figures for the whole organisation.')
    expect(wrapper.text()).toContain('SLA breaches by team member')
  })

  it('BRS16_AppendixA_SystemAdministratorWhoIsAlsoAnOperationalManager_CallsTheViewTheTeams', async () => {
    api(() => managerDashboard({ views: ['Own', 'Manager'] }))
    const { wrapper } = await open('/dashboards/case-task?view=manager', undefined, ['SystemAdministrator', 'OperationalManager'])

    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['My cases', "My team's cases"])
  })

  it('E11_R08_OwnView_ShowsOpenWorkAndInitiatedCases_WithDrillDownLinks', async () => {
    api(() => ownDashboard())
    const { wrapper } = await open('/dashboards/case-task?view=own&branchId=b1&sort=dueDate')

    expect(wrapper.text()).toContain('My open tasks: 4')
    expect(wrapper.text()).toContain('T-0001: Capture')
    expect(wrapper.text()).toContain('P-100')
    const hrefs = wrapper.findAll('a').map((link) => link.attributes('href'))
    expect(hrefs).toContain('/cases?assignee=me&due=Breached&branchId=b1&sort=dueDate')
    expect(hrefs).toContain('/tasks?view=mine&due=DueToday&branchId=b1&sort=dueDate')
    expect(hrefs).toContain('/cases?initiatedBy=me&status=InProgress&branchId=b1&sort=dueDate')
    expect(hrefs).toContain('/cases/c1')
  })

  it('K5b_OwnView_InitiatedMembershipCase_ShowsItsOutcome_AndOtherCasesShowNone', async () => {
    api(() =>
      ownDashboard({
        own: ownView({
          cases: [
            { ...initiatedCase('c3', 'MB-26-00003'), caseType: 'Membership', status: 'Completed', membershipOutcome: 'Rejected' },
            { ...initiatedCase('c4', 'MB-26-00004'), caseType: 'Membership' },
            initiatedCase('c5', 'NB-26-00005'),
          ],
          policies: [],
        }),
      }),
    )
    const { wrapper } = await open('/dashboards/case-task?view=own')

    const articles = wrapper.findAll('article')
    expect(articles[0]?.text()).toContain('Outcome: Rejected')
    expect(articles[1]?.text()).not.toContain('Outcome:')
    expect(articles[2]?.text()).not.toContain('Outcome:')
  })

  it('E11_R01_FilterChosen_SendsParameterAndKeepsItInRouteQuery', async () => {
    const fake = api(() => ownDashboard())
    const { wrapper, router } = await open('/dashboards/case-task?view=own')

    const target = wrapper.findAll('label').find((item) => item.text().startsWith('From'))?.attributes('for') ?? ''
    await wrapper.get(`[id="${target}"]`).setValue('2026-09-01')
    await flushPromises()

    expect(router.currentRoute.value.query).toMatchObject({ view: 'own', from: '2026-09-01' })
    expect(dashboardCalls(fake).at(-1)).toBe('/api/dashboards/case-task?from=2026-09-01&view=own&limit=25')
  })

  it('E11_R08_OwnView_NextCursor_LoadMoreAppendsCases', async () => {
    const fake = api((path) =>
      path.includes('cursor=next-1')
        ? ownDashboard({ own: ownView({ cases: [initiatedCase('c2', 'NB-26-00002')], policies: [], nextCursor: null }) })
        : ownDashboard({ own: ownView({ nextCursor: 'next-1' }) }),
    )
    const { wrapper } = await open('/dashboards/case-task?view=own')

    await wrapper.findAll('button').find((button) => button.text() === 'Load more')?.trigger('click')
    await flushPromises()

    expect(dashboardCalls(fake).at(-1)).toBe('/api/dashboards/case-task?view=own&limit=25&cursor=next-1')
    expect(wrapper.findAll('article')).toHaveLength(2)
    expect(wrapper.findAll('button').some((button) => button.text() === 'Load more')).toBe(false)
  })

  it('E11_R08_OwnView_NoStaffRecord_Explains', async () => {
    api(() => ownDashboard({ own: ownView({ staffRecordId: null, caseCount: 0, cases: [], policies: [] }) }))
    const { wrapper } = await open('/dashboards/case-task?view=own')

    expect(wrapper.text()).toContain('No staff record is linked to your user')
  })

  it('E11_R05_Export_DownloadsTheViewAsCsv', async () => {
    const fake = api(() => managerDashboard())
    fake.download.mockResolvedValue({ blob: new Blob(['"a"']), fileName: 'case-task.csv' })
    const create = vi.fn(() => 'blob:fake')
    const revoke = vi.fn()
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: revoke })
    const { wrapper } = await open('/dashboards/case-task?branchId=b1')

    await wrapper.findAll('button').find((button) => button.text() === 'Export')?.trigger('click')
    await wrapper.findAll('button').find((button) => button.text() === 'Export to CSV')?.trigger('click')
    await flushPromises()

    expect(fake.download).toHaveBeenCalledWith('/api/dashboards/case-task/export?branchId=b1&view=manager&format=csv')
    expect(create).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })

  it('E11_R05_Export_DownloadsTheViewAsExcel', async () => {
    const fake = api(() => managerDashboard())
    fake.download.mockResolvedValue({ blob: new Blob(['x']), fileName: 'case-task.xlsx' })
    const create = vi.fn(() => 'blob:fake')
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() })
    const { wrapper } = await open('/dashboards/case-task?branchId=b1')

    await wrapper.findAll('button').find((button) => button.text() === 'Export')?.trigger('click')
    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()

    expect(fake.download).toHaveBeenCalledWith('/api/dashboards/case-task/export?branchId=b1&view=manager&format=xlsx')
    expect(create).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })

  it('E11_R05_Export_IsOneMenuOfBothFormats_TheDashboardAsFiltered', async () => {
    api(() => managerDashboard())
    const { wrapper } = await open()

    const exportButton = wrapper.findAll('button').find((button) => button.text() === 'Export')
    expect(exportButton?.attributes('aria-expanded')).toBe('false')
    expect(wrapper.get('#case-task-export').isVisible()).toBe(false)

    await exportButton?.trigger('click')

    expect(exportButton?.attributes('aria-expanded')).toBe('true')
    const menu = wrapper.get('#case-task-export')
    expect(menu.isVisible()).toBe(true)
    expect(menu.findAll('button').map((button) => button.text())).toEqual(['Export to CSV', 'Export to Excel'])
    expect(menu.text()).toContain('The dashboard as filtered')

    await wrapper.get('.export').trigger('keydown', { key: 'Escape' })
    expect(exportButton?.attributes('aria-expanded')).toBe('false')
  })

  it('E11_R03_Header_SaysWhenTheFiguresWereCounted', async () => {
    api(() => managerDashboard())
    const { wrapper } = await open()

    expect(wrapper.get('[data-testid="data-as-at"]').text()).toBe('Data as at 28 Oct 2026')
    expect(wrapper.text()).not.toContain('As on')
  })

  it('FR01_3_OwnView_ShowsMyAssignedCasesByState_EachOpeningMyCaseList', async () => {
    api(() => ownDashboard())
    const { wrapper } = await open('/dashboards/case-task?view=own&branchId=b1', ['system.access', 'dashboard.progress.view'], ['OperationalAdministrator'])

    const states = wrapper.get('[aria-labelledby="own-case-states"]')
    expect(states.get('h2').text()).toBe('My cases (assigned)')
    expect(states.findAll('li').map((item) => [item.find('.states__label').text(), item.find('.states__value').text()])).toEqual([
      ['Not Yet Started', '1'],
      ['In Progress', '2'],
      ['Completed', '9'],
    ])
    expect(states.findAll('a').map((link) => link.attributes('href'))).toEqual([
      '/cases?assignee=me&status=NotYetStarted&branchId=b1',
      '/cases?assignee=me&status=InProgress&branchId=b1',
      '/cases?assignee=me&completedFrom=2026-09-29&completedTo=2026-10-28&branchId=b1',
    ])
    expect(states.findAll('a').map((link) => link.text())).toEqual([
      'Assigned to you, Not Yet Started →',
      'Assigned to you, being worked →',
      'Completed in the selected period →',
    ])
  })

  it('E11_R05_ExportRefused_ShowsTheReason', async () => {
    const fake = api(() => managerDashboard())
    fake.download.mockRejectedValue(problem(403, 'permission.not-granted', 'You do not have permission to do this.'))
    const { wrapper } = await open()

    await wrapper.findAll('button').find((button) => button.text() === 'Export')?.trigger('click')
    await wrapper.findAll('button').find((button) => button.text() === 'Export to CSV')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('.export [role="alert"]').text()).toContain('You do not have permission to do this.')
  })

  it('CaseTask_LoadFails_ShowsErrorAndRetries', async () => {
    let fail = true
    const fake = api(() => {
      if (fail) {
        throw problem(500, 'Failure', 'The dashboard could not be read.')
      }
      return managerDashboard()
    })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The dashboard could not be read.')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('New cases opened')
    expect(dashboardCalls(fake)).toHaveLength(2)
  })

  it('CaseTask_Loading_ShowsLoadingState', async () => {
    api(() => new Promise(() => undefined))
    const { wrapper } = await open()

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  it('CaseTask_NothingInRange_ShowsEachTablesEmptyMessage', async () => {
    api(() => managerDashboard({ manager: { tenantWide: true, newCases: [], tasks: [], slaBreaches: [], caseStates: { notYetStarted: 0, inProgress: 0, slaBreached: 0, completed: 0 } } }))
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('No cases were opened in this range.')
    expect(wrapper.text()).toContain('No SLA was breached in this range.')
    expect(wrapper.text()).toContain('Figures for the whole organisation.')
  })
})

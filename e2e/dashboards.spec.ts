import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

const STATES = ['Breached', 'DueToday', 'DueThisWeek', 'Later', 'NoSla']
const FILTERS = { from: '2026-10-28', to: '2026-10-28', branchId: null, branchName: null, productProviderId: null, providerName: null, caseType: null, status: null }
const BRANCH = '00000000-0000-4000-8000-000000000b01'
const PROVIDER = '00000000-0000-4000-8000-000000000a01'

const manager = {
  tenantWide: false,
  newCases: [{ branchId: BRANCH, branchName: 'Durban', productProviderId: PROVIDER, providerName: 'Sanlam', count: 5 }],
  tasks: [{ branchId: BRANCH, branchName: 'Durban', productProviderId: PROVIDER, providerName: 'Sanlam', created: 3, completed: 2, outstanding: 4 }],
  slaBreaches: [{ assigneeUserId: '00000000-0000-4000-8000-000000000e01', assigneeName: 'Karen Example', queueId: null, queueName: null, tasks: 3, cases: 1 }],
  caseStates: { notYetStarted: 6, inProgress: 11, slaBreached: 2, completed: 4 },
}

function section(total: number) {
  return {
    total,
    byDueState: STATES.map((dueState, index) => ({ dueState, count: index === 0 ? total : 0 })),
    byBranch: [{ branchId: BRANCH, branchName: 'Durban', count: total }],
    byProvider: [{ productProviderId: PROVIDER, providerName: 'Sanlam', count: total }],
  }
}

const own = {
  caseStates: { notYetStarted: 1, inProgress: 2, slaBreached: 1, completed: 9 },
  openCases: section(2),
  openTasks: section(1),
  initiated: {
    staffRecordId: '00000000-0000-4000-8000-000000000f01',
    caseCount: 0,
    limit: 25,
    nextCursor: null,
    openCases: { total: 0, byStatus: [], byDueState: [] },
    openTasks: { total: 0, byStatus: [], byDueState: [] },
    cases: [],
    policies: [],
  },
}

const executive = {
  asOn: '2026-10-28',
  filters: { ...FILTERS, from: '2026-09-01' },
  tenantWide: true,
  months: [
    { index: 0, start: '2026-09-01', end: '2026-09-30' },
    { index: 1, start: '2026-10-01', end: '2026-10-28' },
  ],
  businessActivity: [],
  servicing: [],
  cases: [{ caseType: 'Servicing', branchId: BRANCH, branchName: 'Durban', productProviderId: PROVIDER, providerName: 'Sanlam', opened: 3, completed: 1 }],
  tasks: [],
  slaPerformance: [],
  trends: [0, 1].map((month) => ({
    month,
    submitted: 0,
    submittedValue: 0,
    issued: 0,
    issuedValue: 0,
    servicingOpened: 1,
    servicingCompleted: 0,
    casesOpened: 1 + month,
    casesCompleted: month,
    tasksCreated: 0,
    tasksCompleted: 0,
    tasksOutstanding: 0,
    tasksWithinSlaPercent: null,
    taskBreaches: 0,
    casesWithinSlaPercent: null,
    caseBreaches: 0,
  })),
}

function dashboardsApi(): NonNullable<BackendOptions['api']> {
  return ({ method, path, search }) => {
    if (method !== 'GET') {
      return undefined
    }
    if (path.startsWith('/api/lookups/')) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === '/api/dashboards/case-task') {
      const ownView = new URLSearchParams(search).get('view') === 'own'
      return {
        status: 200,
        body: { view: ownView ? 'Own' : 'Manager', views: ['Manager', 'Own'], asOn: '2026-10-28', filters: FILTERS, manager: ownView ? null : manager, own: ownView ? own : null },
      }
    }
    if (path === '/api/dashboards/executive') {
      return { status: 200, body: executive }
    }
    return undefined
  }
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

const PERMISSIONS = ['system.access', 'content.view', 'dashboard.progress.view', 'dashboard.executive.view']

test.describe('dashboards', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Dashboards_TeamLanding_OpensTheManagerView_AndTheOwnTab', async ({ page }) => {
    await mockBackend(page, { me: { permissions: PERMISSIONS, landingScreen: 'team-cases-dashboard' }, api: dashboardsApi() })
    await signIn(page)

    await expect(page).toHaveURL(/\/dashboards\/case-task\?view=manager$/)
    await expect(page.getByRole('heading', { level: 2, name: 'SLA breaches by team member' })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Headline figures' }).getByRole('listitem')).toHaveCount(4)
    await expect(page.getByRole('heading', { level: 2, name: 'Cases by state' })).toBeVisible()
    await expect(page.getByRole('link', { name: '11 cases in progress: open the list' })).toHaveAttribute('href', '/cases?view=all&status=InProgress')
    await expect(page.getByRole('cell', { name: 'Sanlam' }).first()).toBeVisible()

    await page.getByRole('tab', { name: 'My cases' }).click()
    await expect(page).toHaveURL(/view=own/)
    await expect(page.getByRole('heading', { level: 2, name: 'My open cases: 2' })).toBeVisible()
  })

  test('Dashboards_SystemAdministrator_LandsOnMyCases_AndOpensAllCasesOverTheOrganisation', async ({ page }) => {
    const base = dashboardsApi()
    await mockBackend(page, {
      me: { permissions: PERMISSIONS, landingScreen: 'my-cases-dashboard' },
      api: (request) => {
        if (request.method === 'GET' && request.path === '/api/dashboards/case-task') {
          const managerView = new URLSearchParams(request.search).get('view') === 'manager'
          return {
            status: 200,
            body: {
              view: managerView ? 'Manager' : 'Own',
              views: ['Own', 'Manager'],
              asOn: '2026-10-28',
              filters: FILTERS,
              manager: managerView ? { ...manager, tenantWide: true } : null,
              own: managerView ? null : own,
            },
          }
        }
        return base(request)
      },
    })
    await signIn(page)

    await expect(page.getByRole('tab', { name: 'My cases' })).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('tab', { name: 'All cases' }).click()
    await expect(page).toHaveURL(/view=manager/)
    await expect(page.getByRole('heading', { level: 1, name: 'Case/Task dashboard: All cases' })).toBeVisible()
    await expect(page.getByText('Figures for the whole organisation.')).toBeVisible()
    expect(await violations(page)).toEqual([])
  })

  test('Dashboards_Home_ListsBothDashboards_AndOpensTheExecutiveDashboard', async ({ page }) => {
    await mockBackend(page, { me: { permissions: PERMISSIONS }, api: dashboardsApi() })
    await signIn(page)

    await page.getByRole('link', { name: 'Business Activity and Servicing dashboard' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Business Activity and Servicing dashboard' })).toBeVisible()
    await expect(page.getByRole('rowheader', { name: 'Oct 2026' })).toBeVisible()
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Export to CSV' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Export to Excel' })).toBeVisible()
  })

  for (const theme of ['light', 'dark'] as const) {
    for (const path of ['/dashboards/case-task?view=manager', '/dashboards/case-task?view=own', '/dashboards/executive']) {
      test(`Dashboards_${theme}_${path}_HasNoAxeViolations`, async ({ page }) => {
        await page.addInitScript((value) => {
          window.localStorage.setItem('ifalink.theme', value)
        }, theme)
        await mockBackend(page, { me: { permissions: PERMISSIONS }, api: dashboardsApi() })
        await signIn(page, path)
        await page.getByRole('button', { name: 'Export', exact: true }).click()
        await expect(page.getByRole('button', { name: 'Export to CSV' })).toBeVisible()
        await expect(page.getByRole('button', { name: 'Export to Excel' })).toBeVisible()
        expect(await violations(page)).toEqual([])
      })
    }
  }
})

import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

function task(index: number, status: string, dueState: string) {
  return {
    id: `00000000-0000-4000-8000-000000000d${String(10 + index)}`,
    taskNumber: `T-26-${String(index).padStart(5, '0')}`,
    title: `Task ${String(index)}`,
    caseId: '00000000-0000-4000-8000-000000000c11',
    caseNumber: 'CS-26-00001',
    caseType: 'NewBusiness',
    status,
    priority: 'Medium',
    isMandatory: false,
    dueDate: '2026-10-30',
    dueState,
    slaActivatedAt: '2026-10-20T08:00:00Z',
    assigneeUserId: null,
    holderName: null,
    createdAt: '2026-10-20T08:00:00Z',
    version: 1,
    startedAt: status === 'NotYetStarted' ? null : '2026-10-20T08:00:00Z',
    providerName: 'Example Life',
    clientSurname: 'Smit',
    slaBusinessDays: 5,
  }
}

const TASKS = [task(1, 'InProgress', 'Overdue'), task(2, 'InProgress', 'DueToday'), task(3, 'NotYetStarted', 'Upcoming'), { ...task(4, 'InProgress', 'NoDueDate'), dueDate: null, slaBusinessDays: null }]

function tasksApi(): NonNullable<BackendOptions['api']> {
  return ({ method, path }) => {
    if (path.startsWith('/api/lookups/') && method === 'GET') {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === '/api/tasks' && method === 'GET') {
      return { status: 200, body: { items: TASKS, nextCursor: null, counts: { mine: 4, team: 11 } } }
    }
    return undefined
  }
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('task list', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, {
      me: { permissions: ['system.access', 'content.view', 'task.execute'] },
      api: tasksApi(),
    })
    await signIn(page)
  })

  test('Tasks_NavigationAndSelection_ShowsRowsAndBulkActions', async ({ page }) => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tasks' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'My tasks' })).toBeVisible()
    await expect(page.getByRole('tab', { name: 'My tasks (4)', selected: true })).toBeVisible()
    // BRS v1.7 FR04.9: tasks are not placed in a queue, so the list has no queue view.
    await expect(page.getByRole('tab', { name: /Queue/ })).toHaveCount(0)
    await expect(page.getByRole('columnheader', { name: 'Client' })).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Smit' })).toHaveCount(4)
    await expect(page.getByRole('rowheader')).toHaveText([/Breached\s*1/, /Due today\s*1/, /Upcoming\s*1/, /No SLA\s*1/])
    await expect(page.getByRole('button', { name: 'Start selected' })).toBeDisabled()
    await page.getByLabel('Select task T-26-00001').check()
    await expect(page.getByRole('button', { name: 'Start selected (1)' })).toBeEnabled()
    await expect(page.getByRole('link', { name: 'Task 1', exact: true })).toHaveAttribute('href', '/tasks/00000000-0000-4000-8000-000000000d11')
  })

  for (const theme of ['light', 'dark'] as const) {
    test(`Tasks_${theme}_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto('/tasks')
      await expect(page.getByRole('row')).toHaveCount(9)
      await page.getByLabel('Select task T-26-00002').check()
      expect(await violations(page)).toEqual([])
    })
  }
})

const FIRST_TASK = '00000000-0000-4000-8000-000000000d11'

/**
 * Answers as the API does: a task's assignee candidates are read for a caller who may reassign it (`task.manage` here), and refused
 * otherwise; `refusals` is how many reads to refuse first, as a read the API refuses for any other reason.
 */
function reassignApi(permissions: readonly string[], requests: string[], refusals = 0): NonNullable<BackendOptions['api']> {
  const base = tasksApi()
  let refused = 0
  return (request) => {
    if (request.path.endsWith('/assignee-candidates')) {
      requests.push(request.path)
      if (!permissions.includes('task.manage') || refused < refusals) {
        refused += 1
        return { status: 403, body: { status: 403, code: 'permission.not-granted', title: 'You do not have permission to do this.', correlationId: 'corr-0001' } }
      }
      return { status: 200, body: { items: [{ userId: '00000000-0000-4000-8000-000000000b01', displayName: 'Cape Example', role: 'OperationalAdministrator' }], nextCursor: null, queues: [] } }
    }
    return base(request)
  }
}

test.describe('task reassignment', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('TaskReassign_WithoutTaskManage_OffersNoReassignAndReadsNoCandidates', async ({ page }) => {
    const permissions = ['system.access', 'content.view', 'task.execute']
    const requests: string[] = []
    await mockBackend(page, { me: { permissions }, api: reassignApi(permissions, requests) })
    await signIn(page)
    await page.goto('/tasks')

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.getByLabel('Select task T-26-00001').check()
    await expect(page.getByRole('button', { name: 'Reassign' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Not permitted' })).toHaveCount(0)
    expect(requests).toEqual([])
  })

  test('TaskReassign_TaskManageWithoutCaseReassign_OpensTheDialogAndOffersTheTasksCandidates', async ({ page }) => {
    const permissions = ['system.access', 'content.view', 'task.execute', 'task.manage']
    const requests: string[] = []
    await mockBackend(page, { me: { permissions }, api: reassignApi(permissions, requests) })
    await signIn(page)
    await page.goto('/tasks')

    await page.getByLabel('Select task T-26-00001').check()
    await page.getByRole('button', { name: 'Reassign' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await dialog.getByRole('combobox').focus()
    await expect(dialog.getByRole('option', { name: /Cape Example/ })).toBeVisible()
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.every((path) => path.startsWith(`/api/tasks/${FIRST_TASK}/assignee-candidates`))).toBe(true)
  })

  test('TaskReassign_ARefusedCandidatesRead_ShowsTheErrorInsideTheDialogWithRetry_NotTheNotPermittedPage', async ({ page }) => {
    const permissions = ['system.access', 'content.view', 'task.execute', 'task.manage']
    const requests: string[] = []
    await mockBackend(page, { me: { permissions }, api: reassignApi(permissions, requests, 1) })
    await signIn(page)
    await page.goto('/tasks')

    await page.getByLabel('Select task T-26-00001').check()
    await page.getByRole('button', { name: 'Reassign' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('combobox').focus()
    await expect(dialog.getByRole('alert')).toContainText('could not be loaded')
    await expect(page.getByRole('heading', { name: 'Not permitted' })).toHaveCount(0)

    await dialog.getByRole('button', { name: 'Try again' }).click()
    await expect(dialog.getByRole('option', { name: /Cape Example/ })).toBeVisible()
    expect(requests).toHaveLength(2)
  })
})

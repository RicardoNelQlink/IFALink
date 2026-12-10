import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

const TASK_ID = '00000000-0000-4000-8000-000000000f11'
const CASE_ID = '00000000-0000-4000-8000-000000000c21'
const USER_ID = '00000000-0000-4000-8000-0000000000a9'

const READER = ['system.access', 'content.view', 'dashboard.progress.view']
const WORKER = [...READER, 'case.create', 'task.execute', 'task.manage']

function caseRow(index: number, caseType: string) {
  return {
    id: `00000000-0000-4000-8000-000000000c${String(10 + index)}`,
    caseNumber: `CS-26-${String(index).padStart(5, '0')}`,
    caseType,
    status: 'InProgress',
    title: `Case ${String(index)}`,
    policyId: null,
    policyNumber: null,
    clientSurname: `Example${String(index)}`,
    productProviderId: null,
    providerName: 'Example Provider',
    branchId: null,
    branchName: 'Example Branch',
    assigneeUserId: null,
    assigneeName: 'Ada Example',
    queueId: null,
    queueName: null,
    priority: 'Normal',
    createdAt: `2026-10-${String(10 + index)}T08:00:00Z`,
    closedAsNtu: false,
    dueDate: null,
    slaBreached: false,
    ntuReasonCategory: null,
    ntuReasonText: null,
    servicingTypeId: null,
    servicingTypeName: null,
    version: 1,
  }
}

const CASES = [caseRow(1, 'NewBusiness'), caseRow(2, 'Servicing'), caseRow(3, 'Servicing')]

function taskRow() {
  return {
    id: TASK_ID,
    taskNumber: 'TSK-01039',
    title: 'Are all required documents correct and complete?',
    caseId: CASE_ID,
    caseNumber: 'SV-26-01169',
    caseType: 'Servicing',
    status: 'InProgress',
    priority: 'Medium',
    isMandatory: true,
    dueDate: '2026-11-04',
    dueState: 'DueToday',
    slaActivatedAt: '2026-11-02T08:00:00Z',
    assigneeUserId: USER_ID,
    holderName: 'Aisha Example',
    createdAt: '2026-11-02T08:00:00Z',
    version: 3,
    startedAt: '2026-11-02T09:15:00Z',
    providerName: 'Example Life',
    clientSurname: 'Smit',
    slaBusinessDays: 1,
  }
}

function taskDetail() {
  return {
    id: TASK_ID,
    taskNumber: 'TSK-01039',
    caseId: CASE_ID,
    title: 'Are all required documents correct and complete?',
    description: 'Check that every document the servicing request needs is on the case and readable.',
    status: 'InProgress',
    assigneeUserId: USER_ID,
    holderName: 'Aisha Example',
    queueId: null,
    priority: 'Medium',
    slaBusinessDays: 1,
    isMandatory: true,
    dueDate: '2026-11-04',
    originalDueDate: null,
    dueDateOverrideReason: null,
    isSlaBreached: false,
    breachedAt: null,
    sequence: 2,
    isDocumentsCheck: true,
    documentsComplete: null,
    cancellationReason: null,
    completedAt: null,
    cancelledAt: null,
    startedAt: '2026-11-02T09:15:00Z',
    version: 3,
  }
}

interface State {
  posts: { path: string; body: unknown }[]
}

function api(state: State): NonNullable<BackendOptions['api']> {
  return ({ method, path, body }) => {
    if (method === 'POST') {
      state.posts.push({ path, body })
      if (path.endsWith('/comments')) {
        return { status: 200, body: { id: 'c2', taskId: TASK_ID, commentText: 'Certified copy checked.', createdByUserId: USER_ID, createdByName: 'Aisha Example', createdAt: '2026-11-04T09:01:00Z' } }
      }
      return { status: 200, body: { ...taskDetail(), status: 'Completed', documentsComplete: false, completedAt: '2026-11-04T09:00:00Z', version: 4 } }
    }
    if (path.startsWith('/api/lookups/')) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === '/api/policies/capture-fields') {
      return { status: 200, body: [] }
    }
    if (path === '/api/cases') {
      return { status: 200, body: { items: CASES, nextCursor: null } }
    }
    if (path === '/api/tasks') {
      return { status: 200, body: { items: [taskRow()], nextCursor: null, counts: { mine: 1, team: 1 } } }
    }
    if (path === '/api/policies' || path === '/api/brokers') {
      return { status: 200, body: { items: [], nextCursor: null, totalCount: 0 } }
    }
    if (path === `/api/tasks/${TASK_ID}`) {
      return { status: 200, body: taskDetail() }
    }
    if (path === `/api/tasks/${TASK_ID}/comments`) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === `/api/cases/${CASE_ID}`) {
      return {
        status: 200,
        body: { id: CASE_ID, caseNumber: 'SV-26-01169', caseType: 'Servicing', title: 'Servicing: Smit: Example Life', status: 'InProgress', policyId: null, policyNumber: null, policyIdText: null, clientName: 'A. Smit', productProviderId: null, servicingTypeName: 'Change of banking details', version: 2 },
      }
    }
    if (path === `/api/cases/${CASE_ID}/documents`) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    return undefined
  }
}

/** Presses Tab until the locator has focus, as a keyboard user would; fails when it is never reached. */
async function tabTo(page: Page, target: Locator, limit = 80): Promise<void> {
  for (let step = 0; step < limit; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) {
      return
    }
    await page.keyboard.press('Tab')
  }
  throw new Error('The control is not reachable by Tab.')
}

async function open(page: Page, permissions: string[], state: State = { posts: [] }): Promise<State> {
  await mockBackend(page, { api: api(state), me: { permissions } })
  await signIn(page)
  return state
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('keyboard flow', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Keyboard_OnlyFromTheLandingScreen_FiltersTheCaseListAndOpensACase', async ({ page }) => {
    await open(page, READER)
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

    await tabTo(page, page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { level: 1, name: 'All cases' })).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(4)

    await tabTo(page, page.getByLabel('Type'))
    await page.keyboard.type('Serv')
    await expect(page).toHaveURL(/caseType=Servicing/)

    await tabTo(page, page.getByRole('link', { name: 'CS-26-00002' }))
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp('/cases/00000000-0000-4000-8000-000000000c12$'))
  })

  test('Keyboard_OnlyFromTheTaskList_OpensATaskAndCompletesTheDocumentsCheck', async ({ page }) => {
    const state = await open(page, WORKER)

    await page.keyboard.press('Alt+Shift+M')
    await expect(page.getByRole('heading', { level: 1, name: 'My tasks' })).toBeVisible()
    await tabTo(page, page.getByRole('link', { name: 'Are all required documents correct and complete?' }))
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(new RegExp(`/tasks/${TASK_ID}$`))
    await expect(page.getByRole('heading', { level: 1, name: 'Are all required documents correct and complete?' })).toBeVisible()

    await tabTo(page, page.getByLabel('Add a comment'))
    await page.keyboard.type('Certified copy checked.')
    await tabTo(page, page.getByRole('button', { name: 'Complete task' }))
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    // Focus starts on the group's first radio; the arrow key moves within the group, as for any radio group.
    await expect(page.getByRole('dialog').getByRole('radio').first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(page.getByRole('radio', { name: /^No/ })).toBeChecked()
    await tabTo(page, page.getByRole('dialog').getByRole('button', { name: 'Complete task' }))
    await page.keyboard.press('Enter')

    await expect
      .poll(() => state.posts.map((item) => item.path))
      .toEqual(expect.arrayContaining([`/api/tasks/${TASK_ID}/complete`, `/api/tasks/${TASK_ID}/comments`]))
  })

  test('SkipLink_IsTheFirstStopOfTheTabOrder_VisibleOnFocus_AndMovesFocusToTheMainRegion', async ({ page }) => {
    await open(page, READER)
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

    await page.keyboard.press('Tab')
    const skip = page.getByRole('link', { name: 'Skip to main content' })
    await expect(skip).toBeFocused()
    await expect(skip).toBeInViewport()

    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toBeFocused()
    await page.keyboard.press('Tab')
    expect(await page.evaluate(() => document.activeElement?.closest('header') === null)).toBe(true)
  })

  test('NarrowMenu_OpenedWithTheKeyboard_TakesFocusIntoTheMenuSoTheNextTabStaysInIt', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await open(page, READER)
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

    await tabTo(page, page.getByRole('button', { name: 'Open menu' }))
    await page.keyboard.press('Enter')
    const menu = page.getByRole('navigation', { name: 'Main' })
    await expect(menu.getByRole('link', { name: 'Dashboard' })).toBeFocused()

    await page.keyboard.press('Tab')
    await expect(menu.getByRole('link', { name: 'Cases' })).toBeFocused()
  })

  test('Shortcuts_NewCaseAndMyTasks_NavigateWithThePermissionOnly', async ({ page }) => {
    await open(page, WORKER)
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

    await page.keyboard.press('Alt+Shift+N')
    await expect(page).toHaveURL(/\/cases\/new$/)

    await page.keyboard.press('Alt+Shift+M')
    await expect(page).toHaveURL(/\/tasks$/)
    await expect(page.getByRole('heading', { level: 1, name: 'My tasks' })).toBeVisible()
  })

  test('Shortcuts_NewCaseWithoutThePermission_DoesNothing', async ({ page }) => {
    await open(page, READER)
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

    await page.keyboard.press('Alt+Shift+N')
    await page.keyboard.press('Alt+Shift+K')

    await expect(page).toHaveURL(/\/$/)
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('New case')).toHaveCount(0)
  })

  for (const list of [
    { path: '/cases', label: 'Search cases' },
    { path: '/tasks', label: 'Search tasks' },
    { path: '/policies', label: 'Policy ID, number, legacy reference or surname' },
    { path: '/brokers', label: 'Search' },
  ]) {
    test(`Shortcuts_FocusSearch_On${list.path.slice(1)}List_FocusesTheSearchBox`, async ({ page }) => {
      await open(page, READER)
      await page.goto(list.path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      await page.keyboard.press('Alt+Shift+F')

      await expect(page.getByLabel(list.label, { exact: true })).toBeFocused()
    })
  }

  test('Shortcuts_SaveInsideATextField_SubmitsTheFormInsteadOfTheBrowsersSave', async ({ page }) => {
    const state = await open(page, [...READER, 'config.masterdata.manage'])
    await page.goto('/policies/new')
    await expect(page.getByRole('heading', { level: 1, name: 'Create policy' })).toBeVisible()
    await page.getByLabel('Monthly premium (R)').focus()

    await page.keyboard.press('Control+S')

    await expect.poll(() => state.posts.map((item) => item.path)).toEqual(['/api/policies'])
  })

  test('HelpPanel_OpenedByTheAccountMenuAndTheShortcut_TurnsShortcutsOffAndOnForTheTab', async ({ page }) => {
    await open(page, WORKER)
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

    await page.getByRole('button', { name: /account/i }).click()
    await page.getByRole('button', { name: 'Keyboard shortcuts' }).click()
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText('Alt+Shift+N')).toBeVisible()
    await expect(dialog.getByText('Alt+Shift+M')).toBeVisible()

    await page.keyboard.press('Tab')
    await expect(dialog.getByRole('button', { name: 'Turn shortcuts off' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(dialog.getByRole('button', { name: 'Turn shortcuts on' })).toBeVisible()
    expect(await page.evaluate(() => window.sessionStorage.getItem('ifalink.shortcuts.off'))).toBe('1')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    await page.keyboard.press('Alt+Shift+M')
    await expect(page).toHaveURL(/\/$/)

    await page.reload()
    await page.keyboard.press('Alt+Shift+M')
    await expect(page).toHaveURL(/\/$/)

    await page.getByRole('button', { name: /account/i }).click()
    await page.getByRole('button', { name: 'Keyboard shortcuts' }).click()
    await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).getByRole('button', { name: 'Turn shortcuts on' }).click()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Alt+Shift+M')
    await expect(page).toHaveURL(/\/tasks$/)
  })

  test('HelpPanel_OpenWithTheShortcut_ClosesWithItAndWithClose', async ({ page }) => {
    await open(page, WORKER)
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

    await page.keyboard.press('Alt+Shift+K')
    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused()

    await page.keyboard.press('Alt+Shift+K')
    await expect(dialog).toHaveCount(0)
  })

  for (const theme of ['light', 'dark'] as const) {
    test(`HelpPanel_${theme}_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await open(page, WORKER)
      await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()

      await page.keyboard.press('Alt+Shift+K')
      await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()

      expect(await violations(page)).toEqual([])
    })
  }
})

import { expect, test, type APIRequestContext, type APIResponse, type Locator, type Page } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, baseline, record, signIn, unique, who } from './support/system'

/**
 * Plan section 6.13: case allocation (BRS v1.7 FR04.1, FR04.9, Appendix A of 26 November 2026). Whoever holds case.assign
 * chooses the assignee, among the roles the tenant's case assignment rules allow; anyone else is assigned the case themselves.
 * There are no queues. ALC-04 and ALC-05 change shared configuration and restore it in a finally block.
 */

const PROVIDER = 'Sanlam'
const PRODUCT = 'Sanlam Sky'
const BROKER = 'Broker North 1, E2E'
const RESTORE = 'E2E restore'

interface Lookup {
  id: string
  name: string
}

interface CaseView {
  id: string
  caseNumber: string
  assigneeUserId: string | null
  version: number
}

interface TaskView {
  id: string
  version: number
}

interface CandidatePage {
  items: { userId: string; displayName: string; role: string }[]
  nextCursor: string | null
  queues: unknown[]
  assignsCaller?: boolean
}

interface Problem {
  code: string
  errors?: Record<string, string[]>
}

interface AssignmentRule {
  id: string
  assigningRole: string
  assignableRoles: string[]
  version: number
}

interface MatrixCell {
  id: string
  systemRole: string
  permissionCode: string
  granted: boolean
  version: number
  lockedReason?: string | null
}

interface HistoryItem {
  entityType: string
  entityId: string | null
  action: string
  actorUserId: string | null
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
}

function userId(key: string): string {
  const found = baseline().personas[key]
  if (found === undefined) {
    throw new Error(`No persona ${key} in the baseline.`)
  }
  return found.userId
}

function displayName(key: string): string {
  return who(key).displayName
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
}

async function body<T>(response: APIResponse, what: string): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${what}: ${String(response.status())} ${text}`).toBe(true)
  return JSON.parse(text) as T
}

async function lookup(api: APIRequestContext, list: string, name: string, query = ''): Promise<string> {
  const page = await body<{ items: Lookup[] }>(await api.get(`/api/lookups/${list}?limit=200${query}`), `lookup ${list}`)
  const found = page.items.find((item) => item.name === name)
  if (found === undefined) {
    throw new Error(`No ${name} in the ${list} list.`)
  }
  return found.id
}

async function providerAndProduct(api: APIRequestContext): Promise<{ provider: string; product: string }> {
  const provider = await lookup(api, 'providers', PROVIDER)
  return { provider, product: await lookup(api, 'products', PRODUCT, `&providerId=${provider}`) }
}

/** A New Business case created by A-OM through the API and assigned to A-OA. */
async function arrangeCase(title: string): Promise<CaseView> {
  const om = await apiAs(who('A-OM'))
  try {
    const { provider, product } = await providerAndProduct(om)
    return await body<CaseView>(
      await om.post('/api/cases', { data: { caseType: 'NewBusiness', title, brokerId: record('broker.north.1'), productProviderId: provider, productId: product, assigneeUserId: userId('A-OA') } }),
      'arrange a New Business case',
    )
  } finally {
    await om.dispose()
  }
}

async function creationCandidates(api: APIRequestContext): Promise<CandidatePage> {
  const { provider, product } = await providerAndProduct(api)
  return body<CandidatePage>(
    await api.get(`/api/cases/assignee-candidates?caseType=NewBusiness&brokerId=${record('broker.north.1')}&productProviderId=${provider}&productId=${product}&limit=100`),
    'creation candidates',
  )
}

async function nextCaseNumber(): Promise<number> {
  const sa = await apiAs(who('A-SA'))
  try {
    const rules = await body<{ items: { entityType: string; nextValue: number }[] }>(await sa.get('/api/admin/numbering-rules'), 'numbering rules')
    return rules.items.find((rule) => rule.entityType === 'Case')?.nextValue ?? -1
  } finally {
    await sa.dispose()
  }
}

async function casesTitled(title: string): Promise<number> {
  const sa = await apiAs(who('A-SA'))
  try {
    const listed = await body<{ items: { title: string }[] }>(await sa.get('/api/cases?caseType=NewBusiness&limit=200'), 'cases')
    return listed.items.filter((item) => item.title === title).length
  } finally {
    await sa.dispose()
  }
}

async function assignmentRules(api: APIRequestContext): Promise<AssignmentRule[]> {
  return (await body<{ items: AssignmentRule[] }>(await api.get('/api/admin/case-assignment-rules'), 'case assignment rules')).items
}

async function matrixCell(api: APIRequestContext, role: string, code: string): Promise<MatrixCell> {
  const cells = (await body<{ items: MatrixCell[] }>(await api.get('/api/admin/role-permissions'), 'role permissions')).items
  const cell = cells.find((item) => item.systemRole === role && item.permissionCode === code)
  if (cell === undefined) {
    throw new Error(`No cell ${code} for ${role}.`)
  }
  return cell
}

async function auditCount(api: APIRequestContext, query: string): Promise<number> {
  return (await body<{ totalCount: number }>(await api.get(`/api/admin/audit?${query}&limit=1&includeTotal=true`), 'audit')).totalCount
}

/** Step 1 of the wizard for a New Business case, then the Confirm step. */
async function newBusinessStepOne(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'New case' })).toBeVisible()
  await page.getByLabel('New Business').check()
  await page.getByRole('combobox', { name: /^Provider/ }).click()
  await page.getByRole('option', { name: PROVIDER, exact: true }).click()
  await page.getByLabel(/Product type/).selectOption({ label: PRODUCT })
  await page.getByRole('combobox', { name: /^Broker/ }).click()
  await page.getByRole('option', { name: BROKER }).click()
  await page.getByRole('button', { name: 'Next: confirm' }).click()
  await expect(page.getByRole('heading', { level: 3, name: 'Assignment' })).toBeVisible()
}

/** Opens an assignee picker and waits until it has loaded its options or says there are none. */
async function openPicker(page: Page, picker: Locator): Promise<Locator> {
  await picker.click()
  const listbox = page.getByRole('listbox')
  await expect(listbox.or(page.getByText('No matching users.'))).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveCount(0)
  return listbox
}

/** Nothing in the area speaks of a queue, and no action claims or releases work. */
async function expectNoQueue(area: Locator, where: string): Promise<void> {
  await expect(area.getByText(/queue/i), `${where}: no queue mentioned`).toHaveCount(0)
  for (const role of ['button', 'link', 'tab', 'option', 'menuitem', 'columnheader', 'group'] as const) {
    await expect(area.getByRole(role, { name: /queue|\bclaim\b|^release\b|\brelease (case|task)/i }), `${where}: no ${role} for a queue, claim or release`).toHaveCount(0)
  }
  await expect(area.locator('option').filter({ hasText: /queue/i }), `${where}: no queue in any list`).toHaveCount(0)
}

test.describe('6.13 Case allocation', () => {
  test('ALC-01 P: A-OM opens the assignee choice when creating a case and only Operational Administrators in scope are offered, no queue', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-OM'), '/cases/new')
    await newBusinessStepOne(page)
    const listbox = await openPicker(page, page.getByRole('combobox', { name: /^Assignee/ }))
    await capture(page, testInfo, 'Assignee choice offered to A-OM')

    const om = await apiAs(who('A-OM'))
    const candidates = await creationCandidates(om)
    await om.dispose()
    expect(candidates.queues).toEqual([])
    expect(candidates.assignsCaller).toBe(false)
    expect(candidates.items.length).toBeGreaterThan(0)
    for (const item of candidates.items) {
      expect(item.role, `${item.displayName} is an Operational Administrator`).toBe('OperationalAdministrator')
    }
    const offered = candidates.items.map((item) => item.userId)
    expect(offered).toContain(userId('A-OA'))
    expect(offered).toContain(userId('A-OA3'))
    for (const key of ['A-OA2', 'A-EA', 'A-OM', 'A-SA', 'A-GM', 'A-GU']) {
      expect(offered, `${key} not offered`).not.toContain(userId(key))
    }

    const options = listbox.getByRole('option')
    await expect(options).toHaveCount(candidates.items.length)
    for (const item of candidates.items) {
      await expect(listbox.getByRole('option', { name: new RegExp(`^${escape(item.displayName)} Operational Administrator$`) })).toHaveCount(1)
    }
    for (const key of ['A-OA2', 'A-EA', 'A-OM', 'A-SA']) {
      await expect(listbox.getByRole('option', { name: new RegExp(`^${escape(displayName(key))} `) }), `${key} not offered on the screen`).toHaveCount(0)
    }
    await expect(listbox.getByRole('group')).toHaveCount(1)
    await expect(listbox.getByRole('group', { name: 'Users' })).toBeVisible()
    await expectNoQueue(page.getByRole('main'), 'creation wizard')
    await page.context().close()
  })

  test('ALC-02 N: A-OM calls the API to create a case assigned to an Executive Assistant and is refused; no case is created', async () => {
    const title = `E2E ALC-02 ${unique()}`
    const before = await nextCaseNumber()
    const om = await apiAs(who('A-OM'))
    const { provider, product } = await providerAndProduct(om)
    const response = await om.post('/api/cases', {
      data: { caseType: 'NewBusiness', title, brokerId: record('broker.north.1'), productProviderId: provider, productId: product, assigneeUserId: userId('A-EA') },
    })
    expect(response.status()).toBe(400)
    const problem = (await response.json()) as Problem
    await om.dispose()
    expect(problem.code).toBe('validation.failed')
    expect(problem.errors?.['assigneeUserId']).toBeDefined()
    expect(await casesTitled(title)).toBe(0)
    expect(await nextCaseNumber()).toBe(before)
  })

  test('ALC-03 N: A-OM and A-OA find no queue, claim or release on creation, reassignment, the lists and the dashboard; the API refuses a queue', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E ALC-03 ${unique()}`)
    const om = await apiAs(who('A-OM'))
    const tasks = await body<TaskView[]>(await om.get(`/api/cases/${made.id}/tasks`), 'case tasks')
    expect(tasks.length).toBeGreaterThan(0)
    const task = tasks[0]
    if (task === undefined) {
      throw new Error('The case has no task.')
    }

    // A-OM: the creation wizard's assignee choice.
    const creation = await signIn(browser, who('A-OM'), '/cases/new')
    await newBusinessStepOne(creation)
    await openPicker(creation, creation.getByRole('combobox', { name: /^Assignee/ }))
    await expectNoQueue(creation.getByRole('main'), 'A-OM creation wizard')
    await capture(creation, testInfo, 'A-OM creation: users only')
    await creation.context().close()

    // A-OM: the case, its reassignment and the case list.
    const detail = await signIn(browser, who('A-OM'), `/cases/${made.id}`)
    await expect(detail.getByRole('heading', { level: 1, name: new RegExp(`^${made.caseNumber}: `) })).toBeVisible()
    await expectNoQueue(detail.getByRole('main'), 'A-OM case detail')
    await detail.getByRole('button', { name: 'Reassign', exact: true }).click()
    const reassign = detail.getByRole('dialog', { name: 'Reassign case' })
    await openPicker(detail, reassign.getByRole('combobox', { name: /^Reassign to/ }))
    await expectNoQueue(reassign, 'case reassignment')
    await capture(detail, testInfo, 'A-OM case reassignment: users only')
    await reassign.getByRole('heading', { name: 'Reassign case' }).click()
    await reassign.getByRole('button', { name: 'Cancel' }).click()
    await expect(reassign).toHaveCount(0)
    await detail.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases', exact: true }).click()
    await expect(detail).toHaveURL(/\/cases$/)
    await expect(detail.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(detail.getByRole('main').getByRole('table')).toBeVisible()
    await expectNoQueue(detail.getByRole('main'), 'A-OM case list')
    await capture(detail, testInfo, 'A-OM case list: no queue filter')
    await detail.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tasks', exact: true }).click()
    await expect(detail).toHaveURL(/\/tasks/)
    await expect(detail.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(detail.getByRole('tab').first()).toBeVisible()
    await expectNoQueue(detail.getByRole('main'), 'A-OM task list')
    await capture(detail, testInfo, 'A-OM task list: no queue view')
    await detail.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Dashboard', exact: true }).click()
    await expect(detail.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
    await expectNoQueue(detail.getByRole('main'), 'A-OM dashboard')
    await capture(detail, testInfo, 'A-OM dashboard: no queue')
    await detail.context().close()

    // A-OM: the case and task dashboard and a task's reassignment.
    const dashboard = await signIn(browser, who('A-OM'), '/dashboards/case-task')
    await expect(dashboard.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(dashboard.getByRole('group', { name: 'Dashboard filters' })).toBeVisible()
    await expectNoQueue(dashboard.getByRole('main'), 'case and task dashboard')
    await capture(dashboard, testInfo, 'Case and task dashboard: no queue')
    await dashboard.context().close()

    const taskPage = await signIn(browser, who('A-OM'), `/tasks/${task.id}`)
    await expect(taskPage.getByRole('heading', { level: 1 })).toBeVisible()
    await expectNoQueue(taskPage.getByRole('main'), 'task detail')
    await taskPage.getByRole('button', { name: 'Reassign', exact: true }).click()
    const taskDialog = taskPage.getByRole('dialog', { name: 'Reassign tasks' })
    await openPicker(taskPage, taskDialog.getByRole('combobox', { name: /^Reassign to/ }))
    await expectNoQueue(taskDialog, 'task reassignment')
    await capture(taskPage, testInfo, 'Task reassignment: users only')
    await taskDialog.getByRole('heading', { name: 'Reassign tasks' }).click()
    await taskDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(taskDialog).toHaveCount(0)
    await taskPage.context().close()

    // A-OA: creation (assigned themselves), the case, the task list.
    const oaCreation = await signIn(browser, who('A-OA'), '/cases/new')
    await newBusinessStepOne(oaCreation)
    await expect(oaCreation.getByLabel('Assignee', { exact: true })).toHaveValue(`${displayName('A-OA')} (you)`)
    await expectNoQueue(oaCreation.getByRole('main'), 'A-OA creation wizard')
    await capture(oaCreation, testInfo, 'A-OA creation: assigned themselves, no queue')
    await oaCreation.context().close()

    const oaDetail = await signIn(browser, who('A-OA'), `/cases/${made.id}`)
    await expect(oaDetail.getByRole('heading', { level: 1, name: new RegExp(`^${made.caseNumber}: `) })).toBeVisible()
    await expectNoQueue(oaDetail.getByRole('main'), 'A-OA case detail')
    await capture(oaDetail, testInfo, 'A-OA case detail: no claim or release')
    await oaDetail.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tasks', exact: true }).click()
    await expect(oaDetail).toHaveURL(/\/tasks/)
    await expect(oaDetail.getByRole('heading', { level: 1 })).toBeVisible()
    await expectNoQueue(oaDetail.getByRole('main'), 'A-OA task list')
    await oaDetail.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases', exact: true }).click()
    await expect(oaDetail.getByRole('main').getByRole('table')).toBeVisible()
    await expectNoQueue(oaDetail.getByRole('main'), 'A-OA case list')
    await capture(oaDetail, testInfo, 'A-OA case list: no queue')
    await oaDetail.context().close()

    // The API: a queue is refused as holder everywhere, and the candidate lists hold no queue.
    const queueId = '01a22281-0000-7000-8000-0000000e2e01'
    const { provider, product } = await providerAndProduct(om)
    const created = await om.post('/api/cases', {
      data: { caseType: 'NewBusiness', title: `E2E ALC-03 queue ${unique()}`, brokerId: record('broker.north.1'), productProviderId: provider, productId: product, queueId },
    })
    const reassigned = await om.post(`/api/cases/${made.id}/reassign`, { data: { version: made.version, queueId, reason: 'E2E ALC-03', alsoReassignOpenTasks: false } })
    const taskReassigned = await om.post(`/api/tasks/${task.id}/reassign`, { data: { version: task.version, queueId, reason: 'E2E ALC-03' } })
    const bulk = await om.post('/api/tasks/bulk/reassign', { data: { tasks: [{ id: task.id, version: task.version }], queueId, reason: 'E2E ALC-03' } })
    for (const [what, response] of [['creation', created], ['case reassignment', reassigned], ['task reassignment', taskReassigned], ['bulk task reassignment', bulk]] as const) {
      expect(response.status(), `${what} with a queue`).toBe(400)
      const problem = (await response.json()) as Problem
      expect(problem.code, what).toBe('validation.failed')
      expect(problem.errors?.['queueId'], `${what} names the queue`).toBeDefined()
    }
    expect((await body<CaseView>(await om.get(`/api/cases/${made.id}`), 'case')).assigneeUserId).toBe(userId('A-OA'))

    expect((await creationCandidates(om)).queues).toEqual([])
    expect((await body<CandidatePage>(await om.get(`/api/cases/${made.id}/assignee-candidates?limit=100`), 'reassignment candidates')).queues).toEqual([])
    expect((await body<CandidatePage>(await om.get(`/api/tasks/${task.id}/assignee-candidates?limit=100`), 'task candidates')).queues).toEqual([])
    for (const path of [`/api/cases/${made.id}/claim`, `/api/cases/${made.id}/release`, `/api/tasks/${task.id}/claim`, `/api/tasks/${task.id}/release`, '/api/tasks/bulk/claim']) {
      const response = await om.post(path, { data: { version: made.version } })
      expect([404, 405], `${path} does not exist`).toContain(response.status())
    }
    await om.dispose()
  })

  test('ALC-04 P: A-SA lets the Operational Manager also assign to the Executive Assistant with a reason; saved, audited, and A-OM is offered A-EA', async ({ browser }, testInfo) => {
    const reason = `E2E ALC-04 managers assign to the executive assistant ${unique()}`
    const admin = await apiAs(who('A-SA'))
    const original = (await assignmentRules(admin)).find((rule) => rule.assigningRole === 'OperationalManager')
    expect(original?.assignableRoles).toEqual(['OperationalAdministrator'])
    try {
      const page = await signIn(browser, who('A-SA'), '/admin/role-permissions')
      await expect(page.getByRole('heading', { level: 1, name: 'Role permissions' })).toBeVisible()
      await expect(page.getByRole('heading', { level: 2, name: 'Case assignment', exact: true })).toBeVisible()
      await scanAccessibility(page, testInfo, 'Role permissions')
      await expect(page.getByLabel('Operational Manager may assign to Operational Administrator')).toBeChecked()
      await page.getByLabel('Operational Manager may assign to Executive Assistant').check()
      await page.getByRole('button', { name: 'Save assignment rules' }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog.getByRole('button', { name: 'Save assignment rules' })).toBeDisabled()
      await dialog.getByLabel('Reason for the change (required)').fill(reason)
      await capture(page, testInfo, 'Assignment rule changed, with its reason')
      await dialog.getByRole('button', { name: 'Save assignment rules' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'The case assignment rules were saved.' })).toBeVisible()
      await expect(page.getByLabel('Operational Manager may assign to Executive Assistant')).toBeChecked()

      // Saved, and audited with the roles before and after and the reason.
      const saved = (await assignmentRules(admin)).find((rule) => rule.assigningRole === 'OperationalManager')
      expect([...(saved?.assignableRoles ?? [])].sort()).toEqual(['ExecutiveAssistant', 'OperationalAdministrator'])
      const history = (await body<{ items: HistoryItem[] }>(await admin.get('/api/admin/case-assignment-rules/history?limit=20'), 'assignment rule history')).items
      const event = history.find((item) => item.reason === reason)
      expect(event, 'the change is in the history with its reason').toBeDefined()
      expect(event?.entityId).toBe(original?.id)
      expect(event?.actorUserId).toBe(userId('A-SA'))
      expect(event?.beforeValues ?? '').toContain('OperationalAdministrator')
      expect(event?.beforeValues ?? '').not.toContain('ExecutiveAssistant')
      expect(event?.afterValues ?? '').toContain('ExecutiveAssistant')
      await page.getByRole('region', { name: 'Case assignment change history' }).getByRole('button', { name: 'Show change history' }).click()
      const shown = page.getByRole('region', { name: 'Change history of the case assignment rules' })
      await expect(shown.getByRole('row').filter({ hasText: reason })).toBeVisible()
      await capture(page, testInfo, 'The change listed in the case assignment history')
      await page.context().close()

      // A-OM is then offered A-EA.
      const om = await signIn(browser, who('A-OM'), '/cases/new')
      await newBusinessStepOne(om)
      const listbox = await openPicker(om, om.getByRole('combobox', { name: /^Assignee/ }))
      await expect(listbox.getByRole('option', { name: new RegExp(`^${escape(displayName('A-EA'))} Executive Assistant$`) })).toBeVisible()
      await capture(om, testInfo, 'A-OM is offered A-EA')
      await om.context().close()
    } finally {
      const current = (await assignmentRules(admin)).find((rule) => rule.assigningRole === 'OperationalManager')
      if (current !== undefined && (current.assignableRoles.length !== 1 || current.assignableRoles[0] !== 'OperationalAdministrator')) {
        const restored = await admin.put('/api/admin/case-assignment-rules', {
          data: { changes: [{ assigningRole: 'OperationalManager', assignableRoles: ['OperationalAdministrator'], version: current.version }], reason: RESTORE },
        })
        expect(restored.status(), await restored.text()).toBe(200)
      }
      expect((await assignmentRules(admin)).find((rule) => rule.assigningRole === 'OperationalManager')?.assignableRoles, 'the rule is restored').toEqual(['OperationalAdministrator'])
      await admin.dispose()
    }
  })

  test('ALC-05 P: A-SA grants "Assign case to another user" to the Operational Administrator; A-OA then chooses the assignee when creating a case', async ({ browser }, testInfo) => {
    const reason = `E2E ALC-05 administrators assign cases ${unique()}`
    const admin = await apiAs(who('A-SA'))
    expect((await matrixCell(admin, 'OperationalAdministrator', 'case.assign')).granted).toBe(false)
    try {
      const page = await signIn(browser, who('A-SA'), '/admin/role-permissions')
      await expect(page.getByRole('heading', { level: 1, name: 'Role permissions' })).toBeVisible()
      const cell = page.getByLabel('case.assign for Operational Administrator')
      await expect(cell).not.toBeChecked()
      await expect(cell).toBeEnabled()
      await cell.check()
      await expect(page.getByText('Operational Administrator: case.assign switched on.')).toBeVisible()
      await page.getByRole('button', { name: 'Save 1 change' }).click()
      const dialog = page.getByRole('dialog')
      await dialog.getByLabel('Reason for the change (required)').fill(reason)
      await capture(page, testInfo, 'case.assign granted to the Operational Administrator, with its reason')
      await dialog.getByRole('button', { name: 'Save changes' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'The role permissions were saved.' })).toBeVisible()
      expect((await matrixCell(admin, 'OperationalAdministrator', 'case.assign')).granted).toBe(true)
      await page.context().close()

      // A-OA now chooses the assignee instead of being assigned the case.
      const oa = await signIn(browser, who('A-OA'), '/cases/new')
      await newBusinessStepOne(oa)
      await expect(oa.getByRole('combobox', { name: /^Assignee/ })).toBeVisible()
      await expect(oa.getByRole('textbox', { name: 'Assignee', exact: true })).toHaveCount(0)
      await expect(oa.getByText('You are assigned the cases you create. A manager assigns cases to others.')).toHaveCount(0)
      await openPicker(oa, oa.getByRole('combobox', { name: /^Assignee/ }))
      await capture(oa, testInfo, 'A-OA chooses the assignee')
      await oa.context().close()
      const oaApi = await apiAs(who('A-OA'))
      expect((await creationCandidates(oaApi)).assignsCaller).toBe(false)
      await oaApi.dispose()
    } finally {
      const current = await matrixCell(admin, 'OperationalAdministrator', 'case.assign')
      if (current.granted) {
        const restored = await admin.put('/api/admin/role-permissions', {
          data: { changes: [{ systemRole: 'OperationalAdministrator', permissionCode: 'case.assign', granted: false, version: current.version }], reason: RESTORE },
        })
        expect(restored.status(), await restored.text()).toBe(200)
      }
      expect((await matrixCell(admin, 'OperationalAdministrator', 'case.assign')).granted, 'the cell is restored').toBe(false)
      await admin.dispose()
    }
  })

  test('ALC-06 N: A-SA finds the notification preferences permission locked for other roles; the API refuses the grant and records nothing', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-SA'), '/admin/role-permissions')
    await expect(page.getByRole('heading', { level: 1, name: 'Role permissions' })).toBeVisible()
    await page.getByLabel('Search permissions').fill('config.notifications')
    for (const role of ['Operational Manager', 'Operational Administrator', 'Executive Assistant', 'General Manager', 'Executive Viewer', 'General User']) {
      const cell = page.getByLabel(`config.notifications.manage for ${role}`, { exact: true })
      await expect(cell).toBeDisabled()
      await expect(cell).not.toBeChecked()
      await expect(cell).toHaveAccessibleDescription(/Locked\s*: Held by the System Administrator only; it cannot be granted to another role\./)
    }
    const own = page.getByLabel('config.notifications.manage for System Administrator', { exact: true })
    await expect(own).toBeDisabled()
    await expect(own).toBeChecked()
    await expect(own).toHaveAccessibleDescription(/Locked\s*: The System Administrator always keeps this permission\./)
    await capture(page, testInfo, 'config.notifications.manage locked, with the reason')
    await page.context().close()

    const admin = await apiAs(who('A-SA'))
    const cell = await matrixCell(admin, 'OperationalManager', 'config.notifications.manage')
    const cellEvents = await auditCount(admin, `entityId=${cell.id}`)
    const actorEvents = await auditCount(admin, `actorUserId=${userId('A-SA')}`)
    const refused = await admin.put('/api/admin/role-permissions', {
      data: { changes: [{ systemRole: 'OperationalManager', permissionCode: 'config.notifications.manage', granted: true, version: cell.version }], reason: `E2E ALC-06 ${unique()}` },
    })
    expect(refused.status()).toBe(400)
    const problem = (await refused.json()) as Problem
    expect(problem.code).toBe('validation.failed')
    const named = JSON.stringify(problem.errors ?? {})
    expect(named, 'the refusal names the cell').toContain('config.notifications.manage')
    expect(named, 'the refusal names the role').toMatch(/OperationalManager|Operational Manager/)
    const after = await matrixCell(admin, 'OperationalManager', 'config.notifications.manage')
    expect(after.granted).toBe(false)
    expect(after.version).toBe(cell.version)
    expect(await auditCount(admin, `entityId=${cell.id}`), 'no audit event for the cell').toBe(cellEvents)
    expect(await auditCount(admin, `actorUserId=${userId('A-SA')}`), 'no audit event by A-SA').toBe(actorEvents)
    await admin.dispose()
  })
})

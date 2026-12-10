import { expect, test, type APIRequestContext, type APIResponse, type Page } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, baseline, record, runScans, signIn, unique, who } from './support/system'

/**
 * Plan section 6.6: New Business cases, from creation to completion, with tasks and SLAs (FR04, FR05, FR07). Each case
 * arranges its own New Business case through the API (as A-OM, assigned to A-OA), so the cases do not depend on one another.
 */

const PROVIDER = 'Sanlam'
const PRODUCT = 'Sanlam Sky'
const BROKER = 'Broker North 1, E2E'
const OA_NAME = 'E2E A Operational Administrator'
const OA2_NAME = 'E2E A Operational Administrator South'
const OA3_NAME = 'E2E A Operational Administrator North'

interface Lookup {
  id: string
  name: string
}

interface CaseView {
  id: string
  caseNumber: string
  caseType: string
  status: string
  title: string
  policyId: string | null
  policyIdText: string | null
  assigneeUserId: string | null
  closedAsNtu: boolean
  version: number
}

interface TaskView {
  id: string
  title: string
  status: string
  isMandatory: boolean
  slaBusinessDays: number | null
  dueDate: string | null
  version: number
}

interface TaskSet {
  offered: { taskTemplateId: string; title: string; slaBusinessDays: number | null }[]
}

interface NotificationItem {
  type: string
  linkEntityId: string | null
}

interface Problem {
  code: string
}

function userId(key: string): string {
  const found = baseline().personas[key]
  if (found === undefined) {
    throw new Error(`No persona ${key} in the baseline.`)
  }
  return found.userId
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

/** A New Business case created by A-OM through the API and assigned to the persona given (A-OA by default). */
async function arrangeCase(title: string, assignee = 'A-OA'): Promise<CaseView> {
  const om = await apiAs(who('A-OM'))
  try {
    const provider = await lookup(om, 'providers', PROVIDER)
    const product = await lookup(om, 'products', PRODUCT, `&providerId=${provider}`)
    return await body<CaseView>(
      await om.post('/api/cases', {
        data: { caseType: 'NewBusiness', title, brokerId: record('broker.north.1'), productProviderId: provider, productId: product, assigneeUserId: userId(assignee) },
      }),
      'arrange a New Business case',
    )
  } finally {
    await om.dispose()
  }
}

async function tasksOf(api: APIRequestContext, caseId: string): Promise<TaskView[]> {
  return body<TaskView[]>(await api.get(`/api/cases/${caseId}/tasks`), 'case tasks')
}

async function caseOf(api: APIRequestContext, caseId: string): Promise<CaseView> {
  return body<CaseView>(await api.get(`/api/cases/${caseId}`), 'case')
}

async function notificationsOf(key: string): Promise<NotificationItem[]> {
  const api = await apiAs(who(key))
  try {
    return (await body<{ items: NotificationItem[] }>(await api.get('/api/notifications?limit=100'), 'notifications')).items
  } finally {
    await api.dispose()
  }
}

/** The policy shell of a New Business case, captured by A-SA with everything its acceptance needs (the capture is arranged). */
async function capturePolicy(policyId: string, policyNumber: string): Promise<void> {
  const sa = await apiAs(who('A-SA'))
  try {
    const read = await body<Record<string, unknown>>(await sa.get(`/api/policies/${policyId}`), 'policy')
    const readOnly = ['id', 'policyId', 'policyIdDisplay', 'creationOrigin', 'groupSchemeName', 'termNeedsCorrection', 'policyTermLegacy', 'createdAt', 'lastUpdatedAt', 'captureFields']
    const current = Object.fromEntries(Object.entries(read).filter(([name]) => !readOnly.includes(name)))
    await body(
      await sa.put(`/api/policies/${policyId}`, {
        data: {
          ...current,
          brokerConsultantStaffId: record('staff.A-GU'),
          marketingAssistantStaffId: record('staff.A-OA'),
          dateSubmitted: '2026-11-20',
          dateAccepted: '2026-11-27',
          dateOfCommencement: '2026-12-01',
          lifeAssuredDateOfBirth: '1980-01-01',
          isTrustOrCompanyOwned: false,
          policyOwnerInitials: 'E',
          policyOwnerSurname: 'E2E Client',
          lifeAssuredInitials: 'E',
          lifeAssuredSurname: 'E2E Client',
          policyNumber,
          policyTermYears: 10,
          monthlyPremium: 250,
          escalationPct: 0.05,
          commissionPctTakenByBroker: 1,
          status: 'Outstanding',
          entryType: 'Normal',
          isSubmitted: true,
        },
      }),
      'capture the policy',
    )
  } finally {
    await sa.dispose()
  }
}

/** Today in the tenant's time zone, plus the business days of the tenant calendar (working days, public holidays). */
async function expectedDueDate(days: number): Promise<string> {
  const sa = await apiAs(who('A-SA'))
  try {
    const calendars = await body<{ items: { id: string; isDefault: boolean; workingDays: string[] }[] }>(await sa.get('/api/admin/calendars'), 'calendars')
    const calendar = calendars.items.find((item) => item.isDefault)
    if (calendar === undefined) {
      throw new Error('The tenant has no default calendar.')
    }
    const holidays = await body<{ items: { date: string }[] }>(await sa.get(`/api/admin/calendars/${calendar.id}/holidays`), 'holidays')
    const closed = new Set(holidays.items.map((item) => item.date.slice(0, 10)))
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg' }).format(new Date())
    const date = new Date(`${today}T12:00:00Z`)
    let remaining = days
    while (remaining > 0) {
      date.setUTCDate(date.getUTCDate() + 1)
      const iso = date.toISOString().slice(0, 10)
      if (calendar.workingDays.includes(names[date.getUTCDay()] ?? '') && !closed.has(iso)) {
        remaining -= 1
      }
    }
    return date.toISOString().slice(0, 10)
  } finally {
    await sa.dispose()
  }
}

/** A calendar date as the screens show it (dd MMM yyyy, en-ZA), formatted by the browser itself. */
async function shown(page: Page, iso: string): Promise<string> {
  return page.evaluate((value) => new Intl.DateTimeFormat('en-ZA', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`)), iso)
}

/** Step 1 of the wizard for a New Business case: the type, the provider, the product and the broker. */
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

function taskRow(page: Page, title: string) {
  return page.getByRole('table', { name: 'Tasks of the case' }).getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}`) }) })
}

/** A minimal valid PDF document, built as bytes. */
function pdfBytes(): Buffer {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>']
  let text = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(text))
    text += `${String(index + 1)} 0 obj\n${object}\nendobj\n`
  })
  const xref = Buffer.byteLength(text)
  text += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`
  for (const offset of offsets) {
    text += `${String(offset).padStart(10, '0')} 00000 n \n`
  }
  text += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`
  return Buffer.from(text, 'latin1')
}

test.describe('6.6 New Business case: creation, tasks and SLAs', () => {
  test('NB-01 P: A-OM creates a New Business case in two steps and assigns it to A-OA', async ({ browser }, testInfo) => {
    const title = `E2E NB-01 ${unique()}`
    const page = await signIn(browser, who('A-OM'), '/cases/new')
    await expect(page.getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveText([/Case type and policy/, /Confirm/])
    await scanAccessibility(page, testInfo, 'New case, step 1')
    await newBusinessStepOne(page)
    await scanAccessibility(page, testInfo, 'New case, Confirm')
    await page.getByLabel('Case title').fill(title)
    await page.getByRole('combobox', { name: /^Assignee/ }).click()
    await page.getByRole('option', { name: new RegExp(`^${OA_NAME}(?! South| North)`) }).click()
    await capture(page, testInfo, 'Confirm step with A-OA chosen as assignee')
    await page.getByRole('button', { name: 'Create case' }).click()

    await expect(page).toHaveURL(/\/cases\/[0-9a-f-]{36}$/)
    const caseId = new URL(page.url()).pathname.split('/').pop() ?? ''
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(`^CAS\\d{6}: ${title}$`) })).toBeVisible()
    await expect(page.getByText(`Assigned to ${OA_NAME}`, { exact: true })).toBeVisible()
    await expect(page.getByRole('term').filter({ hasText: 'Policy ID' }).locator('xpath=following-sibling::dd')).toHaveText(/^\d{6}$/)

    const om = await apiAs(who('A-OM'))
    const created = await caseOf(om, caseId)
    const tasks = await tasksOf(om, caseId)
    await om.dispose()
    expect(created.caseNumber).toMatch(/^CAS\d{6}$/)
    expect(created.caseType).toBe('NewBusiness')
    expect(created.policyId).not.toBeNull()
    expect(created.assigneeUserId).toBe(userId('A-OA'))
    const mandatory = tasks.filter((task) => task.isMandatory)
    expect(mandatory.length).toBeGreaterThan(0)
    expect(tasks.filter((task) => !task.isMandatory)).toEqual([])
    for (const task of mandatory) {
      await expect(taskRow(page, task.title)).toContainText('Mandatory')
      await expect(taskRow(page, task.title)).toContainText('Not Yet Started')
    }
    await scanAccessibility(page, testInfo, 'Case detail, Tasks tab')
    await capture(page, testInfo, 'Case created with its number, policy and mandatory tasks')

    const notified = await notificationsOf('A-OA')
    expect(notified.filter((item) => item.type === 'CaseAssigned' && item.linkEntityId === caseId)).toHaveLength(1)
    await page.context().close()
  })

  test('NB-02 P: A-OA creates a New Business case and is assigned it, the assignee not editable', async ({ browser }, testInfo) => {
    const title = `E2E NB-02 ${unique()}`
    const page = await signIn(browser, who('A-OA'), '/cases/new')
    await newBusinessStepOne(page)
    const assignee = page.getByLabel('Assignee', { exact: true })
    await expect(assignee).toHaveValue(`${OA_NAME} (you)`)
    await expect(assignee).toBeDisabled()
    await expect(page.getByRole('combobox', { name: /^Assignee/ })).toHaveCount(0)
    await expect(page.getByText('You are assigned the cases you create. A manager assigns cases to others.')).toBeVisible()
    await page.getByLabel('Case title').fill(title)
    await capture(page, testInfo, 'Confirm step: A-OA shown as the assignee, not editable')
    await page.getByRole('button', { name: 'Create case' }).click()

    await expect(page).toHaveURL(/\/cases\/[0-9a-f-]{36}$/)
    const caseId = new URL(page.url()).pathname.split('/').pop() ?? ''
    await expect(page.getByText(`Assigned to ${OA_NAME}`, { exact: true })).toBeVisible()
    const oa = await apiAs(who('A-OA'))
    expect((await caseOf(oa, caseId)).assigneeUserId).toBe(userId('A-OA'))
    await oa.dispose()
    await capture(page, testInfo, 'Case created and assigned to A-OA')
    await page.context().close()
  })

  test('NB-03 N: A-OA calls the API to create a case assigned to someone else and is refused (403), no case number used', async () => {
    const sa = await apiAs(who('A-SA'))
    const oa = await apiAs(who('A-OA'))
    const nextCaseNumber = async (): Promise<number> => {
      const rules = await body<{ items: { entityType: string; nextValue: number }[] }>(await sa.get('/api/admin/numbering-rules'), 'numbering rules')
      return rules.items.find((rule) => rule.entityType === 'Case')?.nextValue ?? -1
    }
    const provider = await lookup(oa, 'providers', PROVIDER)
    const product = await lookup(oa, 'products', PRODUCT, `&providerId=${provider}`)
    const before = await nextCaseNumber()
    const response = await oa.post('/api/cases', {
      data: { caseType: 'NewBusiness', title: `E2E NB-03 ${unique()}`, brokerId: record('broker.north.1'), productProviderId: provider, productId: product, assigneeUserId: userId('A-OM') },
    })
    expect(response.status()).toBe(403)
    expect(((await response.json()) as Problem).code).toBe('permission.not-granted')
    expect(await nextCaseNumber()).toBe(before)
    await sa.dispose()
    await oa.dispose()
  })

  test('NB-04 N: A-OM confirms without an assignee and no case is created', async ({ browser }, testInfo) => {
    const title = `E2E NB-04 ${unique()}`
    const page = await signIn(browser, who('A-OM'), '/cases/new')
    await newBusinessStepOne(page)
    await page.getByLabel('Case title').fill(title)
    await page.getByRole('button', { name: 'Create case' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'The case was not created. Choose an assignee: a case is never left unassigned.' })).toBeVisible()
    await expect(page.locator('.error-summary').getByText('Select an assignee to create the case.')).toBeVisible()
    await expect(page).toHaveURL(/\/cases\/new$/)
    await capture(page, testInfo, 'Refused: the reason shown, the case not created')

    const sa = await apiAs(who('A-SA'))
    const listed = await body<{ items: { title: string }[] }>(await sa.get('/api/cases?caseType=NewBusiness&limit=200'), 'cases')
    expect(listed.items.filter((item) => item.title === title)).toEqual([])
    await sa.dispose()
    await page.context().close()
  })

  test('NB-05 P: A-OA adds optional tasks from the task set; they take their SLAs and are not offered again', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-05 ${unique()}`)
    const oa = await apiAs(who('A-OA'))
    const set = await body<TaskSet>(await oa.get(`/api/cases/${made.id}/task-set`), 'task set')
    const chosen = set.offered.slice(0, 2)
    expect(chosen).toHaveLength(2)

    const page = await signIn(browser, who('A-OA'), `/cases/${made.id}`)
    await page.getByRole('button', { name: 'Add tasks from the task set' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText(`Add tasks from the task set to ${made.caseNumber}`)
    for (const template of chosen) {
      await dialog.getByLabel(template.title).check()
    }
    await scanAccessibility(page, testInfo, 'Add tasks from the task set dialog')
    await capture(page, testInfo, 'Optional tasks chosen')
    await dialog.getByRole('button', { name: 'Add tasks' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)

    for (const template of chosen) {
      const days = template.slaBusinessDays ?? 0
      await expect(taskRow(page, template.title)).toContainText(template.slaBusinessDays === null ? 'No SLA' : `${String(days)} business ${days === 1 ? 'day' : 'days'}`)
    }
    const tasks = await tasksOf(oa, made.id)
    for (const template of chosen) {
      const added = tasks.find((task) => task.title === template.title)
      expect(added?.isMandatory).toBe(false)
      expect(added?.slaBusinessDays).toBe(template.slaBusinessDays)
    }
    await capture(page, testInfo, 'Tasks added with their SLAs')

    await page.getByRole('button', { name: 'Add tasks from the task set' }).click()
    for (const template of chosen) {
      await expect(page.getByRole('dialog').getByLabel(template.title)).toHaveCount(0)
    }
    await capture(page, testInfo, 'The added tasks are not offered again')
    const after = await body<TaskSet>(await oa.get(`/api/cases/${made.id}/task-set`), 'task set')
    expect(after.offered.map((item) => item.taskTemplateId)).not.toEqual(expect.arrayContaining(chosen.map((item) => item.taskTemplateId)))
    await oa.dispose()
    await page.context().close()
  })

  test("NB-06 N: A-OA2, not the assignee, cannot add tasks to A-OA's case", async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-06 ${unique()}`)
    const oa = await apiAs(who('A-OA'))
    const set = await body<TaskSet>(await oa.get(`/api/cases/${made.id}/task-set`), 'task set')
    await oa.dispose()
    const template = set.offered[0]
    expect(template).toBeDefined()

    const page = await signIn(browser, who('A-OA2'), `/cases/${made.id}`)
    await expect(page.getByText('Case not found')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add tasks from the task set' })).toHaveCount(0)
    await capture(page, testInfo, "A-OA2 is not offered A-OA's case")
    await page.context().close()

    const oa2 = await apiAs(who('A-OA2'))
    const response = await oa2.post(`/api/cases/${made.id}/task-set/tasks`, { data: { taskTemplateIds: [template?.taskTemplateId ?? ''] } })
    expect(response.status()).toBe(404)
    expect(((await response.json()) as Problem).code).toBe('case.not-found')
    await oa2.dispose()
    const check = await apiAs(who('A-OA'))
    expect((await tasksOf(check, made.id)).filter((task) => task.title === template?.title)).toEqual([])
    await check.dispose()
  })

  test('NB-07 P: A-OA uploads the application form PDF to the case; it is listed and opens', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-07 ${unique()}`)
    const fileName = `E2E application form ${unique()}.pdf`
    const page = await signIn(browser, who('A-OA'), `/cases/${made.id}?tab=documents`)
    await expect(page.getByText('There are no documents on this case yet.')).toBeVisible()
    await scanAccessibility(page, testInfo, 'Case detail, Documents tab')
    await page.getByRole('button', { name: 'Upload document' }).click()
    const dialog = page.getByRole('dialog', { name: 'Upload document' })
    await dialog.getByLabel(/^File/).setInputFiles({ name: fileName, mimeType: 'application/pdf', buffer: pdfBytes() })
    await dialog.getByRole('combobox', { name: /^Document type/ }).click()
    await page.getByRole('option', { name: 'Application Form', exact: true }).click()
    await scanAccessibility(page, testInfo, 'Upload document dialog')
    await capture(page, testInfo, 'Application form chosen')
    await dialog.getByRole('button', { name: 'Upload' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('row', { name: new RegExp(fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })).toBeVisible()

    await runScans()
    const oa = await apiAs(who('A-OA'))
    await expect
      .poll(async () => (await body<{ items: { fileName: string; scanStatus: string }[] }>(await oa.get(`/api/cases/${made.id}/documents`), 'documents')).items.find((item) => item.fileName === fileName)?.scanStatus)
      .toBe('Clean')
    await oa.dispose()
    // D5: the row updates by itself when the scan reports, without opening the tab again.
    await expect(page.getByText(`${fileName} is scanned and can be opened.`)).toBeVisible({ timeout: 30_000 })
    const open = page.getByRole('button', { name: `Open ${fileName}` })
    await expect(open).toBeVisible()
    await capture(page, testInfo, 'Document listed and clean')
    const popupPromise = page.waitForEvent('popup')
    await open.click()
    const popup = await popupPromise
    await expect.poll(() => popup.url()).toMatch(/^blob:/)
    await capture(popup, testInfo, 'Document opened in a new tab')
    await page.context().close()
  })

  test('NB-08 N: A-OA uploads a file of a type not accepted, and one too large; both are refused with the reason', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-08 ${unique()}`)
    const page = await signIn(browser, who('A-OA'), `/cases/${made.id}?tab=documents`)
    await page.getByRole('button', { name: 'Upload document' }).click()
    const dialog = page.getByRole('dialog', { name: 'Upload document' })
    const file = dialog.getByLabel(/^File/)
    await file.setInputFiles({ name: 'E2E program.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ e2e') })
    await expect(dialog.getByText('This file type is not accepted. Use PDF, PNG, JPG, DOC, DOCX, XLS, XLSX, MSG or TXT.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Upload' })).toBeDisabled()
    await capture(page, testInfo, 'File type refused')
    const large = Buffer.alloc(25 * 1024 * 1024 + 1)
    await file.setInputFiles({ name: 'E2E large.pdf', mimeType: 'application/pdf', buffer: large })
    await expect(dialog.getByText('The file is larger than 25 MB.')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Upload' })).toBeDisabled()
    await capture(page, testInfo, 'File over 25 MB refused')
    await page.context().close()

    const oa = await apiAs(who('A-OA'))
    const documentType = await lookup(oa, 'document-types', 'Application Form')
    const wrongType = await oa.post(`/api/cases/${made.id}/documents`, {
      multipart: { file: { name: 'E2E program.exe', mimeType: 'application/octet-stream', buffer: Buffer.from('MZ e2e') }, documentTypeId: documentType },
    })
    expect(wrongType.status()).toBe(400)
    expect(((await wrongType.json()) as Problem).code).toBe('document.type-not-accepted')
    const tooLarge = await oa.post(`/api/cases/${made.id}/documents`, {
      multipart: { file: { name: 'E2E large.pdf', mimeType: 'application/pdf', buffer: large }, documentTypeId: documentType },
    })
    expect(tooLarge.status()).toBe(413)
    expect(((await tooLarge.json()) as Problem).code).toBe('document.too-large')
    const listed = await body<{ items: unknown[] }>(await oa.get(`/api/cases/${made.id}/documents`), 'documents')
    expect(listed.items).toEqual([])
    await oa.dispose()
  })

  test('NB-09 P: A-OA starts a task; it is In Progress with its due date in business days', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-09 ${unique()}`)
    const oa = await apiAs(who('A-OA'))
    const task = (await tasksOf(oa, made.id)).find((item) => item.slaBusinessDays !== null && item.status === 'NotYetStarted')
    if (task === undefined) {
      throw new Error('The task set has no task with an SLA.')
    }
    const page = await signIn(browser, who('A-OA'), `/cases/${made.id}`)
    await expect(taskRow(page, task.title)).toContainText('Starts when activated')
    await page.getByRole('button', { name: `Start task ${task.title}` }).click()
    const due = await expectedDueDate(task.slaBusinessDays ?? 0)
    await expect(taskRow(page, task.title)).toContainText('In Progress')
    await expect(taskRow(page, task.title)).toContainText(await shown(page, due))
    const started = (await tasksOf(oa, made.id)).find((item) => item.id === task.id)
    expect(started?.status).toBe('InProgress')
    expect(started?.dueDate).toBe(due)
    await oa.dispose()
    await capture(page, testInfo, 'Task In Progress with its due date')
    await page.context().close()
  })

  test('NB-10 P: A-OA completes every mandatory task, then the case; it is Completed with its history and audit', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-10 ${unique()}`)
    await capturePolicy(made.policyId ?? '', `E2ENB10${unique()}`)
    const oa = await apiAs(who('A-OA'))
    const mandatory = (await tasksOf(oa, made.id)).filter((task) => task.isMandatory)
    expect(mandatory.length).toBeGreaterThan(0)

    const page = await signIn(browser, who('A-OA'), `/cases/${made.id}`)
    for (const task of mandatory) {
      await page.getByRole('button', { name: `Start task ${task.title}` }).click()
      await page.getByRole('button', { name: `Complete task ${task.title}` }).click()
      await expect(taskRow(page, task.title)).toContainText('Completed')
    }
    await capture(page, testInfo, 'Every mandatory task Completed')
    await page.getByRole('button', { name: 'Complete case' }).click()
    const dialog = page.getByRole('dialog', { name: 'Complete case' })
    await scanAccessibility(page, testInfo, 'Complete case dialog')
    await dialog.getByRole('button', { name: 'Complete case' }).click()
    await expect(page.getByText('The case is Completed.')).toBeVisible()
    await expect(page.locator('p').filter({ hasText: `Assigned to ${OA_NAME}` })).toContainText('New Business Completed')
    await capture(page, testInfo, 'Case Completed')

    const completed = await caseOf(oa, made.id)
    expect(completed.status).toBe('Completed')
    const history = await body<{ items: { entityType: string; action: string; actorUserId: string | null; afterValues: string | null }[] }>(await oa.get(`/api/cases/${made.id}/history?limit=100`), 'history')
    expect(history.items.some((entry) => entry.entityType === 'CaseRecord' && entry.action === 'StatusChanged' && entry.actorUserId === userId('A-OA') && (entry.afterValues ?? '').includes('Completed'))).toBe(true)
    await oa.dispose()

    await page.getByRole('tab', { name: /History/ }).click()
    await expect(page.locator('.history__entry').first()).toContainText(`by ${OA_NAME}`)
    await expect(page.locator('.history__entry').filter({ hasText: 'StatusChanged case' }).first()).toBeVisible()
    await scanAccessibility(page, testInfo, 'Case detail, History tab')
    await capture(page, testInfo, 'History records the completion')
    await page.context().close()
  })

  test('NB-11 N: A-OA completes the case while a mandatory task is open and the completion guard explains why', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-11 ${unique()}`)
    const oa = await apiAs(who('A-OA'))
    const tasks = await tasksOf(oa, made.id)
    const first = tasks[0]
    if (first === undefined) {
      throw new Error('The case has no tasks.')
    }
    const page = await signIn(browser, who('A-OA'), `/cases/${made.id}`)
    // Starting a task moves the case to In Progress, where Complete case is offered.
    await page.getByRole('button', { name: `Start task ${first.title}` }).click()
    await expect(taskRow(page, first.title)).toContainText('In Progress')
    await page.getByRole('button', { name: 'Complete case' }).click()
    await page.getByRole('dialog', { name: 'Complete case' }).getByRole('button', { name: 'Complete case' }).click()
    const guard = page.getByRole('alert').filter({ hasText: 'The case has open tasks:' })
    await expect(guard).toContainText('Complete or cancel them first.')
    await expect(guard).toContainText(first.title)
    await capture(page, testInfo, 'Completion refused: the open tasks named')

    const current = await caseOf(oa, made.id)
    expect(current.status).toBe('InProgress')
    const response = await oa.post(`/api/cases/${made.id}/complete`, { data: { version: current.version } })
    expect(response.status()).toBe(409)
    expect(((await response.json()) as Problem).code).toBe('case.open-tasks')
    await oa.dispose()
    await page.context().close()
  })

  test('NB-12 P: A-OM reassigns the case to A-OA3; the new assignee is notified and the SLA is unchanged', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-12 ${unique()}`)
    const oa = await apiAs(who('A-OA'))
    const task = (await tasksOf(oa, made.id)).find((item) => item.slaBusinessDays !== null)
    if (task === undefined) {
      throw new Error('The task set has no task with an SLA.')
    }
    await body(await oa.post(`/api/tasks/${task.id}/start`, { data: { version: task.version } }), 'start a task')
    const dueBefore = (await tasksOf(oa, made.id)).find((item) => item.id === task.id)?.dueDate
    expect(dueBefore).not.toBeNull()
    await oa.dispose()

    const page = await signIn(browser, who('A-OM'), `/cases/${made.id}`)
    await page.getByRole('button', { name: 'Reassign' }).click()
    await page.getByRole('combobox', { name: 'Reassign to' }).fill('E2E A Operational')
    await scanAccessibility(page, testInfo, 'Reassign case dialog')
    const target = page.getByRole('option', { name: new RegExp(OA3_NAME) })
    await expect(target, 'A-OA3 is offered as the new assignee').toBeVisible()
    await target.click()
    await page.getByLabel('Reason for reassigning (required)').fill('E2E covering leave')
    await page.getByRole('dialog').getByRole('button', { name: 'Reassign' }).click()
    await expect(page.getByText('The case was reassigned.')).toBeVisible()
    await expect(page.getByText(`Assigned to ${OA3_NAME}`, { exact: true })).toBeVisible()
    await capture(page, testInfo, 'Case reassigned to A-OA3')
    await page.context().close()

    const om = await apiAs(who('A-OM'))
    expect((await caseOf(om, made.id)).assigneeUserId).toBe(userId('A-OA3'))
    expect((await tasksOf(om, made.id)).find((item) => item.id === task.id)?.dueDate).toBe(dueBefore)
    await om.dispose()
    const notified = await notificationsOf('A-OA3')
    expect(notified.filter((item) => item.type === 'CaseReassigned' && item.linkEntityId === made.id)).toHaveLength(1)
  })

  test('NB-13 P: A-OA closes a New Business case as NTU with a reason; the policy shows NTU', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-13 ${unique()}`)
    const page = await signIn(browser, who('A-OA'), `/cases/${made.id}`)
    await page.getByRole('button', { name: 'Close as NTU' }).click()
    const dialog = page.getByRole('dialog', { name: 'Close as Not Taken Up' })
    await dialog.getByLabel('NTU reason').selectOption('Declined')
    await scanAccessibility(page, testInfo, 'Close as NTU dialog')
    await dialog.getByRole('button', { name: 'Close as NTU' }).click()
    await expect(page.getByText('The case is closed as Not Taken Up.')).toBeVisible()
    await expect(page.getByText('NTU Declined')).toBeVisible()
    await capture(page, testInfo, 'Case closed as NTU')

    const oa = await apiAs(who('A-OA'))
    const closed = await caseOf(oa, made.id)
    expect(closed.status).toBe('Completed')
    expect(closed.closedAsNtu).toBe(true)
    const policy = await body<{ status: string | null; ntuReasonCategory: string | null }>(await oa.get(`/api/policies/${made.policyId ?? ''}`), 'policy')
    expect(policy.status).toBe('NotTakenUp')
    expect(policy.ntuReasonCategory).toBe('Declined')
    await oa.dispose()

    await page.getByRole('link', { name: made.policyIdText ?? '' }).click()
    await expect(page).toHaveURL(new RegExp(`/policies/${made.policyId ?? ''}`))
    await expect(page.getByText('Not Taken Up (NTU)').first()).toBeVisible()
    await scanAccessibility(page, testInfo, 'Policy view')
    await capture(page, testInfo, 'The policy shows NTU')
    await page.context().close()
  })

  test('NB-14 N: A-OM cannot reassign the case to A-OA2, who works outside the case\'s branch', async ({ browser }, testInfo) => {
    const made = await arrangeCase(`E2E NB-14 ${unique()}`)
    const page = await signIn(browser, who('A-OM'), `/cases/${made.id}`)
    await page.getByRole('button', { name: 'Reassign' }).click()
    await page.getByRole('combobox', { name: 'Reassign to' }).fill('E2E A Operational')
    await expect(page.getByRole('option', { name: new RegExp(OA3_NAME) }), 'the picker lists the branch\'s administrators').toBeVisible()
    await expect(page.getByRole('option', { name: new RegExp(OA2_NAME) }), 'A-OA2 is not offered').toHaveCount(0)
    await capture(page, testInfo, 'A-OA2 not offered as assignee')
    await page.context().close()

    const om = await apiAs(who('A-OM'))
    const before = await caseOf(om, made.id)
    const refused = await om.post(`/api/cases/${made.id}/reassign`, { data: { assigneeUserId: userId('A-OA2'), reason: 'E2E NB-14', version: before.version, alsoReassignOpenTasks: false } })
    expect(refused.status(), await refused.text()).toBe(400)
    expect((await caseOf(om, made.id)).assigneeUserId).toBe(before.assigneeUserId)
    await om.dispose()
  })
})

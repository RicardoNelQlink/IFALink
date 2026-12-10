import { expect, test, type APIRequestContext, type APIResponse, type Page } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, baseline, record, signIn, unique, who } from './support/system'

/**
 * Plan section 6.7: Servicing and quotes cases (FR04.3, FR04.4). The policies the cases need are created by A-SA through the
 * API (the System Administrator's direct creation), in branch E2E North, with a run-unique policy number.
 */

const PROVIDER = 'Sanlam'
const PRODUCT = 'Sanlam Sky'
const BROKER = 'Broker North 1, E2E'
const OA_NAME = 'E2E A Operational Administrator'
const SERVICING_TYPE = 'Address change'

interface Lookup {
  id: string
  name: string
}

interface CaseView {
  id: string
  caseNumber: string
  caseType: string
  status: string
  policyId: string | null
  servicingTypeName: string | null
  caseSlaBusinessDays: number | null
  assigneeUserId: string | null
  version: number
}

interface TaskView {
  id: string
  title: string
  status: string
  isMandatory: boolean
  isDocumentsCheck: boolean
  version: number
}

interface PolicyView {
  id: string
  policyNumber: string | null
  status: string | null
  monthlyPremium: number | null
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

/** A Sanlam policy in branch E2E North with the status given, created by A-SA. */
async function arrangePolicy(policyNumber: string, status: string): Promise<PolicyView> {
  const sa = await apiAs(who('A-SA'))
  try {
    const provider = await lookup(sa, 'providers', PROVIDER)
    const product = await lookup(sa, 'products', PRODUCT, `&providerId=${provider}`)
    return await body<PolicyView>(
      await sa.post('/api/policies', {
        data: {
          branchId: record('branch.north'),
          brokerageId: record('brokerage.north'),
          brokerId: record('broker.north.1'),
          brokerConsultantStaffId: null,
          marketingAssistantStaffId: null,
          productProviderId: provider,
          productId: product,
          dateSubmitted: '2026-11-20',
          dateAccepted: null,
          dateOfCommencement: null,
          lifeAssuredDateOfBirth: null,
          isTrustOrCompanyOwned: false,
          policyOwnerInitials: 'E',
          policyOwnerSurname: 'E2E Servicing Client',
          lifeAssuredInitials: null,
          lifeAssuredSurname: null,
          policyNumber,
          policyTermYears: null,
          monthlyPremium: 320.5,
          annualPremium: null,
          singleInvestmentAmount: null,
          isSubmitted: true,
          groupSchemeId: null,
          commissionSubtypeSanlamAd: null,
          commissionSubtypeSanlamAh: null,
          commissionSubtypeCadizAh: null,
          sumAssured: null,
          escalationPct: 0.05,
          commissionPctTakenByBroker: null,
          status,
          ntuReasonCategory: null,
          ntuReasonText: null,
          applicationRoute: null,
          entryType: null,
          comments: null,
          outstandingRequirements: null,
          other: null,
          legacyReference: null,
          reason: 'E2E arrange a policy for a servicing case',
        },
      }),
      'arrange a policy',
    )
  } finally {
    await sa.dispose()
  }
}

/** A Servicing case of type Address change on the policy, created by A-OM through the API and assigned to A-OA. */
async function arrangeServicingCase(policyId: string, title: string): Promise<CaseView> {
  const om = await apiAs(who('A-OM'))
  try {
    const servicingType = await lookup(om, 'servicing-types', SERVICING_TYPE)
    return await body<CaseView>(
      await om.post('/api/cases', { data: { caseType: 'Servicing', title, servicingTypeId: servicingType, policyId, assigneeUserId: userId('A-OA') } }),
      'arrange a servicing case',
    )
  } finally {
    await om.dispose()
  }
}

async function tasksOf(api: APIRequestContext, caseId: string): Promise<TaskView[]> {
  return body<TaskView[]>(await api.get(`/api/cases/${caseId}/tasks`), 'case tasks')
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
}

function taskRow(page: Page, title: string) {
  return page.getByRole('table', { name: 'Tasks of the case' }).getByRole('row').filter({ has: page.getByRole('rowheader', { name: new RegExp(`^${escape(title)}`) }) })
}

function infoValue(page: Page, term: string) {
  return page.getByRole('term').filter({ hasText: new RegExp(`^${escape(term)}$`) }).locator('xpath=following-sibling::dd')
}

async function chooseAssignee(page: Page): Promise<void> {
  await page.getByRole('combobox', { name: /^Assignee/ }).click()
  await page.getByRole('option', { name: new RegExp(`^${OA_NAME}(?! South| North)`) }).click()
}

test.describe('6.7 Servicing and quotes cases', () => {
  test('SRV-01 P: A-OM creates a Servicing case of type Address change on a policy; its task flow and a 2 business day SLA are created', async ({ browser }, testInfo) => {
    const policyNumber = `E2ESRV01${unique()}`
    await arrangePolicy(policyNumber, 'Accepted')
    const title = `E2E SRV-01 ${unique()}`
    const page = await signIn(browser, who('A-OM'), '/cases/new')
    await expect(page.getByRole('heading', { level: 1, name: 'New case' })).toBeVisible()
    await page.getByLabel('Servicing').check()
    await expect(page.getByRole('heading', { level: 3, name: 'Policy and servicing type' })).toBeVisible()
    await page.getByLabel('Policy number').fill(policyNumber)
    await page.getByRole('button', { name: 'Search policies' }).click()
    await page.getByLabel(new RegExp(policyNumber)).check()
    await page.getByRole('combobox', { name: /^Servicing type/ }).click()
    await page.getByRole('option', { name: SERVICING_TYPE }).click()
    await scanAccessibility(page, testInfo, 'New case, Servicing step 1')
    await capture(page, testInfo, 'Servicing case on the policy, Address change')
    await page.getByRole('button', { name: 'Next: confirm' }).click()
    await page.getByLabel('Case title').fill(title)
    await chooseAssignee(page)
    await page.getByRole('button', { name: 'Create case' }).click()

    await expect(page).toHaveURL(/\/cases\/[0-9a-f-]{36}$/)
    const caseId = new URL(page.url()).pathname.split('/').pop() ?? ''
    await expect(infoValue(page, 'Servicing type')).toHaveText(SERVICING_TYPE)
    await expect(infoValue(page, 'Case SLA')).toHaveText('2 business days')
    await expect(infoValue(page, 'Case due date')).toHaveText('Starts when the case goes In Progress')

    const om = await apiAs(who('A-OM'))
    const created = await body<CaseView>(await om.get(`/api/cases/${caseId}`), 'case')
    expect(created.caseType).toBe('Servicing')
    expect(created.servicingTypeName).toBe(SERVICING_TYPE)
    expect(created.caseSlaBusinessDays).toBe(2)
    const tasks = await tasksOf(om, caseId)
    await om.dispose()
    expect(tasks.length).toBeGreaterThan(0)
    for (const task of tasks) {
      await expect(taskRow(page, task.title)).toContainText('Not Yet Started')
    }
    await scanAccessibility(page, testInfo, 'Servicing case detail')
    await capture(page, testInfo, 'Servicing task flow created; case SLA 2 business days')
    await page.context().close()
  })

  test("SRV-02 P: A-OA works the servicing case to completion with the policy's outcome; only the chosen status changes", async ({ browser }, testInfo) => {
    const policy = await arrangePolicy(`E2ESRV02${unique()}`, 'Outstanding')
    const made = await arrangeServicingCase(policy.id, `E2E SRV-02 ${unique()}`)
    const oa = await apiAs(who('A-OA'))
    const tasks = await tasksOf(oa, made.id)

    const page = await signIn(browser, who('A-OA'), `/cases/${made.id}`)
    for (const task of tasks) {
      await page.getByRole('button', { name: `Start task ${task.title}` }).click()
      await page.getByRole('button', { name: `Complete task ${task.title}` }).click()
      if (task.isDocumentsCheck) {
        const check = page.getByRole('dialog', { name: 'Complete task' })
        await check.getByRole('radio', { name: /^Yes/ }).check()
        await check.getByRole('button', { name: 'Complete task' }).click()
      }
      await expect(taskRow(page, task.title)).toContainText('Completed')
    }
    await capture(page, testInfo, 'Every servicing task Completed')

    await page.getByRole('button', { name: 'Complete case' }).click()
    const dialog = page.getByRole('dialog', { name: 'Complete case' })
    await expect(dialog.getByRole('definition').filter({ hasText: 'Outstanding (O)' })).toBeVisible()
    await dialog.getByLabel('Policy status (optional)').selectOption({ label: 'Accepted' })
    await expect(dialog.getByText('The policy\'s status changes from Outstanding (O) to Accepted. The change is audited.')).toBeVisible()
    await scanAccessibility(page, testInfo, 'Complete servicing case dialog')
    await capture(page, testInfo, 'Outcome chosen: Accepted')
    await dialog.getByRole('button', { name: 'Complete case' }).click()
    await expect(page.getByText('The case is Completed.')).toBeVisible()
    await capture(page, testInfo, 'Servicing case Completed')

    const completed = await body<CaseView>(await oa.get(`/api/cases/${made.id}`), 'case')
    expect(completed.status).toBe('Completed')
    const after = await body<PolicyView>(await oa.get(`/api/policies/${policy.id}`), 'policy')
    expect(after.status).toBe('Accepted')
    expect(after.policyNumber).toBe(policy.policyNumber)
    expect(after.monthlyPremium).toBe(policy.monthlyPremium)
    await oa.dispose()
    await page.context().close()
  })

  test('SRV-03 N: A-OA completing a servicing case is not offered Cancelled for a policy that is not Accepted', async ({ browser }, testInfo) => {
    const policy = await arrangePolicy(`E2ESRV03${unique()}`, 'Outstanding')
    const made = await arrangeServicingCase(policy.id, `E2E SRV-03 ${unique()}`)
    const oa = await apiAs(who('A-OA'))
    const first = (await tasksOf(oa, made.id))[0]
    if (first === undefined) {
      throw new Error('The servicing case has no tasks.')
    }
    // Starting a task moves the case to In Progress, where Complete case is offered.
    await body(await oa.post(`/api/tasks/${first.id}/start`, { data: { version: first.version } }), 'start a task')
    await oa.dispose()

    const page = await signIn(browser, who('A-OA'), `/cases/${made.id}`)
    await page.getByRole('button', { name: 'Complete case' }).click()
    const dialog = page.getByRole('dialog', { name: 'Complete case' })
    await expect(dialog.getByRole('definition').filter({ hasText: 'Outstanding (O)' })).toBeVisible()
    const status = dialog.getByLabel('Policy status (optional)')
    await expect(status.locator('option', { hasText: 'Accepted' })).toHaveCount(1)
    await expect(status.locator('option', { hasText: 'Cancelled' })).toHaveCount(0)
    await capture(page, testInfo, 'Cancelled is not offered for an Outstanding policy')
    await page.context().close()
  })

  test('QUO-01 P: A-OM creates a Quotes case without a policy; it is created with a 2 business day SLA', async ({ browser }, testInfo) => {
    const title = `E2E QUO-01 ${unique()}`
    const page = await signIn(browser, who('A-OM'), '/cases/new')
    await expect(page.getByRole('heading', { level: 1, name: 'New case' })).toBeVisible()
    await page.getByLabel('Quotes').check()
    await page.getByRole('combobox', { name: /^Provider/ }).click()
    await page.getByRole('option', { name: PROVIDER, exact: true }).click()
    await page.getByLabel('Continue without a policy').check()
    await page.getByRole('combobox', { name: /^Requesting broker/ }).click()
    await page.getByRole('option', { name: BROKER }).click()
    await scanAccessibility(page, testInfo, 'New case, Quotes step 1')
    await capture(page, testInfo, 'Quote without a policy, for the requesting broker')
    await page.getByRole('button', { name: 'Next: confirm' }).click()
    await page.getByLabel('Case title').fill(title)
    await chooseAssignee(page)
    await page.getByRole('button', { name: 'Create case' }).click()

    await expect(page).toHaveURL(/\/cases\/[0-9a-f-]{36}$/)
    const caseId = new URL(page.url()).pathname.split('/').pop() ?? ''
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(`^CAS\\d{6}: ${title}$`) })).toBeVisible()
    await expect(infoValue(page, 'Policy ID')).toHaveText('–')
    await expect(infoValue(page, 'Case SLA')).toHaveText('2 business days')
    await scanAccessibility(page, testInfo, 'Quotes case detail')
    await capture(page, testInfo, 'Quotes case created without a policy; SLA 2 business days')

    const om = await apiAs(who('A-OM'))
    const created = await body<CaseView>(await om.get(`/api/cases/${caseId}`), 'case')
    expect(created.caseType).toBe('Quotes')
    expect(created.policyId).toBeNull()
    expect(created.caseSlaBusinessDays).toBe(2)
    await om.dispose()
    await page.context().close()
  })
})

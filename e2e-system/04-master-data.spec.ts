import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, record, signIn, unique, who } from './support/system'

/** Plan section 6.4: master data (FR10). */

interface MasterRecord {
  id: string
  code: string
  version: number
  branchId?: string | null
  originalBranchId?: string | null
}

const REASON = 'E2E master data case'

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${what}: ${String(response.status())} ${text}`).toBe(true)
  return JSON.parse(text) as T
}

async function read(path: string): Promise<MasterRecord> {
  const admin = await apiAs(who('A-SA'))
  try {
    return await json<MasterRecord>(await admin.get(path), `read ${path}`)
  } finally {
    await admin.dispose()
  }
}

/** The record identifier at the end of the record page's address. */
function idFrom(page: Page): string {
  const match = /\/([0-9a-f-]{36})$/.exec(new URL(page.url()).pathname)
  expect(match, 'the record page names the record').not.toBeNull()
  return match?.[1] ?? ''
}

async function chooseLookup(page: Page, label: string, name: string): Promise<void> {
  const box = page.getByRole('combobox', { name: label, exact: true })
  await box.click()
  await box.fill(name)
  await page.getByRole('option', { name, exact: true }).click()
  await expect(page.getByRole('button', { name: `Remove ${name}` })).toBeVisible()
}

/** Opens a kind's list from the record page, searches for the name and checks the row with its code. */
async function seeInList(page: Page, listLink: string, heading: string, searchLabel: string, name: string, code: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Master data' }).getByRole('link', { name: listLink, exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
  await page.getByLabel(searchLabel).fill(code)
  const row = page.getByRole('row', { name: new RegExp(name) })
  await expect(row).toBeVisible()
  await expect(row).toContainText(code)
}

test.describe('6.4 Master data', () => {
  test('MD-01 P: A-SA creates a branch, a brokerage and a broker, each with its code and visible in the lists', async ({ browser }, testInfo) => {
    const suffix = unique()
    const branchName = `E2E Branch ${suffix}`
    const brokerageName = `E2E Brokerage ${suffix}`
    const brokerSurname = `Broker ${suffix}`
    const page = await signIn(browser, who('A-SA'))

    // The branch.
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Administration' }).click()
    await page.getByRole('main').getByRole('link', { name: 'Branches', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Branches' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Branch list')
    await page.getByRole('link', { name: 'Add branch' }).first().click()
    await expect(page.getByText('The code is generated when the branch is saved.')).toBeVisible()
    await scanAccessibility(page, testInfo, 'Add branch')
    await page.getByRole('textbox', { name: /^Name( \(required\))?$/ }).fill(branchName)
    await chooseLookup(page, 'Region', 'E2E Region')
    await page.getByLabel('Reason for the change (required)').fill(REASON)
    await page.getByRole('button', { name: 'Add branch' }).click()
    await expect(page.getByRole('heading', { level: 1, name: branchName })).toBeVisible()
    const branch = await read(`/api/admin/branches/${idFrom(page)}`)
    expect(branch.code).not.toBe('')
    await expect(page.getByText(branch.code, { exact: true }).first()).toBeVisible()
    await capture(page, testInfo, 'branch created with its code')
    await scanAccessibility(page, testInfo, 'Branch record')
    await seeInList(page, 'Branches', 'Branches', 'Search by name or code', branchName, branch.code)
    await capture(page, testInfo, 'branch in the list')

    // The brokerage, in the new branch.
    await page.getByRole('navigation', { name: 'Master data' }).getByRole('link', { name: 'Brokerages', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Brokerages' })).toBeVisible()
    await page.getByRole('link', { name: 'Add brokerage' }).first().click()
    await page.getByRole('textbox', { name: /^Name( \(required\))?$/ }).fill(brokerageName)
    await chooseLookup(page, 'Branch', branchName)
    await page.getByLabel('Reason for the change (required)').fill(REASON)
    await page.getByRole('button', { name: 'Add brokerage' }).click()
    await expect(page.getByRole('heading', { level: 1, name: brokerageName })).toBeVisible()
    const brokerage = await read(`/api/admin/brokerages/${idFrom(page)}`)
    expect(brokerage.code).not.toBe('')
    expect(brokerage.branchId).toBe(branch.id)
    await expect(page.getByText(brokerage.code, { exact: true }).first()).toBeVisible()
    await capture(page, testInfo, 'brokerage created with its code')
    await seeInList(page, 'Brokerages', 'Brokerages', 'Search by name or code', brokerageName, brokerage.code)
    await capture(page, testInfo, 'brokerage in the list')

    // The broker, in the new brokerage and branch.
    await page.getByRole('navigation', { name: 'Master data' }).getByRole('link', { name: 'Brokers', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Brokers' })).toBeVisible()
    await page.getByRole('link', { name: 'Add broker' }).first().click()
    await page.getByLabel('First names').fill('E2E')
    await page.getByLabel('Surname').fill(brokerSurname)
    await chooseLookup(page, 'Brokerage', brokerageName)
    await chooseLookup(page, 'Branch', branchName)
    const reason = page.getByLabel('Reason for the change (required)')
    if ((await reason.count()) > 0) {
      await reason.fill(REASON)
    }
    await page.getByRole('button', { name: 'Add broker' }).click()
    await expect(page.getByRole('heading', { level: 1, name: `E2E ${brokerSurname}` })).toBeVisible()
    const broker = await read(`/api/admin/brokers/${idFrom(page)}`)
    expect(broker.code).not.toBe('')
    expect(broker.branchId).toBe(branch.id)
    await expect(page.getByText(broker.code, { exact: true }).first()).toBeVisible()
    await capture(page, testInfo, 'broker created with its code')
    await scanAccessibility(page, testInfo, 'Broker record')
    await seeInList(page, 'Brokers', 'Brokers', 'Search by surname or code', `E2E ${brokerSurname}`, broker.code)
    await capture(page, testInfo, 'broker in the list')
    await scanAccessibility(page, testInfo, 'Broker list')
    await page.context().close()
  })

  test('MD-02 N: A-SA saves a broker without required fields and each problem is listed and linked', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-SA'), '/admin/brokers/new')
    await expect(page.getByRole('heading', { level: 1, name: 'Add broker' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Add broker')
    const reason = page.getByLabel('Reason for the change (required)')
    if ((await reason.count()) > 0) {
      await reason.fill(REASON)
    }
    await page.getByRole('button', { name: 'Add broker' }).click()

    const summary = page.locator('.error-summary')
    await expect(summary).toBeVisible()
    const required: [RegExp, string][] = [
      [/first names/i, 'First names'],
      [/surname/i, 'Surname'],
      [/brokerage/i, 'Brokerage'],
      [/branch/i, 'Branch'],
    ]
    await expect(summary.getByRole('link')).toHaveCount(required.length)
    await capture(page, testInfo, 'each missing field listed')
    await scanAccessibility(page, testInfo, 'Add broker with the error summary')
    for (const [message, label] of required) {
      await summary.getByRole('link', { name: message }).click()
      const field = label === 'Brokerage' || label === 'Branch' ? page.getByRole('combobox', { name: label, exact: true }) : page.getByRole('textbox', { name: new RegExp(`^${label}`) })
      await expect(field).toBeFocused()
    }
    await expect(page.getByRole('heading', { level: 1, name: 'Add broker' })).toBeVisible()
    await expect(page).toHaveURL(/\/admin\/brokers\/new$/)
    await page.context().close()

    const admin = await apiAs(who('A-SA'))
    const response = await admin.post('/api/admin/brokers', { data: { reason: REASON } })
    expect(response.status()).toBe(400)
    const problem = (await response.json()) as { code: string; errors: Record<string, string[]> }
    expect(problem.code).toBe('validation.failed')
    for (const field of ['firstNames', 'surname', 'brokerageId', 'branchId']) {
      expect(problem.errors[field], field).toBeDefined()
    }
    await admin.dispose()
  })

  test("MD-03 P: A-SA changes a brokerage's branch and the Original Branch is set to the previous branch", async ({ browser }, testInfo) => {
    const name = `E2E Brokerage Move ${unique()}`
    const admin = await apiAs(who('A-SA'))
    const created = await json<MasterRecord>(
      await admin.post('/api/admin/brokerages', { data: { name, branchId: record('branch.north'), reason: REASON } }),
      'create brokerage',
    )
    await admin.dispose()
    expect(created.originalBranchId ?? null).toBeNull()

    const page = await signIn(browser, who('A-SA'), `/admin/brokerages/${created.id}`)
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Brokerage record')
    await page.getByRole('button', { name: 'Remove E2E North' }).click()
    await chooseLookup(page, 'Branch', 'E2E South')
    await page.getByLabel('Reason for the change (required)').fill('E2E brokerage moved to the south branch')
    await page.getByRole('button', { name: 'Save changes' }).last().click()
    await expect(page.getByRole('status').filter({ hasText: 'Changes saved.' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Remove E2E South' })).toBeVisible()
    const original = page.getByRole('group', { name: /Selected original branch/i }).or(page.getByLabel('Selected original branch'))
    await expect(original.getByText('E2E North')).toBeVisible()
    await capture(page, testInfo, 'Original Branch set to E2E North')
    await page.context().close()

    const moved = await read(`/api/admin/brokerages/${created.id}`)
    expect(moved.branchId).toBe(record('branch.south'))
    expect(moved.originalBranchId).toBe(record('branch.north'))
  })

  test('MD-04 N: A-GU is not offered master data editing and is refused by the API', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-GU'))
    const menu = page.getByRole('navigation', { name: 'Main' })
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('link', { name: 'Administration' })).toHaveCount(0)
    await capture(page, testInfo, 'no Administration for A-GU')
    await page.context().close()

    for (const path of ['/admin/branches', '/admin/branches/new', `/admin/brokers/${record('broker.north.1')}`, `/admin/brokerages/${record('brokerage.north')}`]) {
      const refused = await signIn(browser, who('A-GU'), path)
      await expect(refused.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
      await expect(refused.getByRole('button', { name: /^(Save changes|Add .*|Deactivate)$/ })).toHaveCount(0)
      await capture(refused, testInfo, `A-GU refused at ${path}`)
      await refused.context().close()
    }

    const api = await apiAs(who('A-GU'))
    const brokerPath = `/api/admin/brokers/${record('broker.north.1')}`
    const writes = [
      await api.post('/api/admin/branches', { data: { name: `E2E Refused ${unique()}`, reason: REASON } }),
      await api.post('/api/admin/brokerages', { data: { name: `E2E Refused ${unique()}`, branchId: record('branch.north'), reason: REASON } }),
      await api.put(brokerPath, { data: { firstNames: 'E2E', surname: 'Refused', brokerageId: record('brokerage.north'), branchId: record('branch.north'), version: 1, reason: REASON } }),
      await api.post(`${brokerPath}/deactivate`, { data: { reason: REASON } }),
    ]
    for (const response of writes) {
      expect(response.status(), response.url()).toBe(403)
      expect(((await response.json()) as { code: string }).code).toBe('permission.not-granted')
    }
    await api.dispose()
  })
})

import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, record, signIn, unique, who } from './support/system'

/** Plan section 6.5: policies and payment updates (FR03, FR04.13). */

interface CreatedPolicy {
  id: string
  policyId: number
  policyIdDisplay: string
}

interface Lookup {
  items: { id: string; name: string }[]
}

async function lookupId(api: APIRequestContext, list: string, name: string, query = ''): Promise<string> {
  const response = await api.get(`/api/lookups/${list}?limit=200${query}`)
  expect(response.ok(), `lookup ${list}`).toBe(true)
  const found = ((await response.json()) as Lookup).items.find((item) => item.name === name)
  expect(found, `${name} in ${list}`).toBeDefined()
  return found?.id ?? ''
}

/** A policy created directly by A-SA in branch E2E North: Sanlam, Sanlam SILSS Risk, the calculator workbook's example values. */
async function arrangePolicy(fields: Record<string, unknown> = {}): Promise<CreatedPolicy> {
  const api = await apiAs(who('A-SA'))
  try {
    const provider = await lookupId(api, 'providers', 'Sanlam')
    const product = await lookupId(api, 'products', 'Sanlam SILSS Risk', `&providerId=${provider}`)
    const response = await api.post('/api/policies', {
      data: {
        reason: 'E2E arrangement',
        branchId: record('branch.north'),
        brokerageId: record('brokerage.north'),
        brokerId: record('broker.north.1'),
        productProviderId: provider,
        productId: product,
        isSubmitted: true,
        dateSubmitted: '2023-03-12',
        dateAccepted: '2023-03-21',
        lifeAssuredDateOfBirth: '1980-08-08',
        policyOwnerInitials: 'E',
        policyOwnerSurname: `E2E Policyholder ${unique()}`,
        policyTermYears: 15,
        monthlyPremium: 800,
        singleInvestmentAmount: 0,
        entryType: 'Normal',
        ...fields,
      },
    })
    const text = await response.text()
    expect(response.status(), text).toBe(201)
    return JSON.parse(text) as CreatedPolicy
  } finally {
    await api.dispose()
  }
}

async function choose(page: Page, label: string, option: string): Promise<void> {
  const box = page.getByRole('combobox', { name: label })
  await box.click()
  await box.fill(option)
  await page.getByRole('option', { name: option, exact: true }).click()
}

/** Fills the direct creation form of a Sanlam policy in branch E2E North. */
async function fillCreateForm(page: Page, policyNumber: string, premium: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name: 'Create policy' })).toBeVisible()
  await page.getByLabel(/^Reason for creating the policy directly/).fill('E2E migration correction')
  await choose(page, 'Branch', 'E2E North')
  await choose(page, 'Product provider', 'Sanlam')
  await choose(page, 'Product type', 'Sanlam SILSS Risk')
  await page.getByLabel('Policy number', { exact: true }).fill(policyNumber)
  await page.getByLabel('Policy owner initials').fill('E')
  await page.getByLabel('Policy owner surname').fill(`E2E Owner ${unique()}`)
  await page.getByLabel('Monthly premium (R)').fill(premium)
}

function policyNumber(suffix: string): string {
  return `E2E${unique()}${suffix}`
}

async function policiesWithNumber(api: APIRequestContext, number: string): Promise<{ id: string; policyNumber: string | null }[]> {
  const response = await api.get(`/api/policies?limit=50&policyNumber=${encodeURIComponent(number)}`)
  expect(response.ok()).toBe(true)
  return ((await response.json()) as { items: { id: string; policyNumber: string | null }[] }).items.filter((item) => item.policyNumber === number)
}

test.describe('6.5 Policies and payment updates', () => {
  test('POL-01 P: A-SA creates a policy and its policy ID is allocated and shown with six digits', async ({ browser }, testInfo) => {
    const number = policyNumber('A')
    const page = await signIn(browser, who('A-SA'), '/policies/new')
    await scanAccessibility(page, testInfo, 'Create policy')
    await fillCreateForm(page, number, '950')
    await capture(page, testInfo, 'create policy form filled')
    await page.getByRole('button', { name: 'Create policy' }).last().click()

    await expect(page).toHaveURL(/\/policies\/[0-9a-f-]{36}$/)
    const heading = page.getByRole('heading', { level: 1, name: /^Policy \d{6}$/ })
    await expect(heading).toBeVisible()
    const id = new URL(page.url()).pathname.split('/').at(-1) ?? ''
    const api = await apiAs(who('A-SA'))
    const policy = (await (await api.get(`/api/policies/${id}`)).json()) as CreatedPolicy & { policyNumber: string }
    expect(policy.policyNumber).toBe(number)
    expect(policy.policyIdDisplay).toMatch(/^\d{6}$/)
    expect(policy.policyIdDisplay).toBe(String(policy.policyId).padStart(6, '0'))
    await expect(heading).toHaveText(`Policy ${policy.policyIdDisplay}`)
    await capture(page, testInfo, 'policy created with its six-digit policy ID')
    await scanAccessibility(page, testInfo, 'Policy view')
    await api.dispose()
    await page.context().close()
  })

  test('POL-02 P: A-OA searches for the policy by its ID without leading zeros and finds it', async ({ browser }, testInfo) => {
    const policy = await arrangePolicy({ policyNumber: policyNumber('B') })
    const typed = String(policy.policyId)
    expect(typed).not.toMatch(/^0/)
    expect(policy.policyIdDisplay).toMatch(/^0+\d+$/)

    const page = await signIn(browser, who('A-OA'), '/policies')
    await expect(page.getByRole('heading', { level: 1, name: 'Policy search' })).toBeVisible()
    await page.getByLabel('Policy ID, number, legacy reference or surname').fill(typed)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`policyId=${typed}`))
    await expect(page.getByRole('link', { name: policy.policyIdDisplay, exact: true })).toBeVisible()
    await capture(page, testInfo, `search for ${typed} finds policy ${policy.policyIdDisplay}`)
    await scanAccessibility(page, testInfo, 'Policy search')
    await page.getByRole('link', { name: policy.policyIdDisplay, exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: `Policy ${policy.policyIdDisplay}` })).toBeVisible()
    await page.context().close()
  })

  test('POL-03 N: A-SA creates a second policy with the same provider and policy number and it is refused as a duplicate', async ({ browser }, testInfo) => {
    const number = policyNumber('C')
    await arrangePolicy({ policyNumber: number })
    const api = await apiAs(who('A-SA'))
    expect(await policiesWithNumber(api, number)).toHaveLength(1)

    const page = await signIn(browser, who('A-SA'), '/policies/new')
    await fillCreateForm(page, number, '800')
    const post = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/policies')
    await page.getByRole('button', { name: 'Create policy' }).last().click()
    const refused = await post
    expect(refused.status()).toBe(409)
    expect(((await refused.json()) as { code: string }).code).toBe('policy.duplicate-warning')

    const dialog = page.getByRole('dialog', { name: 'Possible duplicate policy' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('link', { name: /^Policy \d{6}$/ })).toHaveCount(1)
    await capture(page, testInfo, 'duplicate refused with the duplicate warning')
    await scanAccessibility(page, testInfo, 'Possible duplicate policy dialog')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page).toHaveURL(/\/policies\/new$/)
    expect(await policiesWithNumber(api, number)).toHaveLength(1)
    await api.dispose()
    await page.context().close()
  })

  test('POL-04 N: A-SA enters a premium as text that is not an amount and it is refused with the field message', async ({ browser }, testInfo) => {
    const number = policyNumber('D')
    const page = await signIn(browser, who('A-SA'), '/policies/new')
    await fillCreateForm(page, number, 'twelve hundred')
    let posted = false
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/policies') {
        posted = true
      }
    })
    await page.getByRole('button', { name: 'Create policy' }).last().click()
    const message = 'Monthly premium must be an amount in rand, with at most two decimal places, such as R 1 284.50.'
    await expect(page.locator('.error-summary').getByText(message)).toBeVisible()
    await expect(page.getByLabel('Monthly premium (R)')).toHaveAccessibleDescription(new RegExp(message.replace(/[.]/g, '\\.')))
    await expect(page).toHaveURL(/\/policies\/new$/)
    expect(posted).toBe(false)
    await capture(page, testInfo, 'premium refused with the field message')

    // The API refuses it too.
    const api = await apiAs(who('A-SA'))
    const response = await api.post('/api/policies', { data: { reason: 'E2E', policyNumber: number, monthlyPremium: 'twelve hundred', isSubmitted: false } })
    expect(response.status()).toBe(400)
    expect(await policiesWithNumber(api, number)).toHaveLength(0)
    await api.dispose()
    await page.context().close()
  })

  test('POL-05 P: A-SA enters a premium as "R 1 284.50" and it is accepted and stored as 1284.50', async ({ browser }, testInfo) => {
    const number = policyNumber('E')
    const page = await signIn(browser, who('A-SA'), '/policies/new')
    await fillCreateForm(page, number, 'R 1 284.50')
    const post = page.waitForRequest((request) => request.method() === 'POST' && new URL(request.url()).pathname === '/api/policies')
    await page.getByRole('button', { name: 'Create policy' }).last().click()
    expect(((await post).postDataJSON() as { monthlyPremium: number }).monthlyPremium).toBe(1284.5)
    await expect(page.getByRole('heading', { level: 1, name: /^Policy \d{6}$/ })).toBeVisible()
    await expect(page.getByText('R 1 284.50').first()).toBeVisible()
    await capture(page, testInfo, 'policy saved with monthly premium R 1 284.50')

    const id = new URL(page.url()).pathname.split('/').at(-1) ?? ''
    const api = await apiAs(who('A-SA'))
    const stored = (await (await api.get(`/api/policies/${id}`)).json()) as { monthlyPremium: number }
    expect(stored.monthlyPremium).toBe(1284.5)
    await api.dispose()
    await page.context().close()
  })

  test('POL-06 P: A-EA posts a payment update on a policy and it is saved with its original amount and audited', async ({ browser }, testInfo) => {
    const policy = await arrangePolicy({ policyNumber: policyNumber('F') })
    const page = await signIn(browser, who('A-EA'), `/policies/${policy.id}`)
    await expect(page.getByRole('heading', { level: 1, name: `Policy ${policy.policyIdDisplay}` })).toBeVisible()
    await page.getByRole('link', { name: 'Add payment update' }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Add payment update' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Add payment update')
    await page.getByLabel('Payment amount (R)').fill('1200')
    await page.getByLabel('Comment').fill('E2E payment update')
    await capture(page, testInfo, 'payment update filled')
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    await expect(page).toHaveURL(new RegExp(`/policies/${policy.id}\\?tab=payments$`))
    const row = page.getByRole('row').filter({ hasText: 'E2E payment update' })
    await expect(row).toBeVisible()
    // Original Amount is the calculator's AH for the workbook example: R 50.71 (E16-R02).
    await expect(row).toContainText('R 50.71')
    await expect(row).toContainText('R 1 200.00')
    await capture(page, testInfo, 'payment update saved with its original amount')

    const api = await apiAs(who('A-EA'))
    const payments = (await (await api.get(`/api/policies/${policy.id}/payments`)).json()) as { items: { id: string; originalAmount: number | null; paymentAmount: number | null; rateSetVersionId: string | null }[] }
    expect(payments.items).toHaveLength(1)
    const payment = payments.items[0]
    expect(payment?.originalAmount).toBe(50.71)
    expect(payment?.paymentAmount).toBe(1200)
    expect(payment?.rateSetVersionId).not.toBeNull()

    await api.dispose()

    // The audit event, read through the audit viewer's API by A-SA (A-EA does not hold audit.view).
    const auditor = await apiAs(who('A-SA'))
    const audit = (await (await auditor.get(`/api/admin/audit?entityId=${payment?.id ?? ''}`)).json()) as { items: { entityType: string; entityId: string; action: string; actorName: string | null; afterValues: string | null }[] }
    const audited = audit.items.find((item) => item.entityId === payment?.id && item.action === 'Created')
    expect(audited, 'an audit event of the payment update').toBeDefined()
    expect(audited?.entityType).toBe('PolicyPaymentUpdate')
    expect(audited?.actorName).toBe(who('A-EA').displayName)
    expect(audited?.afterValues ?? '').toContain('"original_amount": 50.71')
    await auditor.dispose()
    await page.context().close()
  })

  test('POL-07 N: A-OA is not offered a payment update and the API refuses one (403)', async ({ browser }, testInfo) => {
    const policy = await arrangePolicy({ policyNumber: policyNumber('G') })
    const page = await signIn(browser, who('A-OA'), `/policies/${policy.id}`)
    await expect(page.getByRole('heading', { level: 1, name: `Policy ${policy.policyIdDisplay}` })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Add payment update' })).toHaveCount(0)
    await page.getByRole('tab', { name: 'Payments' }).click()
    await expect(page.getByRole('heading', { name: 'Payments' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Add payment update' })).toHaveCount(0)
    await capture(page, testInfo, 'payments tab without Add payment update')
    await page.context().close()

    const direct = await signIn(browser, who('A-OA'), `/policies/${policy.id}/payments/new`)
    await expect(direct.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
    await capture(direct, testInfo, 'add payment update address not permitted')
    await direct.context().close()

    const api = await apiAs(who('A-OA'))
    const response = await api.post(`/api/policies/${policy.id}/payments`, { data: { paymentAmount: 100, requestId: crypto.randomUUID() } })
    expect(response.status()).toBe(403)
    expect(((await response.json()) as { code: string }).code).toBe('permission.not-granted')
    const payments = (await (await api.get(`/api/policies/${policy.id}/payments`)).json()) as { items: unknown[] }
    expect(payments.items).toHaveLength(0)
    await api.dispose()
  })
})

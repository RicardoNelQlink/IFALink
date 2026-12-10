import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, record, signIn, unique, who } from './support/system'

/**
 * Plan section 6.9: commissions calculator and rate sets (FR13). COM-04 runs before COM-02 so that the draft it opens is the one
 * COM-02 publishes: company A is left with no open draft.
 */

interface RateSet {
  id: string
  versionNo: number
  status: string
  effectiveFrom: string | null
  version: number
}

interface Entry {
  id: string
  rate: number
  version: number
}

interface Calculator {
  status: string
  rateSetVersionNo: number | null
  outputs: { ad: number; ah: number; ai: number } | null
  version: number | null
}

async function lookupId(api: APIRequestContext, list: string, name: string, query = ''): Promise<string> {
  const response = await api.get(`/api/lookups/${list}?limit=200${query}`)
  expect(response.ok(), `lookup ${list}`).toBe(true)
  const found = ((await response.json()) as { items: { id: string; name: string }[] }).items.find((item) => item.name === name)
  expect(found, `${name} in ${list}`).toBeDefined()
  return found?.id ?? ''
}

/**
 * The calculator workbook's worked example (E16-AC12): Sanlam (pp_abbr Sanl Risk), product type RI, date of birth 1980-08-08,
 * submitted 2023-03-12, accepted 2023-03-21, term 15, R800.00 a month, no annual premium, single investment R0.00, entry type
 * Normal. Created directly by A-SA in branch E2E North.
 */
async function arrangeWorkedExample(): Promise<{ id: string; policyIdDisplay: string }> {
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
        policyNumber: `E2E${unique()}K`,
        isSubmitted: true,
        dateSubmitted: '2023-03-12',
        dateAccepted: '2023-03-21',
        lifeAssuredDateOfBirth: '1980-08-08',
        policyOwnerInitials: 'E',
        policyOwnerSurname: `E2E Worked Example ${unique()}`,
        policyTermYears: 15,
        monthlyPremium: 800,
        annualPremium: null,
        singleInvestmentAmount: 0,
        entryType: 'Normal',
      },
    })
    const text = await response.text()
    expect(response.status(), text).toBe(201)
    return JSON.parse(text) as { id: string; policyIdDisplay: string }
  } finally {
    await api.dispose()
  }
}

function output(page: Page, label: string) {
  return page.getByRole('region', { name: 'Outputs' }).locator('div').filter({ has: page.getByText(label, { exact: true }) }).locator('dd')
}

async function rateSets(api: APIRequestContext): Promise<RateSet[]> {
  const response = await api.get('/api/commissions/rate-sets?limit=50')
  expect(response.ok()).toBe(true)
  return ((await response.json()) as { items: RateSet[] }).items
}

async function bcRate(api: APIRequestContext, rateSetId: string): Promise<Entry> {
  const response = await api.get(`/api/commissions/rate-sets/${rateSetId}/tables/bc-commission-rate?isActive=true`)
  expect(response.ok()).toBe(true)
  const entry = ((await response.json()) as { items: Entry[] }).items[0]
  expect(entry, 'the version has a BC commission rate').toBeDefined()
  return entry ?? { id: '', rate: 0, version: 0 }
}

/** Opens Rate sets from the Administration menu as A-SA. */
async function openRateSets(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Administration' }).click()
  await page.getByRole('link', { name: 'Rate sets', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Rate sets' })).toBeVisible()
}

/** Opens company A's draft from the Rate sets screen: the one already open, or a new one made with Create draft. */
async function openDraft(page: Page): Promise<RateSet> {
  const api = await apiAs(who('A-SA'))
  const existing = (await rateSets(api)).find((item) => item.status === 'Draft')
  await openRateSets(page)
  if (existing === undefined) {
    await page.getByRole('button', { name: 'Create draft' }).click()
  } else {
    await page.getByRole('row').filter({ hasText: `Version ${String(existing.versionNo)}` }).getByRole('link').first().click()
  }
  await expect(page.getByText('This is a draft.', { exact: false })).toBeVisible()
  const draft = (await rateSets(api)).find((item) => item.status === 'Draft')
  expect(draft, 'company A has a draft').toBeDefined()
  await expect(page.getByRole('heading', { level: 1, name: `Rate set version ${String(draft?.versionNo ?? 0)}` })).toBeVisible()
  await api.dispose()
  return draft ?? { id: '', versionNo: 0, status: '', effectiveFrom: null, version: 0 }
}

function nextDay(day: string): string {
  const date = new Date(`${day}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

function shownDay(day: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))
}

test.describe('6.9 Commissions calculator and rate sets', () => {
  test('COM-01 P: A-SA calculates the calculator workbook worked example and gets its broker commission, IFAnet revenue and BC commission', async ({ browser }, testInfo) => {
    const policy = await arrangeWorkedExample()
    const page = await signIn(browser, who('A-SA'), `/policies/${policy.id}`)
    await expect(page.getByRole('heading', { level: 1, name: `Policy ${policy.policyIdDisplay}` })).toBeVisible()
    await page.getByRole('link', { name: 'Commissions calculator' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Commissions Calculator' })).toBeVisible()
    await expect(page.getByText('Sanlam (Sanl Risk)')).toBeVisible()
    await expect(page.getByText('12 Mar 2023').first()).toBeVisible()

    await expect(output(page, 'AD Estimated broker commission')).toContainText('R 4 457.70')
    await expect(output(page, 'AH Estimated IFAnet revenue')).toContainText('R 50.71')
    await expect(output(page, 'AI Estimated BC commission')).toContainText('R 15.21')
    await capture(page, testInfo, 'worked example calculated')
    await scanAccessibility(page, testInfo, 'Commissions Calculator')

    await page.getByRole('button', { name: 'Save and recalculate' }).click()
    await expect(page.getByText('Saved and recalculated.')).toBeVisible()
    await expect(output(page, 'AD Estimated broker commission')).toContainText('R 4 457.70')
    await expect(output(page, 'AH Estimated IFAnet revenue')).toContainText('R 50.71')
    await expect(output(page, 'AI Estimated BC commission')).toContainText('R 15.21')
    await capture(page, testInfo, 'worked example saved and recalculated')

    const api = await apiAs(who('A-SA'))
    const stored = (await (await api.get(`/api/policies/${policy.id}/commission-calculator`)).json()) as Calculator & { isStored: boolean }
    expect(stored.isStored).toBe(true)
    expect(stored.outputs).toMatchObject({ ad: 4457.7, ah: 50.71, ai: 15.21 })
    await api.dispose()
    await page.context().close()
  })

  test('COM-03 N: A-OA is not offered a rate change and the API refuses one', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-OA'))
    const nav = page.getByRole('navigation', { name: 'Main' })
    await expect(nav.getByRole('link', { name: 'Policies' })).toBeVisible()
    await expect(nav.getByRole('link', { name: 'Commissions' })).toHaveCount(0)
    const administration = nav.getByRole('link', { name: 'Administration' })
    if ((await administration.count()) > 0) {
      await administration.click()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    }
    await expect(page.getByRole('link', { name: 'Rate sets' })).toHaveCount(0)
    await capture(page, testInfo, 'no rate sets offered to A-OA')
    await page.context().close()

    const direct = await signIn(browser, who('A-OA'), '/admin/rate-sets')
    await expect(direct.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
    await capture(direct, testInfo, 'rate sets address not permitted')
    await scanAccessibility(direct, testInfo, 'Not permitted')
    await direct.context().close()

    const admin = await apiAs(who('A-SA'))
    const published = (await rateSets(admin)).find((item) => item.status === 'Published')
    expect(published).toBeDefined()
    const entry = await bcRate(admin, published?.id ?? '')
    await admin.dispose()

    const api = await apiAs(who('A-OA'))
    const change = await api.put(`/api/commissions/rate-sets/${published?.id ?? ''}/tables/bc-commission-rate/${entry.id}`, { data: { rate: 0.5, version: entry.version } })
    expect(change.status()).toBe(403)
    expect(((await change.json()) as { code: string }).code).toBe('permission.not-granted')
    const draft = await api.post('/api/commissions/rate-sets')
    expect(draft.status()).toBe(403)
    expect(((await draft.json()) as { code: string }).code).toBe('permission.not-granted')
    await api.dispose()
  })

  test('COM-04 N: A-SA enters a rate that is not a number and it is refused with the field message', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-SA'))
    const draft = await openDraft(page)
    await scanAccessibility(page, testInfo, 'Rate set version (draft)')
    await page.getByRole('tab', { name: 'BC commission rate' }).click()
    const api = await apiAs(who('A-SA'))
    const before = await bcRate(api, draft.id)

    await page.getByRole('button', { name: /^Edit / }).first().click()
    const form = page.getByRole('form', { name: 'Edit BC commission rate' })
    await expect(form).toBeVisible()
    let sent = false
    page.on('request', (request) => {
      if (request.method() === 'PUT' && request.url().includes('/tables/bc-commission-rate/')) {
        sent = true
      }
    })
    await form.getByLabel(/^Rate/).fill('thirty per cent')
    await form.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.locator('.error-summary').getByText('Rate must be a fraction from 0 to 1 with at most 6 decimal places (0.0325 is 3.25%).')).toBeVisible()
    expect(sent).toBe(false)
    await capture(page, testInfo, 'rate refused with the field message')
    await scanAccessibility(page, testInfo, 'Edit BC commission rate')
    await form.getByRole('button', { name: 'Cancel' }).click()

    // The API refuses it too, and the rate is unchanged.
    const refused = await api.put(`/api/commissions/rate-sets/${draft.id}/tables/bc-commission-rate/${before.id}`, { data: { rate: 'thirty per cent', version: before.version } })
    expect(refused.status()).toBe(400)
    expect((await bcRate(api, draft.id)).rate).toBe(before.rate)
    await api.dispose()
    await page.context().close()
  })

  test('COM-02 P: A-SA creates a draft rate set, changes a rate and publishes it from a date; earlier policies keep their version', async ({ browser }, testInfo) => {
    // A policy submitted on 12 March 2023, calculated and stored with the version in effect then.
    const policy = await arrangeWorkedExample()
    const api = await apiAs(who('A-SA'))
    const first = (await (await api.get(`/api/policies/${policy.id}/commission-calculator`)).json()) as Calculator
    const saved = await api.put(`/api/policies/${policy.id}/commission-calculator`, {
      data: { sanlamAdSubtype: null, sanlamAhSubtype: null, cadizAhSubtype: null, actualRevenuePaid: null, finalRevenuePaid: null, submittedActualRevenue: null, lapseRevenue: null, manualAcOverride: null, manualAdOverride: null, manualAhOverride: null, overrideReason: null, version: first.version },
    })
    expect(saved.ok(), await saved.text()).toBe(true)
    const earlier = (await saved.json()) as Calculator
    expect(earlier.status).toBe('Calculated')
    expect(earlier.outputs?.ai).toBe(15.21)

    // The new version takes effect far in the future (1 January 2030, or the day after a later version already published), so
    // no other case running against company A at the same time calculates with it.
    const latest = (await rateSets(api))
      .map((item) => item.effectiveFrom)
      .filter((day): day is string => day !== null)
      .sort()
      .at(-1)
    const effectiveFrom = latest === undefined || latest < '2030-01-01' ? '2030-01-01' : nextDay(latest)

    const page = await signIn(browser, who('A-SA'))
    const draft = await openDraft(page)
    await capture(page, testInfo, `draft version ${String(draft.versionNo)} opened`)
    await page.getByRole('tab', { name: 'BC commission rate' }).click()
    const before = await bcRate(api, draft.id)
    const changed = before.rate === 0.31 ? '0.32' : '0.31'
    await page.getByRole('button', { name: /^Edit / }).first().click()
    const form = page.getByRole('form', { name: 'Edit BC commission rate' })
    await form.getByLabel(/^Rate/).fill(changed)
    await form.getByRole('button', { name: 'Save changes' }).click()
    await expect(form).toHaveCount(0)
    await expect(page.getByRole('row').filter({ hasText: changed })).toBeVisible()
    expect((await bcRate(api, draft.id)).rate).toBe(Number(changed))
    await capture(page, testInfo, `BC commission rate changed to ${changed}`)

    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Once published it cannot be edited')
    await scanAccessibility(page, testInfo, 'Publish rate set dialog')
    await dialog.getByLabel(/^Effective from/).fill(effectiveFrom)
    await capture(page, testInfo, `publish from ${effectiveFrom}`)
    await dialog.getByRole('button', { name: 'Publish version' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByText('This version is published and read-only.')).toBeVisible()

    const published = (await rateSets(api)).find((item) => item.id === draft.id)
    expect(published?.status).toBe('Published')
    expect(published?.effectiveFrom).toBe(effectiveFrom)
    await page.getByRole('link', { name: 'Rate sets' }).first().click()
    const row = page.getByRole('row').filter({ hasText: `Version ${String(draft.versionNo)}` })
    await expect(row).toContainText('Published')
    await expect(row).toContainText(shownDay(effectiveFrom))
    await capture(page, testInfo, `version ${String(draft.versionNo)} published from ${shownDay(effectiveFrom)}`)
    await scanAccessibility(page, testInfo, 'Rate sets')

    // The earlier policy keeps its version and its figures, on the screen and in the API.
    const after = (await (await api.get(`/api/policies/${policy.id}/commission-calculator`)).json()) as Calculator
    expect(after.rateSetVersionNo).toBe(earlier.rateSetVersionNo)
    expect(after.rateSetVersionNo).not.toBe(draft.versionNo)
    expect(after.outputs).toMatchObject({ ad: 4457.7, ah: 50.71, ai: 15.21 })
    await page.context().close()

    const calculator = await signIn(browser, who('A-SA'), `/policies/${policy.id}/commission-calculator`)
    await expect(calculator.getByTestId('calculator-basis')).toContainText(`Calculated with rate set version ${String(earlier.rateSetVersionNo ?? 0)}`)
    await expect(output(calculator, 'AI Estimated BC commission')).toContainText('R 15.21')
    await capture(calculator, testInfo, 'earlier policy keeps its rate set version')
    await calculator.context().close()
    await api.dispose()
  })
})

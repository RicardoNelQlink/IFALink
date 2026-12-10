import { readFileSync } from 'node:fs'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { capture, scanAccessibility } from './support/evidence'
import { apiAs, record, refreshReporting, signIn, unique, who } from './support/system'

/** Plan section 6.10: dashboards, reports and datasets (FR02, FR11, FR12). */

interface ManagerDashboard {
  manager: {
    newCases: { branchId: string | null; productProviderId: string | null; count: number }[]
    caseStates: { notYetStarted: number; inProgress: number; slaBreached: number; completed: number }
  } | null
}

async function json<T>(response: Awaited<ReturnType<APIRequestContext['get']>>, what: string): Promise<T> {
  const text = await response.text()
  expect(response.ok(), `${what}: ${String(response.status())} ${text}`).toBe(true)
  return JSON.parse(text) as T
}

function userId(key: string): string {
  return (who(key) as { userId?: string }).userId ?? ''
}

/** The provider the DSH-01 cases are created under: one no other case of the plan uses, so the filtered counts are this run's. */
async function providerId(api: APIRequestContext, name: string): Promise<string> {
  const page = await json<{ items: { id: string; name: string }[] }>(await api.get('/api/lookups/providers'), 'providers')
  const found = page.items.find((item) => item.name === name)
  expect(found, `provider ${name}`).toBeDefined()
  return found?.id ?? ''
}

async function counts(api: APIRequestContext, provider: string): Promise<{ northNew: number; notYetStarted: number }> {
  const view = await json<ManagerDashboard>(await api.get(`/api/dashboards/case-task?view=manager&caseType=Quotes&productProviderId=${provider}`), 'manager dashboard')
  const north = record('branch.north')
  return {
    northNew: view.manager?.newCases.find((row) => row.branchId === north && row.productProviderId === provider)?.count ?? 0,
    notYetStarted: view.manager?.caseStates.notYetStarted ?? 0,
  }
}

/** Each report, and the period fields that are set to this month so that the cases of this run fall in the period. */
const REPORTS: [string, string | null, string | null][] = [
  ['Report 1: MA vs Broker Contracts vs Brokers', null, null],
  ['Report 2: Tasks, New Business vs Servicing', 'Period from', 'Period to'],
  ['Report 3: MA vs BC vs Branch', null, null],
  ['Report 4: WHTOB', null, null],
  ['Report 5: Task Completion', 'Completed from', 'Completed to'],
]

/** Today and the first of this month in the tenant's time zone, as yyyy-MM-dd. */
function thisMonth(): { from: string; to: string } {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  return { from: `${today.slice(0, 8)}01`, to: today }
}

test.describe('6.10 Dashboards, reports and datasets', () => {
  test('DSH-01 P: A-OM opens the case and task dashboard and its counts change by the cases created in this run', async ({ browser }, testInfo) => {
    const api = await apiAs(who('A-OM'))
    const provider = await providerId(api, 'Cornerstone')
    const before = await counts(api, provider)
    const created = 2
    for (let index = 0; index < created; index += 1) {
      await json(
        await api.post('/api/cases', {
          data: { caseType: 'Quotes', title: `Quotes: E2E Dashboard ${unique()} ${String(index + 1)}`, brokerId: record('broker.north.1'), productProviderId: provider, assigneeUserId: userId('A-OA') },
        }),
        'quotes case',
      )
    }
    await refreshReporting()
    const after = await counts(api, provider)
    expect(after.northNew).toBe(before.northNew + created)
    expect(after.notYetStarted).toBe(before.notYetStarted + created)

    const page = await signIn(browser, who('A-OM'), `/dashboards/case-task?caseType=Quotes&productProviderId=${provider}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: `${String(after.northNew)} new cases, E2E North, Cornerstone: open the list` })).toBeVisible()
    await expect(page.getByRole('link', { name: `${String(after.notYetStarted)} cases not yet started: open the list` })).toBeVisible()
    await capture(page, testInfo, 'Case/Task dashboard with the cases created in this run')
    await scanAccessibility(page, testInfo, 'Case/Task dashboard')
    await api.dispose()
    await page.context().close()
  })

  test('DSH-02 P: A-EV opens the executive dashboard', async ({ browser }, testInfo) => {
    await refreshReporting()
    const page = await signIn(browser, who('A-EV'), '/dashboards/executive')
    await expect(page.getByRole('heading', { level: 1, name: 'Business Activity and Servicing dashboard' })).toBeVisible()
    await expect(page.locator('#executive-business')).toBeVisible()
    await expect(page.getByText(/not permitted|something went wrong/i)).toHaveCount(0)
    await capture(page, testInfo, 'Executive dashboard')
    await scanAccessibility(page, testInfo, 'Executive dashboard')
    await page.context().close()
  })

  test('DSH-03 N: A-SA opens the executive dashboard and is refused', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-SA'), '/dashboards/executive')
    await expect(page.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Business Activity and Servicing dashboard' })).toHaveCount(0)
    await capture(page, testInfo, 'Executive dashboard refused to A-SA')
    await scanAccessibility(page, testInfo, 'Not permitted')

    const api = await apiAs(who('A-SA'))
    const response = await api.get('/api/dashboards/executive')
    expect(response.status()).toBe(403)
    expect(((await response.json()) as { code: string }).code).toBe('permission.not-granted')
    await api.dispose()
    await page.context().close()
  })

  test('REP-01 P: A-OM opens each report and each renders with the date its figures are as at', async ({ browser }, testInfo) => {
    await refreshReporting()
    const page = await signIn(browser, who('A-OM'), '/reports')
    await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Reports menu')
    const period = thisMonth()
    for (const [title, fromLabel, toLabel] of REPORTS) {
      await page.getByRole('link', { name: `Open report: ${title}` }).click()
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
      if (fromLabel !== null && toLabel !== null) {
        await page.getByLabel(fromLabel).fill(period.from)
        await page.getByLabel(toLabel).fill(period.to)
        await page.getByRole('button', { name: 'Apply' }).click()
      }
      await expect(page.getByText(/Figures as at \d/).first()).toBeVisible()
      await expect(page.getByText(/not permitted|something went wrong/i)).toHaveCount(0)
      await capture(page, testInfo, title)
      await scanAccessibility(page, testInfo, title)
      await page.getByRole('link', { name: 'Reports', exact: true }).first().click()
      await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible()
    }
    await page.context().close()
  })

  test('REP-02 P: A-GU opens the datasets and exports D.1 as an Excel file', async ({ browser }, testInfo) => {
    await refreshReporting()
    const page = await signIn(browser, who('A-GU'), '/reports')
    await page.getByRole('navigation', { name: 'Reports' }).getByRole('link', { name: 'Datasets (Excel)' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Datasets' })).toBeVisible()
    await scanAccessibility(page, testInfo, 'Datasets')
    await page.getByRole('button', { name: /D\.1 National Report/ }).click()
    await expect(page.getByRole('button', { name: /D\.1 National Report/ })).toHaveAttribute('aria-pressed', 'true')
    await capture(page, testInfo, 'D.1 chosen')
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download Excel' }).click()
    const file = await download
    expect(file.suggestedFilename()).toMatch(/\.xlsx$/)
    const path = await file.path()
    // An Excel workbook is a zip archive.
    expect(readFileSync(path).subarray(0, 2).toString()).toBe('PK')
    await capture(page, testInfo, 'D.1 downloaded')
    await page.context().close()
  })

  test('REP-03 N: A-OA is not offered the datasets, and the API refuses the export (403)', async ({ browser }, testInfo) => {
    const page = await signIn(browser, who('A-OA'), '/reports')
    await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Datasets (Excel)' })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /D\.1 National Report/ })).toHaveCount(0)
    await capture(page, testInfo, 'Reports without the datasets for A-OA')
    await page.context().close()

    const byAddress = await signIn(browser, who('A-OA'), '/reports/datasets')
    await expect(byAddress.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
    await capture(byAddress, testInfo, 'Datasets refused by address')
    await byAddress.context().close()

    const api = await apiAs(who('A-OA'))
    const response = await api.post('/api/datasets/national-report/export')
    expect(response.status()).toBe(403)
    expect(((await response.json()) as { code: string }).code).toBe('permission.not-granted')
    await api.dispose()
  })
})

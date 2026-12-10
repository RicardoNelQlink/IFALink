import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

const TENANT_ID = '00000000-0000-4000-8000-0000000000c1'
const TENANTS = [
  { id: TENANT_ID, code: 'ALPHA', name: 'Alpha Brokers', hostname: 'alpha.example.org', status: 'Active', timeZone: 'Africa/Johannesburg', createdAt: '2026-10-01T08:00:00Z' },
]
const REPORTING_PATH = `/api/platform/tenants/${TENANT_ID}/reporting`
const REASON = 'Nightly reconciliation found a commission difference.'

const RECONCILIATION = {
  reconciledAt: '2026-11-24T23:42:00Z',
  upTo: '2026-11-24T23:30:00Z',
  differs: true,
  tables: [
    {
      table: 'policy_fact',
      sourceRows: 3412,
      reportingRows: 3409,
      missing: 3,
      mismatched: 0,
      orphaned: 0,
      totals: [{ column: 'annual_premium', source: 1284050, reporting: 1281900, difference: 2150 }],
      differs: true,
    },
    { table: 'case_fact', sourceRows: 1284, reportingRows: 1284, missing: 0, mismatched: 0, orphaned: 0, totals: [], differs: false },
  ],
}

const NO_REBUILD = { state: 'None', id: null, reason: null, requestedByPlatformUserId: null, requestedAt: null, startedAt: null, completedAt: null, failureReason: null, reconciliation: null }
const PENDING = { ...NO_REBUILD, state: 'Pending', id: '00000000-0000-4000-8000-0000000000f1', reason: REASON, requestedByPlatformUserId: '00000000-0000-4000-8000-0000000000e1', requestedAt: '2026-11-25T12:20:00Z' }

const themes = ['light', 'dark'] as const

async function chooseTheme(page: Page, theme: (typeof themes)[number]): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem('ifalink.theme', value)
  }, theme)
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('Admin Portal: a tenant and its reporting (ADR-0060 decision 5)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  let rebuilds: unknown[]

  test.beforeEach(async ({ page }) => {
    rebuilds = []
    await mockBackend(page, {
      me: { permissions: ['system.access', 'tenant.manage'] },
      api: ({ method, path, body }) => {
        if (path === '/api/platform/tenants' && method === 'GET') {
          return { status: 200, body: { items: TENANTS } }
        }
        if (path === REPORTING_PATH && method === 'GET') {
          return { status: 200, body: { tenantId: TENANT_ID, figuresAsAt: '2026-11-25T12:15:00Z', lastReconciliation: RECONCILIATION, rebuild: rebuilds.length === 0 ? NO_REBUILD : PENDING } }
        }
        if (path === `${REPORTING_PATH}/rebuild` && method === 'POST') {
          rebuilds.push(body)
          return { status: 202, body: { tenantId: TENANT_ID, figuresAsAt: '2026-11-25T12:15:00Z', lastReconciliation: RECONCILIATION, rebuild: PENDING } }
        }
        return undefined
      },
    })
    await signIn(page)
  })

  test('Tenant_FromTheList_ShowsTheReconciliation_AndARebuildWithAReasonWaits', async ({ page }) => {
    await page.goto('/platform')
    await page.getByRole('link', { name: 'Alpha Brokers', exact: true }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Tenant: Alpha Brokers' })).toBeVisible()
    await expect(page.getByText('Differences found')).toBeVisible()
    await expect(page.getByRole('row', { name: /Policies: annual premium \(total\)/ })).toContainText('R 2 150.00')

    await page.getByRole('button', { name: 'Rebuild reporting tables' }).click()
    const dialog = page.getByRole('dialog', { name: 'Rebuild the reporting tables of Alpha Brokers?' })
    await dialog.getByLabel('Reason (required)').fill(REASON)
    await dialog.getByRole('button', { name: 'Rebuild', exact: true }).click()

    await expect(page.getByText('Rebuild waiting to start')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Rebuilding…' })).toBeDisabled()
    expect(rebuilds).toEqual([{ reason: REASON }])
  })

  for (const theme of themes) {
    test(`Tenant_InThe${theme === 'light' ? 'Light' : 'Dark'}Theme_HasNoAccessibilityViolations_WithTheDialogOpen`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto(`/platform/tenants/${TENANT_ID}`)
      await expect(page.getByText('Differences found')).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.getByRole('button', { name: 'Rebuild reporting tables' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})

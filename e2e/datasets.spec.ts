import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

const BRANCH = '00000000-0000-4000-8000-000000000b01'

const list = {
  figuresAsAt: '2026-11-20T00:35:00Z',
  datasets: [
    { code: 'dataset-national-report', name: 'D.1 National Report', description: 'Accepted and issued by branch and provider', columnCount: 20, filters: ['branchId'] },
    { code: 'dataset-brokers', name: 'D.2 Brokers', description: 'Broker properties and contract status per provider', columnCount: 40, filters: ['branchId'] },
    {
      code: 'dataset-stats-policy',
      name: 'D.3 Stats / Policy',
      description: 'One row per payment update, with calculated commission',
      columnCount: 54,
      filters: ['submittedFrom', 'submittedTo', 'branchId', 'productProviderId'],
    },
  ],
  recentExports: [
    { code: 'dataset-national-report', name: 'D.1 National Report', fileName: 'D.1_National_Report_2026-11-19.xlsx', exportedAt: '2026-11-19T14:05:00Z', rowCount: 12, filters: {} },
  ],
}

function datasetsApi(exports: string[]): NonNullable<BackendOptions['api']> {
  return ({ method, path, search }) => {
    if (method === 'POST' && path === '/api/datasets/national-report/export') {
      exports.push(search)
      return { status: 200, body: {} }
    }
    if (method !== 'GET') {
      return undefined
    }
    if (path.startsWith('/api/lookups/')) {
      return { status: 200, body: { items: [{ id: BRANCH, name: 'Durban' }], nextCursor: null } }
    }
    if (path === '/api/reports') {
      return { status: 200, body: { reports: [], figuresAsAt: list.figuresAsAt } }
    }
    if (path === '/api/datasets/exports') {
      return { status: 200, body: { exports: [] } }
    }
    if (path === '/api/datasets') {
      return { status: 200, body: list }
    }
    if (path === '/api/datasets/stats-policy') {
      const narrowed = new URLSearchParams(search).get('submittedFrom') !== null
      return {
        status: 200,
        body: { code: 'dataset-stats-policy', name: 'D.3 Stats / Policy', fileName: 'D.3_Stats_Policy.xlsx', figuresAsAt: list.figuresAsAt, tenantWide: false, totalRows: narrowed ? 1284 : 20481 },
      }
    }
    if (path === '/api/datasets/brokers') {
      return { status: 200, body: { code: 'dataset-brokers', name: 'D.2 Brokers', fileName: 'D.2_Brokers.xlsx', figuresAsAt: list.figuresAsAt, tenantWide: false, totalRows: 5312 } }
    }
    if (path === '/api/datasets/national-report') {
      const branch = new URLSearchParams(search).get('branchId')
      return {
        status: 200,
        body: { code: 'dataset-national-report', name: 'D.1 National Report', fileName: 'D.1_National_Report.xlsx', figuresAsAt: list.figuresAsAt, tenantWide: false, totalRows: branch === null ? 12 : 1 },
      }
    }
    return undefined
  }
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

const PERMISSIONS = ['system.access', 'content.view', 'reports.view', 'dataset.export']
const themes = ['light', 'dark'] as const

test.describe('datasets', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('E12_R06_Datasets_CountsTheRowsForTheFilter_AndDownloadsWithIt', async ({ page }) => {
    const exports: string[] = []
    await mockBackend(page, { me: { permissions: PERMISSIONS }, api: datasetsApi(exports) })
    await signIn(page)

    await page.goto('/reports')
    await page.getByRole('link', { name: 'Datasets (Excel)' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Datasets' })).toBeVisible()
    await expect(page.getByRole('button', { name: /D\.1 National Report/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('status')).toContainText('12 rows.')

    await page.getByLabel('Branch').selectOption(BRANCH)
    await expect(page).toHaveURL(new RegExp(`branchId=${BRANCH}`))
    await expect(page.getByRole('status')).toContainText('1 row.')

    await page.getByRole('button', { name: 'Download Excel' }).click()
    await expect.poll(() => exports).toEqual([`?branchId=${BRANCH}`])
  })

  test('E12_D2_TheBrokersDataset_IsChosen_AndItsRowsCounted', async ({ page }) => {
    await mockBackend(page, { me: { permissions: PERMISSIONS }, api: datasetsApi([]) })
    await signIn(page)

    await page.goto('/reports/datasets')
    await page.getByRole('button', { name: /D\.2 Brokers/ }).click()
    await expect(page).toHaveURL(/dataset=dataset-brokers/)
    await expect(page.getByRole('heading', { level: 2, name: 'Filters for D.2 Brokers' })).toBeVisible()
    await expect(page.getByRole('status')).toContainText(/5\s312 rows\./)
  })

  test('Datasets_WithoutDatasetExport_AreNotOffered', async ({ page }) => {
    await mockBackend(page, { me: { permissions: ['system.access', 'content.view', 'reports.view'] }, api: datasetsApi([]) })
    await signIn(page)

    await page.goto('/reports')
    await expect(page.getByRole('heading', { level: 1, name: 'Reports' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Datasets (Excel)' })).toHaveCount(0)
  })

  test('E12_D3_TheStatsPolicyDataset_TakesItsFourFilters_AndThePeriodNarrowsTheCount', async ({ page }) => {
    await mockBackend(page, { me: { permissions: PERMISSIONS }, api: datasetsApi([]) })
    await signIn(page)

    await page.goto('/reports/datasets?dataset=dataset-stats-policy')
    await expect(page.getByRole('heading', { level: 2, name: 'Filters for D.3 Stats / Policy' })).toBeVisible()
    await expect(page.getByLabel('Submitted to')).toBeVisible()
    await expect(page.getByLabel('Provider')).toBeVisible()
    await expect(page.getByRole('status')).toContainText(/20\s481 rows\./)

    await page.getByLabel('Submitted from').fill('2026-05-01')
    await expect(page).toHaveURL(/submittedFrom=2026-05-01/)
    await expect(page.getByRole('status')).toContainText(/1\s284 rows\./)
  })

  test('FR01_3_TheReportingLanding_ListsEachDatasetTheUserMayOpen_AndOpensTheChosenOne', async ({ page }) => {
    await mockBackend(page, { me: { permissions: PERMISSIONS, landingScreen: 'reporting' }, api: datasetsApi([]) })
    await signIn(page)

    await expect(page).toHaveURL(/\/reports$/)
    await expect(page.getByText('Reports appear here when your System Administrator gives your role access to them.')).toBeVisible()
    const datasets = page.getByRole('region', { name: 'Datasets' })
    await expect(datasets.getByRole('heading', { level: 3 })).toHaveText(['D.1 National Report', 'D.2 Brokers', 'D.3 Stats / Policy'])
    await datasets.getByRole('link', { name: 'Open dataset: D.2 Brokers' }).click()
    await expect(page).toHaveURL(/\/reports\/datasets\?dataset=dataset-brokers$/)
    await expect(page.getByRole('heading', { level: 2, name: 'Filters for D.2 Brokers' })).toBeVisible()
  })

  for (const theme of themes) {
    test(`ReportingLanding_HasNoAccessibilityViolations_${theme}`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await mockBackend(page, { me: { permissions: PERMISSIONS, landingScreen: 'reporting' }, api: datasetsApi([]) })
      await signIn(page)
      await expect(page.getByRole('region', { name: 'Datasets' }).getByRole('link')).toHaveCount(3)

      expect(await violations(page)).toEqual([])
    })
  }

  for (const theme of themes) {
    test(`Datasets_HasNoAccessibilityViolations_${theme}`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await mockBackend(page, { me: { permissions: PERMISSIONS }, api: datasetsApi([]) })
      await signIn(page)
      await page.goto('/reports/datasets?dataset=dataset-stats-policy&submittedFrom=2026-05-01&submittedTo=2026-10-31')
      await expect(page.getByRole('status')).toContainText(/1\s284 rows\./)

      expect(await violations(page)).toEqual([])
    })
  }
})

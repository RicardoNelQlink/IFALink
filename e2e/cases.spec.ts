import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

type CaseRow = {
  id: string
  caseNumber: string
  caseType: string
  status: string
  title: string
  policyId: null
  policyNumber: string | null
  clientSurname: string
  productProviderId: null
  providerName: string
  branchId: null
  branchName: string
  assigneeUserId: null
  assigneeName: string
  queueId: null
  queueName: null
  priority: string
  createdAt: string
  closedAsNtu: boolean
  dueDate: string | null
  slaBreached: boolean
  ntuReasonCategory: string | null
  ntuReasonText: null
  servicingTypeId: string | null
  servicingTypeName: string | null
  version: number
}


function row(index: number, caseType: string, status: string, priority: string): CaseRow {
  const id = `00000000-0000-4000-8000-000000000c${String(10 + index)}`
  return {
    id,
    caseNumber: `CS-26-${String(index).padStart(5, '0')}`,
    caseType,
    status,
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
    priority,
    createdAt: `2026-10-${String(10 + index)}T08:00:00Z`,
    closedAsNtu: false,
    dueDate: null,
    slaBreached: false,
    ntuReasonCategory: null,
    ntuReasonText: null,
    servicingTypeId: caseType === 'Servicing' ? '00000000-0000-4000-8000-000000000e51' : null,
    servicingTypeName: caseType === 'Servicing' ? 'Beneficiary change' : null,
    version: 1,
  }
}

const CASES: CaseRow[] = [
  row(1, 'NewBusiness', 'InProgress', 'Normal'),
  row(2, 'Servicing', 'NotYetStarted', 'High'),
  row(3, 'Servicing', 'Completed', 'Low'),
  row(4, 'Increase', 'InProgress', 'Normal'),
]

/** A small in-memory case list API for the mocked browser session: filters, sorts and two-row pages. */
const requested: string[] = []

function casesApi(): NonNullable<BackendOptions['api']> {
  return ({ method, path, search }) => {
    if (path.startsWith('/api/lookups/') && method === 'GET') {
      const roleType = new URLSearchParams(search).get('roleType')
      const staff = [
        { id: 'bc-1', code: 'SF0001', name: 'Sam Example', roleType: 'BrokerConsultant' },
        { id: 'ma-1', code: 'SF0002', name: 'Max Example', roleType: 'MarketingAssistant' },
      ]
      return { status: 200, body: { items: path === '/api/lookups/staff' ? staff.filter((item) => item.roleType === roleType) : [], nextCursor: null } }
    }
    if (path === '/api/cases' && method === 'GET') {
      const params = new URLSearchParams(search)
      let rows = CASES.filter((item) => (params.get('caseType') ?? item.caseType) === item.caseType)
      requested.push(path + '?' + search)
      const sort = params.get('sort') ?? '-created'
      const field = sort.replace(/^-/, '') === 'caseNumber' ? ('caseNumber' as const) : ('createdAt' as const)
      rows = [...rows].sort((a, b) => a[field].localeCompare(b[field]) * (sort.startsWith('-') ? -1 : 1))
      const start = Number(params.get('cursor') ?? '0')
      const page = rows.slice(start, start + 2)
      return { status: 200, body: { items: page, nextCursor: start + 2 < rows.length ? String(start + 2) : null } }
    }
    return undefined
  }
}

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

test.describe('case list', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, { api: casesApi() })
    await signIn(page)
  })

  test('Cases_FilterSortPageAndOpenRow_KeepsQueryAndOpensCase', async ({ page }) => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'All cases' })).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(3)

    await page.getByRole('button', { name: 'Load more' }).click()
    await expect(page.getByRole('row')).toHaveCount(5)

    await page.getByLabel('Type').selectOption('Servicing')
    await expect(page).toHaveURL(/caseType=Servicing/)
    await expect(page.getByRole('row')).toHaveCount(3)

    await page.getByLabel('Sort by').selectOption('caseNumber')
    await expect(page).toHaveURL(/sort=caseNumber/)
    await expect(page.getByRole('row').nth(1)).toContainText('CS-26-00002')

    await page.getByRole('link', { name: 'CS-26-00002' }).click()
    await expect(page).toHaveURL(new RegExp(`/cases/00000000-0000-4000-8000-000000000c12$`))
    await page.getByRole('button', { name: 'Back' }).click()

    await expect(page).toHaveURL(/caseType=Servicing/)
    await expect(page.getByLabel('Type')).toHaveValue('Servicing')
  })

  test('Cases_StaffFilters_SendParametersAndSurviveBack', async ({ page }) => {
    await page.goto('/cases')
    await expect(page.getByRole('row')).toHaveCount(3)
    // The staff filters are among the further filters (UX-05).
    await page.getByText('More filters').click()
    await page.getByLabel('Broker Consultant').selectOption({ label: 'Sam Example' })
    await expect(page).toHaveURL(/brokerConsultantStaffId=bc-1/)
    await page.getByLabel('Marketing Assistant').selectOption({ label: 'Max Example' })
    await expect(page).toHaveURL(/marketingAssistantStaffId=ma-1/)
    // The second choice sends its own request: wait for that one, which carries both filters.
    await expect.poll(() => requested.at(-1) ?? '').toContain('marketingAssistantStaffId=ma-1')
    expect(requested.at(-1)).toContain('brokerConsultantStaffId=bc-1')

    await page.getByRole('link', { name: 'CS-26-00004' }).click()
    await page.getByRole('button', { name: 'Back' }).click()
    // Applied further filters keep "More filters" open, with their count.
    await expect(page.getByText('More filters (2 applied)')).toBeVisible()
    await expect(page.getByLabel('Broker Consultant')).toHaveValue('bc-1')
    await expect(page.getByLabel('Marketing Assistant')).toHaveValue('ma-1')
  })

  test('UX05_Cases_OnAPhone_TheResultsStartWithinTheFirstScreen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/cases')
    await expect(page.getByRole('row')).toHaveCount(3)

    const table = await page.getByRole('table', { name: 'Cases' }).boundingBox()
    expect(table?.y ?? Number.POSITIVE_INFINITY).toBeLessThan(844)
    await expect(page.getByLabel('Type')).toBeVisible()
    await expect(page.getByLabel('Provider')).toBeHidden()
  })

  for (const theme of themes) {
    test(`Cases_${theme}_HasNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto('/cases')
      await expect(page.getByRole('row')).toHaveCount(3)
      expect(await violations(page)).toEqual([])
    })
  }
})

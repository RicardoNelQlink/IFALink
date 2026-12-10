import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

/**
 * The loading state of the main lists has the shape of the list that replaces it (IFALink-qe02): while the list is read,
 * the table's own header with the real column labels and placeholder rows stand in its place, so nothing moves when the
 * rows arrive. Each list's response is held until the placeholder has been seen, then released.
 */

const PLACEHOLDER_ROWS = 8

function caseRow(index: number) {
  return {
    id: `00000000-0000-4000-8000-000000000c${String(10 + index)}`,
    caseNumber: `CS-26-${String(index).padStart(5, '0')}`,
    caseType: 'NewBusiness',
    status: 'InProgress',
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
    priority: 'Normal',
    createdAt: `2026-10-${String(10 + index)}T08:00:00Z`,
    closedAsNtu: false,
    dueDate: null,
    slaBreached: false,
    ntuReasonCategory: null,
    ntuReasonText: null,
    servicingTypeId: null,
    servicingTypeName: null,
    version: 1,
  }
}

function taskRow(index: number) {
  return {
    id: `00000000-0000-4000-8000-000000000d${String(10 + index)}`,
    taskNumber: `T-26-${String(index).padStart(5, '0')}`,
    title: `Task ${String(index)}`,
    caseId: '00000000-0000-4000-8000-000000000c11',
    caseNumber: 'CS-26-00001',
    caseType: 'NewBusiness',
    status: 'InProgress',
    priority: 'Medium',
    isMandatory: false,
    dueDate: '2026-10-30',
    dueState: 'Upcoming',
    slaActivatedAt: '2026-10-20T08:00:00Z',
    assigneeUserId: null,
    holderName: null,
    createdAt: '2026-10-20T08:00:00Z',
    version: 1,
    startedAt: '2026-10-20T08:00:00Z',
    providerName: 'Example Life',
    clientSurname: 'Smit',
    slaBusinessDays: 5,
  }
}

function policyRow(index: number) {
  return {
    id: `00000000-0000-4000-8000-000000000e${String(10 + index)}`,
    policyId: index,
    policyIdDisplay: String(index).padStart(6, '0'),
    policyNumber: null,
    policyOwnerInitials: 'A',
    policyOwnerSurname: 'Example',
    lifeAssuredInitials: null,
    lifeAssuredSurname: null,
    legacyReference: null,
    branchId: null,
    brokerageId: null,
    brokerId: null,
    productProviderId: null,
    productId: null,
    status: 'Outstanding',
    dateSubmitted: '2026-10-01',
    dateAccepted: null,
    monthlyPremium: 1234.5,
    annualPremium: null,
  }
}

function brokerRow(index: number) {
  return {
    id: `00000000-0000-4000-8000-000000000b${String(10 + index)}`,
    code: `BRK${String(index).padStart(6, '0')}`,
    displayName: `Sam Example${String(index)}`,
    firstNames: 'Sam',
    surname: `Example${String(index)}`,
    membershipNumber: `MEM${String(index).padStart(4, '0')}`,
    brokerage: { id: 'bk1', code: 'BK1', name: 'Example Brokers' },
    branch: { id: 'b1', code: 'B1', name: 'Example Branch' },
    status: 'Active',
    isActive: true,
  }
}

const INDEXES = Array.from({ length: PLACEHOLDER_ROWS }, (_, index) => index + 1)

/** A list screen, the endpoint that fills it, its column labels as the data state shows them, and the first row's link. */
interface ListCase {
  name: string
  screen: string
  endpoint: string
  permissions?: string[]
  labels: string[]
  firstRowLink: string
  page: unknown
}

const LISTS: ListCase[] = [
  {
    name: 'Cases',
    screen: '/cases',
    endpoint: '/api/cases',
    labels: ['Case', 'Type', 'Client / policy', 'Provider', 'Branch', 'Assigned to', 'Status', 'Priority', 'Due', 'SLA', 'Created'],
    firstRowLink: 'CS-26-00001',
    page: { items: INDEXES.map(caseRow), nextCursor: null },
  },
  {
    name: 'Tasks',
    screen: '/tasks',
    endpoint: '/api/tasks',
    permissions: ['system.access', 'content.view', 'task.execute'],
    labels: ['Select', 'Task', 'Client', 'Provider', 'Priority', 'Status', 'Due', 'SLA', 'Actions'],
    firstRowLink: 'Task 1',
    page: { items: INDEXES.map(taskRow), nextCursor: null, counts: { mine: PLACEHOLDER_ROWS, team: PLACEHOLDER_ROWS } },
  },
  {
    name: 'Policies',
    screen: '/policies',
    endpoint: '/api/policies',
    labels: ['Policy ID', 'Policy number', 'Policy owner / life assured', 'Provider and product', 'Broker', 'Monthly premium', 'Annual premium', 'Date submitted', 'Status'],
    firstRowLink: '000001',
    page: { items: INDEXES.map(policyRow), nextCursor: null, totalCount: PLACEHOLDER_ROWS },
  },
  {
    name: 'Brokers',
    screen: '/brokers',
    endpoint: '/api/brokers',
    labels: ['Broker', 'Code', 'Membership number', 'Brokerage', 'Branch', 'Status'],
    firstRowLink: 'Sam Example1',
    page: { items: INDEXES.map(brokerRow), nextCursor: null },
  },
]

/** Answers the list endpoint with its page and every lookup with an empty page. */
function listApi(list: ListCase): NonNullable<BackendOptions['api']> {
  return ({ method, path }) => {
    if (method !== 'GET') {
      return undefined
    }
    if (path.startsWith('/api/lookups/')) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === '/api/policies/capture-fields') {
      return { status: 200, body: [] }
    }
    if (path === list.endpoint) {
      return { status: 200, body: list.page }
    }
    return undefined
  }
}

/**
 * Holds every request to the list endpoint until the returned function is called, then lets it through to the mocked
 * backend. mockBackend routes on the browser context; a route on the page takes precedence over a context route, so this
 * handler sees the request first, and `route.fallback()` hands it on to the context's handler, which answers it.
 */
async function holdList(page: Page, endpoint: string): Promise<() => void> {
  let release: () => void = () => undefined
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    (url) => url.pathname === endpoint,
    async (route) => {
      await released
      await route.fallback()
    },
  )
  return release
}

interface LayoutShiftEntry extends PerformanceEntry {
  value: number
  hadRecentInput: boolean
}

interface LayoutShiftWindow {
  ifalinkLayoutShift: number
  ifalinkLayoutShiftObserver: PerformanceObserver
}

/** Sums the layout shifts not caused by input, from the start of each document, in a buffered observer. */
async function measureLayoutShift(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const target = window as unknown as LayoutShiftWindow
    target.ifalinkLayoutShift = 0
    const add = (entries: PerformanceEntryList): void => {
      for (const entry of entries as LayoutShiftEntry[]) {
        if (!entry.hadRecentInput) {
          target.ifalinkLayoutShift += entry.value
        }
      }
    }
    target.ifalinkLayoutShiftObserver = new PerformanceObserver((entries) => {
      add(entries.getEntries())
    })
    target.ifalinkLayoutShiftObserver.observe({ type: 'layout-shift', buffered: true })
  })
}

/** The cumulative layout shift so far, after two frames and with the observer's pending entries taken. */
async function layoutShift(page: Page): Promise<number> {
  return page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          resolve()
        })
      })
    })
    const target = window as unknown as LayoutShiftWindow
    for (const entry of target.ifalinkLayoutShiftObserver.takeRecords() as LayoutShiftEntry[]) {
      if (!entry.hadRecentInput) {
        target.ifalinkLayoutShift += entry.value
      }
    }
    return target.ifalinkLayoutShift
  })
}

/** The placeholder table of the loading state: hidden from assistive technology, so found by its markup, not its role. */
function placeholderTable(page: Page) {
  return page.locator('[role="status"][aria-busy="true"] table[aria-hidden="true"]')
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('IFALink-qe02 list loading placeholders', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  for (const list of LISTS) {
    test(`LoadingPlaceholders_${list.name}_ShowsTheTableShapeAndNothingMovesWhenTheRowsArrive`, async ({ page }) => {
      await mockBackend(page, { api: listApi(list), ...(list.permissions === undefined ? {} : { me: { permissions: list.permissions } }) })
      await signIn(page)
      const release = await holdList(page, list.endpoint)
      await measureLayoutShift(page)

      await page.goto(list.screen)

      const placeholder = placeholderTable(page)
      await expect(placeholder).toBeVisible()
      await expect(placeholder.locator('thead th')).toHaveText(list.labels)
      await expect(placeholder.locator('tbody tr')).toHaveCount(PLACEHOLDER_ROWS)
      await expect(placeholder.locator('button, a, input, select, textarea, [tabindex]')).toHaveCount(0)
      await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toHaveAttribute('aria-busy', 'true')
      const placeholderHeader = await placeholder.locator('thead').boundingBox()
      const placeholderRow = await placeholder.locator('tbody tr').first().boundingBox()

      release()

      await expect(page.getByRole('link', { name: list.firstRowLink, exact: true })).toBeVisible()
      await expect(placeholder).toHaveCount(0)
      expect(await layoutShift(page)).toBeLessThan(0.02)
      // The header row stays where it was, and a placeholder row is the height of a data row.
      const dataHeader = await page.locator('table:not([aria-hidden]) thead').boundingBox()
      const dataRow = await page.locator('table:not([aria-hidden]) tbody tr:not(.data-table__group)').first().boundingBox()
      expect(Math.abs((dataHeader?.y ?? 0) - (placeholderHeader?.y ?? Number.NaN))).toBeLessThanOrEqual(1)
      expect(Math.abs((dataHeader?.height ?? 0) - (placeholderHeader?.height ?? Number.NaN))).toBeLessThanOrEqual(1)
      expect(Math.abs((dataRow?.height ?? 0) - (placeholderRow?.height ?? Number.NaN))).toBeLessThanOrEqual(1)
    })
  }

  for (const theme of ['light', 'dark'] as const) {
    test(`LoadingPlaceholders_Cases_${theme}_LoadingStateHasNoAxeViolations`, async ({ page }) => {
      const cases = LISTS[0]
      if (cases === undefined) {
        throw new Error('The case list is the first list.')
      }
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await mockBackend(page, { api: listApi(cases) })
      await signIn(page)
      const release = await holdList(page, cases.endpoint)

      await page.goto(cases.screen)

      await expect(placeholderTable(page).locator('thead th')).toHaveText(cases.labels)
      expect(await violations(page)).toEqual([])

      release()
      await expect(page.getByRole('link', { name: cases.firstRowLink, exact: true })).toBeVisible()
    })
  }
})

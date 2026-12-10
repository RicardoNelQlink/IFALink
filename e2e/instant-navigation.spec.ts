import { expect, test, type Page } from '@playwright/test'
import { meView, mockBackend, signIn, type BackendOptions, type MeOptions } from './support/backend'

/**
 * Instant navigation (IFALink-qe01, ADR-0064): a list opened again shows its last first page while it is read again, and
 * never another user's or another tenant's. Each list's response is held until the screen has been checked, then released.
 */

const CASE_ID = '00000000-0000-4000-8000-000000000c21'
const CASE_NUMBER = 'CS-26-00021'

function caseRow(clientSurname: string) {
  return {
    id: CASE_ID,
    caseNumber: CASE_NUMBER,
    caseType: 'Servicing',
    status: 'InProgress',
    title: 'Example servicing request',
    policyId: null,
    policyNumber: null,
    clientSurname,
    productProviderId: null,
    providerName: 'Example Provider',
    branchId: null,
    branchName: 'Example Branch',
    assigneeUserId: null,
    assigneeName: 'Ada Example',
    priority: 'Normal',
    createdAt: '2026-10-20T08:00:00Z',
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

const CASE_VIEW = {
  id: CASE_ID,
  caseNumber: CASE_NUMBER,
  caseType: 'Servicing',
  title: 'Example servicing request',
  description: null,
  status: 'InProgress',
  closedAsNtu: false,
  policyId: null,
  brokerId: null,
  productProviderId: null,
  productId: null,
  assigneeUserId: null,
  queueId: null,
  priority: 'Normal',
  completedAt: null,
  createdAt: '2026-10-20T08:00:00Z',
  createdByUserId: '00000000-0000-4000-8000-0000000000a9',
  lastUpdatedAt: '2026-10-21T08:00:00Z',
  lastUpdatedByUserId: '00000000-0000-4000-8000-0000000000a9',
  version: 1,
  policyIdText: null,
  policyNumber: null,
  clientName: 'A Example',
  brokerName: 'Example Brokers',
  branchId: null,
  branchName: 'Example Branch',
  brokerConsultantStaffId: null,
  brokerConsultantName: null,
  marketingAssistantStaffId: null,
  marketingAssistantName: null,
  assigneeName: null,
  queueName: null,
  createdByName: 'Ada Example',
  dueSummary: { openTasks: 0, nextDueDate: null, overdueTasks: 0 },
  ntuReasonCategory: null,
  ntuReasonText: null,
  servicingTypeId: null,
  servicingTypeName: null,
  caseSlaBusinessDays: null,
  caseDueDate: null,
  caseSlaStartedAt: null,
  caseSlaPausedAt: null,
  isCaseSlaBreached: false,
  cancellationReason: null,
  cancelledAt: null,
  cancelledByUserId: null,
  cancelledByName: null,
}

/** The case list with one row, whose client is what `client` gives now, and the case it opens. */
function caseApi(client: () => string): NonNullable<BackendOptions['api']> {
  return ({ method, path, body }) => {
    if (path === '/api/cases' && method === 'GET') {
      return { status: 200, body: { items: [caseRow(client())], nextCursor: null } }
    }
    if (path === `/api/cases/${CASE_ID}` && method === 'GET') {
      return { status: 200, body: CASE_VIEW }
    }
    if (path === `/api/cases/${CASE_ID}/tasks`) {
      return { status: 200, body: [] }
    }
    if (path === `/api/cases/${CASE_ID}/tab-counts`) {
      return { status: 200, body: { documents: 0, comments: 0, history: 0 } }
    }
    if (path === `/api/cases/${CASE_ID}/comments` && method === 'POST') {
      return {
        status: 201,
        body: { id: '00000000-0000-4000-8000-000000000a01', caseId: CASE_ID, commentText: (body as { commentText: string }).commentText, createdByUserId: CASE_VIEW.createdByUserId, createdByName: 'Ada Example', createdAt: '2026-10-27T08:00:00Z' },
      }
    }
    if (method === 'GET' && (path === `/api/cases/${CASE_ID}/comments` || path.startsWith('/api/lookups/') || path === '/api/brokers')) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    return undefined
  }
}

/**
 * Holds every request to the case list until the returned function is called, then lets it through to the mocked backend
 * (a route on the page takes precedence over the context's).
 */
async function holdCases(page: Page): Promise<() => void> {
  let release: () => void = () => undefined
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(
    (url) => url.pathname === '/api/cases',
    async (route) => {
      await released
      await route.fallback()
    },
  )
  return release
}

/** The table of the loading state, hidden from assistive technology. */
function placeholderTable(page: Page) {
  return page.locator('[role="status"][aria-busy="true"] table[aria-hidden="true"]')
}

function caseTable(page: Page) {
  return page.getByRole('table', { name: 'Cases' })
}

interface WatchedWindow {
  ifalinkSeen: boolean
}

/** Notes from now on whether the text is ever added to the document, however briefly; returns whether it was. */
async function watchForText(page: Page, text: string): Promise<() => Promise<boolean>> {
  await page.evaluate((watched) => {
    const target = window as unknown as WatchedWindow
    target.ifalinkSeen = false
    new MutationObserver((records) => {
      const added = records.flatMap((record) => (record.type === 'characterData' ? [record.target] : [...record.addedNodes]))
      target.ifalinkSeen ||= added.some((node) => node.textContent?.includes(watched) === true)
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  }, text)
  return () => page.evaluate(() => (window as unknown as WatchedWindow).ifalinkSeen)
}

test.describe('IFALink-qe01 instant navigation', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('CaseList_OpenACaseAndGoBack_ShowsTheRowsAtOnceThenTheRefreshedAnswer', async ({ page }) => {
    let client = 'Oldname'
    await mockBackend(page, { api: caseApi(() => client) })
    await signIn(page)
    await page.goto('/cases')
    await expect(caseTable(page)).toContainText('Oldname')
    await page.getByRole('link', { name: CASE_NUMBER }).click()
    await expect(page.getByRole('heading', { level: 1, name: new RegExp(CASE_NUMBER) })).toBeVisible()
    client = 'Newname'
    const release = await holdCases(page)

    await page.goBack()

    await expect(caseTable(page)).toContainText('Oldname')
    await expect(caseTable(page)).toHaveAttribute('aria-busy', 'true')
    await expect(placeholderTable(page)).toHaveCount(0)

    release()

    await expect(caseTable(page)).toContainText('Newname')
    await expect(caseTable(page)).not.toContainText('Oldname')
  })

  test('CaseList_AfterChangingACase_GoingBackReadsAfresh', async ({ page }) => {
    let client = 'Oldname'
    await mockBackend(page, { api: caseApi(() => client), me: { permissions: ['system.access', 'content.view', 'case.update'] } })
    await signIn(page)
    await page.goto('/cases')
    await page.getByRole('link', { name: CASE_NUMBER }).click()
    await page.getByRole('tab', { name: 'Comments' }).click()
    await page.getByLabel('Add a comment').fill('Called the client.')
    await page.getByRole('button', { name: 'Add comment' }).click()
    await expect(page.getByLabel('Add a comment')).toHaveValue('')
    client = 'Newname'
    const release = await holdCases(page)
    const oldRowSeen = await watchForText(page, 'Oldname')

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()

    await expect(placeholderTable(page)).toBeVisible()
    release()
    await expect(caseTable(page)).toContainText('Newname')
    expect(await oldRowSeen()).toBe(false)
  })

  test('CaseList_AfterSignOutAndSignInAsAnotherUser_ShowsTheLoadingState', async ({ page }) => {
    let user: MeOptions & { userId: string } = { userId: '00000000-0000-4000-8000-000000000001', displayName: 'Ada Example' }
    await mockBackend(page, { api: caseApi(() => `Clientof${user.displayName?.split(' ')[0] ?? ''}`), meHandler: () => ({ status: 200, body: { ...meView(user), userId: user.userId } }) })
    await signIn(page)
    const menu = page.getByRole('navigation', { name: 'Main' })
    await menu.getByRole('link', { name: 'Cases' }).click()
    await expect(caseTable(page)).toContainText('ClientofAda')

    await page.getByRole('banner').getByRole('button', { name: /account/i }).click()
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/sign-in$/)
    user = { userId: '00000000-0000-4000-8000-000000000002', displayName: 'Bea Example' }
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('banner').getByRole('button', { name: /account/i }).waitFor()
    const release = await holdCases(page)
    const otherUsersRowSeen = await watchForText(page, 'ClientofAda')
    await menu.getByRole('link', { name: 'Cases' }).click()

    await expect(placeholderTable(page)).toBeVisible()
    release()
    await expect(caseTable(page)).toContainText('ClientofBea')
    expect(await otherUsersRowSeen()).toBe(false)
  })

  test('CaseList_SuperUserViewsTwoTenantsOneAfterTheOther_NeverShowsTheFirstTenantsRows', async ({ page }) => {
    const tenants = ['Alpha', 'Beta'].map((name, index) => ({
      id: `00000000-0000-4000-8000-0000000000d${String(index + 1)}`,
      code: name.toUpperCase(),
      name: `${name} Brokers`,
      hostname: `${name.toLowerCase()}.example.org`,
      status: 'Active',
      timeZone: 'Africa/Johannesburg',
      createdAt: '2026-10-01T08:00:00Z',
    }))
    let viewed: (typeof tenants)[number] | undefined
    const cases = caseApi(() => `Clientof${viewed?.code ?? 'nobody'}`)
    await mockBackend(page, {
      meHandler: () =>
        viewed === undefined
          ? { status: 403, body: { status: 403, code: 'permission.not-granted', title: 'You do not have permission to do this.', correlationId: 'e2e-correlation' } }
          : {
              status: 200,
              body: {
                ...meView({ displayName: '', email: '', permissions: ['content.view', 'system.access'] }),
                roles: [],
                isCrossTenant: true,
                crossTenant: { selectionId: `selection-${viewed.code}`, tenantId: viewed.id, tenantCode: viewed.code, tenantName: viewed.name, expiresAt: new Date(Date.now() + 60 * 60_000).toISOString() },
              },
            },
      api: (request) => {
        if (request.path === '/api/platform/me') {
          return { status: 200, body: { userId: '00000000-0000-4000-8000-0000000000e1', permissions: ['tenant.manage'], isPlatformUser: true, landingScreen: 'platform' } }
        }
        if (request.path === '/api/platform/tenants') {
          return { status: 200, body: { items: tenants } }
        }
        if (request.path.startsWith('/api/platform/context/')) {
          viewed = tenants.find((tenant) => request.path.endsWith(tenant.id))
          return { status: 200, body: viewed }
        }
        if (request.path === '/api/platform/tenant-selection/end') {
          viewed = undefined
          return { status: 204 }
        }
        return cases(request)
      },
    })
    async function view(name: string): Promise<void> {
      await page.getByRole('button', { name: `View tenant: ${name}, read-only` }).click()
      await page.getByRole('dialog').getByRole('textbox').fill('Support ticket SUP-1234')
      await page.getByRole('dialog').getByRole('button', { name: 'View tenant' }).click()
      await expect(page.getByRole('region', { name: 'Tenant view' })).toContainText(name)
    }
    const casesLink = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' })
    await signIn(page, '/platform')
    await view('Alpha Brokers')
    await casesLink.click()
    await expect(caseTable(page)).toContainText('ClientofALPHA')
    await page.getByRole('region', { name: 'Tenant view' }).getByRole('button', { name: 'End view' }).click()
    await expect(page).toHaveURL(/\/platform$/)

    // Viewing a tenant opens its first screen, Cases, at once: the second tenant's read is held and the first tenant's rows
    // watched for from before the view starts, so the whole switch is covered.
    const release = await holdCases(page)
    const firstTenantsRowSeen = await watchForText(page, 'ClientofALPHA')
    await view('Beta Brokers')
    await casesLink.click()

    await expect(placeholderTable(page)).toBeVisible()
    release()
    await expect(caseTable(page)).toContainText('ClientofBETA')
    expect(await firstTenantsRowSeen()).toBe(false)
  })

  test('MenuLink_Hovered_DownloadsTheScreensCodeOnly_AndAFailedDownloadDoesNotStopTheNavigation', async ({ page }) => {
    const record = await mockBackend(page, { api: caseApi(() => 'Example') })
    await signIn(page)
    await page.waitForLoadState('networkidle')
    let downloads = 0
    await page.route(/\/assets\/BrokerSearchView-[^/]+\.js$/, async (route) => {
      downloads += 1
      await (downloads === 1 ? route.abort() : route.fallback())
    })
    const link = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Brokers' })

    await link.hover()

    await expect.poll(() => downloads).toBe(1)
    expect(record.apiRequests.filter((request) => request.url.startsWith('/api/brokers'))).toEqual([])

    await link.click()

    await expect(page.getByRole('heading', { level: 1, name: 'Brokers' })).toBeVisible()
  })
})

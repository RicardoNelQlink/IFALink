import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

/**
 * IFALink-qe04 (ADR-0065): lists update from the notifications the hub already pushes, and an open case notices another
 * user's change. The hub is mocked at the network layer: its negotiation, the JSON protocol handshake, and the messages the
 * test pushes. No real hub or API is called; every identifier is an obviously fake GUID.
 */

/** The SignalR record separator that ends every JSON hub message. */
const RS = '\u001e'

const CASE_A_ID = '00000000-0000-4000-8000-000000000c11'
const CASE_B_ID = '00000000-0000-4000-8000-000000000c12'
const DETAIL_CASE_ID = '00000000-0000-4000-8000-000000000c21'
const OTHER_USER_ID = '00000000-0000-4000-8000-0000000000a9'

interface MockHub {
  /** Pushes `NotificationReceived` with the notification, once the page's connection is open. */
  push: (notification: unknown) => Promise<void>
}

async function mockHub(page: Page): Promise<MockHub> {
  let socket: WebSocketRoute | null = null
  let opened: () => void = () => undefined
  const connected = new Promise<void>((resolve) => {
    opened = resolve
  })
  await page.route('**/hubs/notifications/negotiate**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        negotiateVersion: 1,
        connectionId: 'e2e-connection',
        connectionToken: 'e2e-connection-token',
        availableTransports: [{ transport: 'WebSockets', transferFormats: ['Text', 'Binary'] }],
      }),
    }),
  )
  await page.routeWebSocket(/\/hubs\/notifications/, (ws) => {
    ws.onMessage((message) => {
      const text = typeof message === 'string' ? message : message.toString('utf8')
      if (text.includes('"protocol"')) {
        // The handshake answer: an empty object means the protocol was accepted.
        ws.send(`{}${RS}`)
        socket = ws
        opened()
      } else if (text.includes('"type":6')) {
        ws.send(`{"type":6}${RS}`)
      }
    })
  })
  return {
    push: async (notification) => {
      await connected
      socket?.send(`${JSON.stringify({ type: 1, target: 'NotificationReceived', arguments: [notification] })}${RS}`)
    },
  }
}

function notification(type: string, linkEntityType: string, linkEntityId: string) {
  return {
    id: '00000000-0000-4000-8000-0000000b0001',
    type,
    title: 'Case assigned to you',
    body: 'A case was assigned to you.',
    linkEntityType,
    linkEntityId,
    createdAt: '2026-11-04T08:00:00Z',
    readAt: null,
    clearedAt: null,
  }
}

function caseRow(id: string, caseNumber: string) {
  return {
    id,
    caseNumber,
    caseType: 'Servicing',
    status: 'InProgress',
    title: 'Example servicing request',
    policyId: null,
    policyNumber: null,
    clientSurname: 'Example',
    productProviderId: null,
    providerName: 'Example Provider',
    branchId: null,
    branchName: 'Example Branch',
    assigneeUserId: OTHER_USER_ID,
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

interface DetailState {
  version: number
  description: string
  lastUpdatedByUserId: string
}

function caseView(state: DetailState) {
  return {
    id: DETAIL_CASE_ID,
    caseNumber: 'CS-26-00021',
    caseType: 'Servicing',
    title: 'Example servicing request',
    description: state.description,
    status: 'InProgress',
    closedAsNtu: false,
    policyId: null,
    brokerId: null,
    productProviderId: null,
    productId: null,
    assigneeUserId: OTHER_USER_ID,
    priority: 'Normal',
    completedAt: null,
    createdAt: '2026-10-20T08:00:00Z',
    createdByUserId: OTHER_USER_ID,
    lastUpdatedAt: '2026-11-04T08:00:00Z',
    lastUpdatedByUserId: state.lastUpdatedByUserId,
    version: state.version,
    policyIdText: 'POL-0001',
    policyNumber: 'P-0001',
    clientName: 'A Example',
    brokerName: 'Example Brokers',
    branchId: null,
    branchName: 'Example Branch',
    brokerConsultantStaffId: null,
    brokerConsultantName: 'Sam Example',
    initiatedByStaffId: null,
    initiatedByName: 'Cindy Example',
    marketingAssistantStaffId: null,
    marketingAssistantName: 'Max Example',
    assigneeName: 'Bea Example',
    createdByName: 'Bea Example',
    dueSummary: { openTasks: 0, nextDueDate: null, overdueTasks: 0 },
    ntuReasonCategory: null,
    ntuReasonText: null,
    servicingTypeId: null,
    servicingTypeName: null,
    membershipOutcome: null,
    legacyHolder: null,
    onLegalHold: false,
    membershipNumber: null,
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
}

const NEWEST_ENTRY = {
  id: '00000000-0000-4000-8000-000000000b09',
  occurredAt: '2026-11-04T08:00:00Z',
  actorUserId: OTHER_USER_ID,
  actorName: 'Bea Example',
  isCrossTenant: false,
  entityType: 'CaseRecord',
  entityId: DETAIL_CASE_ID,
  action: 'Updated',
  beforeValues: JSON.stringify({ Description: 'Waiting on the client' }),
  afterValues: JSON.stringify({ Description: 'Client replied' }),
  reason: null,
}

function commonApi(method: string, path: string) {
  if (path.startsWith('/api/lookups/') || (path === '/api/notifications' && method === 'GET')) {
    return { status: 200, body: { items: [], nextCursor: null } }
  }
  return undefined
}

test.describe('live list updates (IFALink-qe04)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('IFALink_qe04_CaseList_AssignmentNotification_MakesTheRowAppearHighlighted_ThenTheHighlightFades', async ({ page }) => {
    let assigned = false
    const api: NonNullable<BackendOptions['api']> = ({ method, path }) => {
      if (path === '/api/cases' && method === 'GET') {
        const rows = assigned ? [caseRow(CASE_B_ID, 'SV-26-00002'), caseRow(CASE_A_ID, 'NB-26-00001')] : [caseRow(CASE_A_ID, 'NB-26-00001')]
        return { status: 200, body: { items: rows, nextCursor: null } }
      }
      return commonApi(method, path)
    }
    const record = await mockBackend(page, { me: { permissions: ['system.access', 'content.view'] }, api })
    const hub = await mockHub(page)
    const notificationReads = (): number => record.apiRequests.filter((request) => request.url.startsWith('/api/notifications')).length
    await signIn(page)
    await page.goto('/cases')
    await expect(page.getByRole('link', { name: 'NB-26-00001' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'SV-26-00002' })).toHaveCount(0)

    assigned = true
    const before = notificationReads()
    await hub.push(notification('CaseAssigned', 'Case', CASE_B_ID))

    // The push reached the page: the notification list is read again, as it is today (ADR-0022).
    await expect.poll(notificationReads).toBeGreaterThan(before)

    await expect(page.getByRole('link', { name: 'SV-26-00002' })).toBeVisible()
    const highlighted = page.locator('tbody tr[data-live-highlight]')
    await expect(highlighted).toHaveCount(1)
    await expect(highlighted).toContainText('SV-26-00002')
    await expect(page.getByTestId('live-announcement')).not.toHaveText('')
    await expect(highlighted).toHaveCount(0, { timeout: 5000 })
    await expect(page.getByRole('link', { name: 'SV-26-00002' })).toBeVisible()
  })
})

test.describe('an open case notices another user\'s change (IFALink-qe04)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('IFALink_qe04_CaseDetail_NewerVersionByAnotherUser_ShowsTheNotice_AndKeepsTypedText', async ({ page }) => {
    const state: DetailState = { version: 1, description: 'Waiting on the client', lastUpdatedByUserId: OTHER_USER_ID }
    const api: NonNullable<BackendOptions['api']> = ({ method, path }) => {
      if (path === `/api/cases/${DETAIL_CASE_ID}` && method === 'GET') {
        return { status: 200, body: caseView(state) }
      }
      if (path === `/api/cases/${DETAIL_CASE_ID}/history` && method === 'GET') {
        return { status: 200, body: { items: [NEWEST_ENTRY], nextCursor: null } }
      }
      if (path === `/api/cases/${DETAIL_CASE_ID}/tasks`) {
        return { status: 200, body: [] }
      }
      if ((path === `/api/cases/${DETAIL_CASE_ID}/comments` || path === `/api/cases/${DETAIL_CASE_ID}/documents`) && method === 'GET') {
        return { status: 200, body: { items: [], nextCursor: null } }
      }
      if (path === `/api/cases/${DETAIL_CASE_ID}/tab-counts`) {
        return { status: 200, body: { documents: 0, comments: 0, history: 1 } }
      }
      return commonApi(method, path)
    }
    await page.clock.install()
    await mockBackend(page, { me: { permissions: ['system.access', 'content.view', 'case.update', 'task.execute', 'audit.view'] }, api })
    await mockHub(page)
    await signIn(page)
    await page.goto(`/cases/${DETAIL_CASE_ID}?tab=comments`)
    await expect(page.getByRole('heading', { level: 1, name: 'CS-26-00021: Example servicing request' })).toBeVisible()
    await expect(page.getByText('Waiting on the client')).toBeVisible()
    const comment = page.getByLabel('Add a comment')
    await comment.fill('Draft note for the client file')

    state.version = 2
    state.description = 'Client replied'
    await page.clock.fastForward(61_000)

    await expect(page.getByText('Updated by Bea Example just now')).toBeVisible()
    const showChanges = page.getByRole('button', { name: 'Show changes' })
    await expect(showChanges).toBeVisible()
    // Nothing on screen changes until the user chooses, and what they typed stays.
    await expect(page.getByText('Waiting on the client')).toBeVisible()
    await expect(comment).toHaveValue('Draft note for the client file')
    const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(scan.violations).toEqual([])

    await showChanges.click()

    await expect(comment).toHaveValue('Draft note for the client file')
  })
})

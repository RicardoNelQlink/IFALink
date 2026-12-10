import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { FAKE_OBJECT_ID, mockBackend, signIn, type BackendOptions } from './support/backend'

const CASE_ID = '00000000-0000-4000-8000-000000000c21'
const USER_ID = '00000000-0000-4000-8000-0000000000a9'
const CANDIDATE_ID = '00000000-0000-4000-8000-0000000000a7'

interface DetailState {
  assigneeUserId: string | null
  version: number
  caseType: string
  ntuReasonCategory: string | null
  comments: { id: string; caseId: string; commentText: string; createdByUserId: string; createdByName: string; createdAt: string }[]
  history: Record<string, unknown>[]
  posts: { path: string; body: unknown }[]
}

function freshState(): DetailState {
  return {
    assigneeUserId: USER_ID,
    version: 1,
    caseType: 'Servicing',
    ntuReasonCategory: null,
    comments: [{ id: '00000000-0000-4000-8000-000000000a01', caseId: CASE_ID, commentText: 'Client prefers to be contacted after four.', createdByUserId: USER_ID, createdByName: 'Ada Example', createdAt: '2026-10-20T13:42:00Z' }],
    history: [
      { id: '00000000-0000-4000-8000-000000000b00', occurredAt: '2026-10-21T08:00:00Z', actorUserId: USER_ID, actorName: 'Ada Example', isCrossTenant: false, entityType: 'CaseRecord', entityId: CASE_ID, action: 'Updated', beforeValues: JSON.stringify({ Priority: 'Low' }), afterValues: JSON.stringify({ Priority: 'Normal' }), reason: null },
    ],
    posts: [],
  }
}

function historyEvent(id: string, entityType: string, afterValues: Record<string, unknown>) {
  return { id, occurredAt: '2026-10-22T08:00:00Z', actorUserId: USER_ID, actorName: 'Ada Example', isCrossTenant: false, entityType, entityId: CASE_ID, action: 'Created', beforeValues: null, afterValues: JSON.stringify(afterValues), reason: null }
}

function caseView(state: DetailState) {
  return {
    id: CASE_ID,
    caseNumber: 'CS-26-00021',
    caseType: state.caseType,
    title: 'Example servicing request',
    description: null,
    status: state.ntuReasonCategory === null ? 'InProgress' : 'Completed',
    closedAsNtu: state.ntuReasonCategory !== null,
    policyId: null,
    brokerId: null,
    productProviderId: null,
    productId: null,
    assigneeUserId: state.assigneeUserId,
    queueId: null,
    priority: 'Normal',
    completedAt: null,
    createdAt: '2026-10-20T08:00:00Z',
    createdByUserId: USER_ID,
    lastUpdatedAt: '2026-10-21T08:00:00Z',
    lastUpdatedByUserId: USER_ID,
    version: state.version,
    policyIdText: 'POL-0001',
    policyNumber: 'P-0001',
    clientName: 'A Example',
    brokerName: 'Example Brokers',
    branchId: null,
    branchName: 'Example Branch',
    brokerConsultantStaffId: null,
    brokerConsultantName: 'Sam Example',
    marketingAssistantStaffId: null,
    marketingAssistantName: 'Max Example',
    assigneeName: state.assigneeUserId === null ? null : state.assigneeUserId === USER_ID ? 'Ada Example' : 'Sam Example',
    queueName: null,
    createdByName: 'Ada Example',
    dueSummary: { openTasks: 2, nextDueDate: '2099-01-05', overdueTasks: 0 },
    ntuReasonCategory: state.ntuReasonCategory,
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
}

function task(id: string, title: string, status: string, extra: Record<string, unknown> = {}) {
  return { id, taskNumber: `TK-${id.slice(-3)}`, caseId: CASE_ID, title, description: null, status, assigneeUserId: USER_ID, holderName: 'Bea Example', queueId: null, priority: 'Medium', slaBusinessDays: 2, isMandatory: true, dueDate: null, originalDueDate: null, dueDateOverrideReason: null, sequence: 1, isDocumentsCheck: false, documentsComplete: null, cancellationReason: null, completedAt: null, cancelledAt: null, startedAt: null, version: 1, ...extra }
}

const TASKS = [
  task('00000000-0000-4000-8000-000000000f01', 'Capture the request', 'Completed', { slaBusinessDays: 1 }),
  task('00000000-0000-4000-8000-000000000f02', 'Contact the client', 'InProgress', { dueDate: '2099-01-05' }),
  task('00000000-0000-4000-8000-000000000f03', 'Final decision', 'NotYetStarted', { isMandatory: false }),
]

function listRow() {
  return {
    id: CASE_ID,
    caseNumber: 'CS-26-00021',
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
    assigneeUserId: USER_ID,
    assigneeName: 'Ada Example',
    queueId: null,
    queueName: null,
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

function detailApi(state: DetailState): NonNullable<BackendOptions['api']> {
  return ({ method, path, body }) => {
    if (path === `/api/cases/${CASE_ID}/assignee-candidates` && method === 'GET') {
      return {
        status: 200,
        body: {
          items: [{ userId: CANDIDATE_ID, displayName: 'Sam Example', role: 'OperationalAdministrator' }],
          nextCursor: null,
          queues: [],
        },
      }
    }
    if (path.startsWith('/api/lookups/')) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === '/api/cases' && method === 'GET') {
      return { status: 200, body: { items: [listRow()], nextCursor: null } }
    }
    if (path === `/api/cases/${CASE_ID}` && method === 'GET') {
      return { status: 200, body: caseView(state) }
    }
    if (path === `/api/cases/${CASE_ID}/tasks`) {
      return { status: 200, body: TASKS }
    }
    if (path === `/api/cases/${CASE_ID}/comments` && method === 'GET') {
      return { status: 200, body: { items: state.comments, nextCursor: null } }
    }
    if (path === `/api/cases/${CASE_ID}/comments` && method === 'POST') {
      const created = { id: `00000000-0000-4000-8000-00000000${String(state.comments.length + 1).padStart(4, '0')}`, caseId: CASE_ID, commentText: (body as { commentText: string }).commentText, createdByUserId: USER_ID, createdByName: 'Ada Example', createdAt: '2026-10-27T08:00:00Z' }
      state.comments = [created, ...state.comments]
      state.posts.push({ path, body })
      return { status: 201, body: created }
    }
    if (path === `/api/cases/${CASE_ID}/documents` && method === 'GET') {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    if (path === `/api/cases/${CASE_ID}/tab-counts`) {
      return { status: 200, body: { documents: 0, comments: state.comments.length, history: state.history.length } }
    }
    if (path === `/api/cases/${CASE_ID}/history`) {
      return { status: 200, body: { items: state.history, nextCursor: null } }
    }
    if (path === `/api/cases/${CASE_ID}/not-taken-up` && method === 'POST') {
      state.ntuReasonCategory = (body as { ntuReasonCategory: string }).ntuReasonCategory
      state.version += 1
      state.posts.push({ path, body })
      return { status: 200, body: caseView(state) }
    }
    if (path === `/api/cases/${CASE_ID}/reassign` && method === 'POST') {
      const request = body as { assigneeUserId: string; reason: string }
      state.history = [
        { id: '00000000-0000-4000-8000-000000000b01', occurredAt: '2026-10-27T08:00:00Z', actorUserId: USER_ID, actorName: 'Ada Example', isCrossTenant: false, entityType: 'CaseRecord', entityId: CASE_ID, action: 'Updated', beforeValues: JSON.stringify({ AssigneeUserId: state.assigneeUserId }), afterValues: JSON.stringify({ AssigneeUserId: request.assigneeUserId }), reason: request.reason },
        ...state.history,
      ]
      state.assigneeUserId = request.assigneeUserId
      state.version += 1
      state.posts.push({ path, body })
      return { status: 200, body: caseView(state) }
    }
    return undefined
  }
}

const themes = ['light', 'dark'] as const

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('case detail', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  let state = freshState()

  test.beforeEach(async ({ page }) => {
    state = freshState()
    await mockBackend(page, { api: detailApi(state), me: { permissions: ['system.access', 'content.view', 'case.update', 'case.reassign', 'task.execute', 'task.manage'] } })
    await signIn(page)
  })

  test('CaseDetail_OpenSwitchTabsReassignCommentAndBack_KeepsListFilters', async ({ page }) => {
    await page.goto('/cases?caseType=Servicing')
    await page.getByRole('link', { name: 'CS-26-00021' }).click()
    await expect(page).toHaveURL(new RegExp(`/cases/${CASE_ID}$`))
    await expect(page.getByRole('heading', { level: 1, name: 'CS-26-00021: Example servicing request' })).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(4)
    await expect(page.getByRole('cell', { name: 'Bea Example' })).toHaveCount(3)

    await page.getByRole('tab', { name: 'Documents' }).click()
    await expect(page).toHaveURL(/tab=documents/)
    await expect(page.getByText('There are no documents on this case yet.')).toBeVisible()

    await page.getByRole('button', { name: 'Reassign' }).click()
    // BRS v1.7 FR04.9: a case is assigned to a user; the picker offers no queue.
    await page.getByRole('combobox', { name: 'Reassign to' }).fill('Sam')
    await expect(page.getByRole('option')).toHaveCount(1)
    await page.getByRole('option', { name: /Sam Example/ }).click()
    await page.getByLabel('Reason for reassigning (required)').fill('Back to a person')
    await page.getByRole('dialog').getByRole('button', { name: 'Reassign' }).click()
    await expect(page.getByText('Assigned to Sam Example')).toBeVisible()
    expect(state.posts.at(-1)).toMatchObject({ body: { assigneeUserId: CANDIDATE_ID, reason: 'Back to a person', alsoReassignOpenTasks: true, version: 1 } })

    await page.getByRole('tab', { name: 'History' }).click()
    await expect(page.getByText('Reason: Back to a person')).toBeVisible()
    await expect(page.getByText('Updated case').first()).toBeVisible()

    await page.getByRole('tab', { name: 'Comments' }).click()
    await page.getByLabel('Add a comment').fill('Called the client.')
    await page.getByRole('button', { name: 'Add comment' }).click()
    await expect(page.getByText('Called the client.')).toBeVisible()

    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page).toHaveURL(/caseType=Servicing/)
    await expect(page.getByLabel('Type')).toHaveValue('Servicing')
  })

  test('CaseDetail_History_LabelsCommentAndAssignmentEventsInPlainWords', async ({ page }) => {
    state.history = [
      historyEvent('00000000-0000-4000-8000-000000000b11', 'CaseComment', { CommentText: 'Client called.' }),
      historyEvent('00000000-0000-4000-8000-000000000b12', 'CaseAssignment', { Action: 'Reassigned' }),
      ...state.history,
    ]
    await page.goto(`/cases/${CASE_ID}?tab=history`)

    await expect(page.getByText('Comment added')).toBeVisible()
    await expect(page.locator('strong', { hasText: 'Reassigned' })).toBeVisible()
    await expect(page.getByText('Updated case')).toBeVisible()
  })

  test('CaseDetail_IncreaseCase_ClosesAsNtuAndShowsTheReason', async ({ page }) => {
    state.caseType = 'Increase'
    await page.goto(`/cases/${CASE_ID}`)
    await page.getByRole('button', { name: 'Close as NTU' }).click()
    await page.getByLabel('NTU category').selectOption('Declined')
    await page.getByRole('dialog').getByRole('button', { name: 'Close as NTU' }).click()

    await expect(page.getByText('The case is closed as Not Taken Up.')).toBeVisible()
    expect(state.posts.at(-1)).toMatchObject({ body: { ntuReasonCategory: 'Declined', version: 1 } })
    await expect(page.getByRole('term').filter({ hasText: 'NTU reason' })).toBeVisible()
    await expect(page.getByText('NTU Declined')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Close as NTU' })).toHaveCount(0)
  })

  for (const theme of themes) {
    for (const tab of ['tasks', 'comments', 'history'] as const) {
      test(`CaseDetail_${theme}_${tab}_HasNoAxeViolations`, async ({ page }) => {
        await page.addInitScript((value) => {
          window.localStorage.setItem('ifalink.theme', value)
        }, theme)
        await page.goto(`/cases/${CASE_ID}?tab=${tab}`)
        await expect(page.getByRole('heading', { level: 1, name: /CS-26-00021/ })).toBeVisible()
        await expect(page.getByRole('heading', { level: 2, name: tab === 'tasks' ? /Tasks/ : tab === 'comments' ? 'Comments' : 'History' })).toBeVisible()
        expect(await violations(page)).toEqual([])
      })
    }

    test(`CaseDetail_${theme}_ReassignPickerOpen_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await page.goto(`/cases/${CASE_ID}`)
      await page.getByRole('button', { name: 'Reassign' }).click()
      await page.getByRole('combobox', { name: 'Reassign to' }).click()
      await expect(page.getByRole('option', { name: /Sam Example/ })).toBeVisible()
      expect(await violations(page)).toEqual([])
    })
  }
})

test.describe('case detail task actions without task.manage', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  const WITHOUT_MANAGE = ['system.access', 'content.view', 'case.update', 'task.execute']

  test('CaseDetail_TaskCancel_IsOfferedOnlyOnACaseTheUserHolds', async ({ page }) => {
    const state = freshState()
    await mockBackend(page, { api: detailApi(state), me: { permissions: WITHOUT_MANAGE } })
    await signIn(page)

    await page.goto(`/cases/${CASE_ID}`)
    await expect(page.getByRole('button', { name: 'Complete task Contact the client' })).toBeVisible()
    await expect(page.getByRole('button', { name: /^Cancel task/ })).toHaveCount(0)

    state.assigneeUserId = FAKE_OBJECT_ID
    await page.goto(`/cases/${CASE_ID}`)
    await expect(page.getByRole('button', { name: 'Cancel task Final decision' })).toBeVisible()
  })
})

test.describe('case documents and add task (frames 17 and 39)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  const DOCUMENT = { id: '00000000-0000-4000-8000-000000000a71', caseId: CASE_ID, taskId: null, policyId: null, brokerId: null, documentTypeId: 't1', documentTypeName: 'Application form', fileName: 'Sanlam application.pdf', contentType: 'application/pdf', description: null, currentVersion: 1, version: 1, sizeBytes: 20480, scanStatus: 'Clean', isOriginalImmutable: true, uploadedByUserId: USER_ID, uploadedByName: 'Ada Example', uploadedAt: '2026-11-03T07:02:00Z', legalHold: false, underLegalHold: false }

  for (const theme of themes) {
    test(`CaseDocuments_${theme}_ShowsOriginalAndLegalHold_AddTaskDialog_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      const state = freshState()
      const holds: string[] = []
      let held = false
      const base = detailApi(state)
      await mockBackend(page, {
        me: { permissions: ['system.access', 'content.view', 'case.update', 'task.execute', 'task.manage', 'document.upload', 'document.legalhold.manage'] },
        api: (request) => {
          if (request.path === `/api/cases/${CASE_ID}/documents` && request.method === 'GET') {
            return { status: 200, body: { items: [{ ...DOCUMENT, legalHold: held, underLegalHold: held }], nextCursor: null } }
          }
          if (request.path === `/api/cases/${CASE_ID}/tab-counts`) {
            return { status: 200, body: { documents: 1, comments: 0, history: 3 } }
          }
          if (request.path.endsWith('/legal-hold') && request.method === 'POST') {
            holds.push(request.path)
            held = true
            return { status: 200, body: { onHold: true } }
          }
          return base(request)
        },
      })
      await signIn(page)
      await page.goto(`/cases/${CASE_ID}?tab=documents`)
      await expect(page.getByText('Original, cannot be changed')).toBeVisible()
      await expect(page.getByRole('tab', { name: /Documents/ })).toHaveAttribute('aria-selected', 'true')
      await expect(page.getByRole('tab', { name: /^Documents\s*\(\s*1\s*\)$/ })).toBeVisible()
      await expect(page.getByRole('tab', { name: /^History\s*\(\s*3\s*\)$/ })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.getByRole('button', { name: 'Place legal hold on Sanlam application.pdf' }).click()
      await page.getByLabel(/Reason for the legal hold/).fill('Complaint lodged')
      expect(await violations(page)).toEqual([])
      await page.getByRole('dialog').getByRole('button', { name: 'Place legal hold' }).click()
      await expect(page.getByText('Sanlam application.pdf is on legal hold.')).toBeVisible()
      expect(holds).toEqual([`/api/documents/${DOCUMENT.id}/legal-hold`])
      await expect(page.getByRole('row', { name: /Sanlam application\.pdf/ }).locator('.status-pill', { hasText: 'Legal hold' })).toBeVisible()

      await page.getByRole('tab', { name: /Tasks/ }).click()
      await page.getByRole('button', { name: 'Add task', exact: true }).click()
      await expect(page.getByRole('dialog')).toContainText('Add a task to CS-26-00021')
      await expect(page.getByRole('dialog')).toContainText('The ad hoc default SLA')
      expect(await violations(page)).toEqual([])
    })
  }
})

test.describe('add tasks from the task set (client ruling 4 of 25 November 2026)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  const CHASE_ID = '00000000-0000-4000-8000-000000000f01'
  const VALUATION_ID = '00000000-0000-4000-8000-000000000f02'
  const TASK_SET = {
    caseId: CASE_ID,
    taskTemplateSetId: '00000000-0000-4000-8000-000000000f00',
    taskTemplateSetName: 'Servicing: Example Provider',
    offered: [
      { taskTemplateId: CHASE_ID, sequence: 3, title: 'Chase the provider', description: null, slaBusinessDays: 3, defaultPriority: 'High' },
      { taskTemplateId: VALUATION_ID, sequence: 4, title: 'Request a valuation', description: 'Only for property.', slaBusinessDays: null, defaultPriority: 'Medium' },
    ],
    optionalOnCase: 1,
    mayAdd: true,
  }

  for (const theme of themes) {
    test(`Ruling4_CaseTasks_${theme}_TheAssignee_AddsOptionalTasksOfTheTaskSet_AndTheDialogHasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      const state = freshState()
      state.assigneeUserId = FAKE_OBJECT_ID
      const added: unknown[] = []
      const base = detailApi(state)
      await mockBackend(page, {
        // Without task.manage: the case's assignee adds them.
        me: { permissions: ['system.access', 'content.view', 'case.update', 'task.execute'] },
        api: (request) => {
          if (request.path === `/api/cases/${CASE_ID}/task-set` && request.method === 'GET') {
            return { status: 200, body: TASK_SET }
          }
          if (request.path === `/api/cases/${CASE_ID}/task-set/tasks` && request.method === 'POST') {
            added.push(request.body)
            return { status: 201, body: { tasks: [{ taskId: '00000000-0000-4000-8000-000000000f11', taskNumber: 'TSK000031', title: 'Chase the provider', taskTemplateId: CHASE_ID, slaBusinessDays: 3 }] } }
          }
          return base(request)
        },
      })
      await signIn(page)
      await page.goto(`/cases/${CASE_ID}?tab=tasks`)

      await page.getByRole('button', { name: 'Add tasks from the task set' }).click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toContainText('Add tasks from the task set to CS-26-00021')
      await expect(dialog).toContainText('Choose the optional tasks of Servicing: Example Provider to add.')
      await expect(dialog).toContainText('1 optional task is on the case already and is not offered again.')
      await expect(dialog.getByRole('button', { name: 'Add tasks' })).toBeDisabled()
      await dialog.getByLabel('Chase the provider').check()
      expect(await violations(page)).toEqual([])
      await dialog.getByRole('button', { name: 'Add tasks' }).click()

      await expect(page.getByRole('dialog')).toHaveCount(0)
      expect(added).toEqual([{ taskTemplateIds: [CHASE_ID] }])
    })
  }

  test('Ruling4_CaseTasks_AnotherUserWithoutTaskManage_IsNotOfferedTheTaskSet', async ({ page }) => {
    const state = freshState()
    await mockBackend(page, { api: detailApi(state), me: { permissions: ['system.access', 'content.view', 'case.update', 'task.execute'] } })
    await signIn(page)
    await page.goto(`/cases/${CASE_ID}?tab=tasks`)

    await expect(page.getByRole('button', { name: 'Complete task Contact the client' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Add tasks from the task set' })).toHaveCount(0)
  })
})

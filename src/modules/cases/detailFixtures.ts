import { installFakeApi, problem, type FakeApi } from '../../test/api'
import type { CaseTabCounts, CaseTaskSet, CaseView, CommentView, HistoryEntry, TaskView } from './caseDetailApi'

/** Obviously fake identifiers and records for the case detail tests. */
export const DETAIL_CASE_ID = '00000000-0000-4000-8000-000000000c21'
export const OTHER_USER_ID = '00000000-0000-4000-8000-0000000000a9'
export const QUEUE_ID = '00000000-0000-4000-8000-000000000d01'

export function caseView(overrides: Partial<CaseView> = {}): CaseView {
  return {
    id: DETAIL_CASE_ID,
    caseNumber: 'NB-26-00021',
    caseType: 'NewBusiness',
    title: 'Example application',
    description: null,
    status: 'InProgress',
    closedAsNtu: false,
    policyId: '00000000-0000-4000-8000-000000000e01',
    brokerId: null,
    productProviderId: null,
    productId: null,
    assigneeUserId: OTHER_USER_ID,
    priority: 'Normal',
    completedAt: null,
    createdAt: '2026-10-20T08:00:00Z',
    createdByUserId: OTHER_USER_ID,
    lastUpdatedAt: '2026-10-21T08:00:00Z',
    lastUpdatedByUserId: OTHER_USER_ID,
    version: 4,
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
    assigneeName: 'Ada Example',
    createdByName: 'Cleo Example',
    dueSummary: { openTasks: 2, nextDueDate: '2026-10-30', overdueTasks: 1 },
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
    ...overrides,
  }
}

export function taskView(id: string, title: string, overrides: Partial<TaskView> = {}): TaskView {
  return {
    id,
    taskNumber: `TK-26-${id.slice(-3)}`,
    caseId: DETAIL_CASE_ID,
    title,
    description: null,
    status: 'NotYetStarted',
    assigneeUserId: OTHER_USER_ID,
    holderName: 'Bea Example',
    priority: 'Medium',
    slaBusinessDays: 2,
    isMandatory: true,
    dueDate: null,
    originalDueDate: null,
    dueDateOverrideReason: null,
    isSlaBreached: false,
    breachedAt: null,
    sequence: 1,
    isDocumentsCheck: false,
    documentsComplete: null,
    cancellationReason: null,
    completedAt: null,
    cancelledAt: null,
    startedAt: null,
    legacyHolder: null,
    version: 1,
    ...overrides,
  }
}

export const TASK_ONE = taskView('00000000-0000-4000-8000-000000000f01', 'Capture the application', { status: 'InProgress', dueDate: '2026-01-05' })
export const TASK_TWO = taskView('00000000-0000-4000-8000-000000000f02', 'Review the application', { isMandatory: false })
export const TASK_DONE = taskView('00000000-0000-4000-8000-000000000f03', 'Check the documents', { status: 'Completed', slaBusinessDays: 1 })
export const TASK_BREACHED_DONE = taskView('00000000-0000-4000-8000-000000000f05', 'Verify the identity document', {
  status: 'Completed',
  isSlaBreached: true,
  breachedAt: '2026-10-21T22:00:00Z',
})

export const COMMENT: CommentView = {
  id: '00000000-0000-4000-8000-000000000a01',
  caseId: DETAIL_CASE_ID,
  commentText: 'Client prefers to be contacted after four.',
  createdByUserId: OTHER_USER_ID,
  createdByName: 'Ada Example',
  createdAt: '2026-10-20T13:42:00Z',
}

export const HISTORY_ENTRY: HistoryEntry = {
  id: '00000000-0000-4000-8000-000000000b01',
  occurredAt: '2026-10-22T09:00:00Z',
  actorUserId: OTHER_USER_ID,
  actorName: 'Ada Example',
  isCrossTenant: false,
  entityType: 'CaseRecord',
  entityId: DETAIL_CASE_ID,
  action: 'Updated',
  beforeValues: '{"AssigneeUserId":"u1","Priority":"Normal"}',
  afterValues: '{"AssigneeUserId":"u2","Priority":"Normal"}',
  reason: 'Covering leave',
}

export interface DetailApiState {
  record: CaseView
  tasks: ReturnType<typeof taskView>[]
  comments: CommentView[]
  history: HistoryEntry[]
  /** What `GET /api/cases/{id}/tab-counts` answers; when absent the endpoint is refused, so the tabs show no counts. */
  tabCounts?: CaseTabCounts
  /** The status `GET /api/policies/{id}` gives the case's policy (the Complete case summary); null makes the read fail. Accepted when absent. */
  policyStatus?: string | null
  /** What `GET /api/cases/{id}/task-set` answers; `TASK_SET` when absent. */
  taskSet?: CaseTaskSet
}

/** Two optional templates of the case's task set that are not on the case; one more is on it already (client ruling 4). */
export const TASK_SET: CaseTaskSet = {
  caseId: '00000000-0000-4000-8000-0000000000c1',
  taskTemplateSetId: '00000000-0000-4000-8000-0000000000d1',
  taskTemplateSetName: 'New Business: Example Provider',
  offered: [
    { taskTemplateId: '00000000-0000-4000-8000-0000000000d2', sequence: 3, title: 'Chase the provider', description: null, slaBusinessDays: 3, defaultPriority: 'High' },
    { taskTemplateId: '00000000-0000-4000-8000-0000000000d3', sequence: 4, title: 'Request a valuation', description: 'Only for property.', slaBusinessDays: null, defaultPriority: 'Medium' },
  ],
  optionalOnCase: 1,
  mayAdd: true,
}

/** An in-memory API for the case detail: reads answer from `state`, writes answer through `onPost`. */
/** A user the reassignment picker lists. */
export const CANDIDATE_USER_ID = '00000000-0000-4000-8000-0000000000a7'

export function installDetailApi(state: Partial<DetailApiState> = {}, onPost: (path: string, body: unknown) => unknown = () => caseView()): FakeApi {
  const current: DetailApiState = { record: caseView(), tasks: [TASK_ONE, TASK_TWO, TASK_DONE], comments: [COMMENT], history: [HISTORY_ENTRY], ...state }
  return installFakeApi((path, body) => {
    if (body !== undefined || path.endsWith('/start') || path.endsWith('/complete')) {
      return onPost(path, body)
    }
    if (path.endsWith('/tab-counts')) {
      if (current.tabCounts === undefined) {
        throw problem(500, 'server.error', 'Something went wrong.')
      }
      return current.tabCounts
    }
    if (path.includes('/assignee-candidates')) {
      return { items: [{ userId: CANDIDATE_USER_ID, displayName: 'Sam Example', role: 'OperationalAdministrator' }], nextCursor: null, queues: [] }
    }
    if (path.startsWith('/api/lookups/')) {
      return { items: [], nextCursor: null }
    }
    if (path.endsWith('/task-set')) {
      return current.taskSet ?? TASK_SET
    }
    if (path.includes('/sla-overrides') || path.endsWith('/documents') || path.includes('/documents?')) {
      return { items: [], nextCursor: null }
    }
    if (path.includes('/tasks')) {
      return current.tasks
    }
    if (path.includes('/comments')) {
      return { items: current.comments, nextCursor: null }
    }
    if (path.includes('/history')) {
      return { items: current.history, nextCursor: null }
    }
    if (path === `/api/cases/${DETAIL_CASE_ID}`) {
      return current.record
    }
    if (path.endsWith('/legal-hold')) {
      return { onHold: false }
    }
    if (current.record.policyId !== null && path === `/api/policies/${current.record.policyId}`) {
      if (current.policyStatus === null) {
        throw problem(500, 'server.error', 'Something went wrong.')
      }
      return { id: current.record.policyId, status: current.policyStatus ?? 'Accepted' }
    }
    throw problem(404, 'case.not-found', 'The case was not found.')
  })
}

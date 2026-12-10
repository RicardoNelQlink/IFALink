import { useApi, type ApiError } from '../../api/client'
import { apiPath } from '../../api/path'

/** `GET /api/cases/{id}` (E04-R09): the case with identifiers for what it links to, enumerations by name. */
export interface CaseView {
  id: string
  caseNumber: string
  caseType: string
  title: string
  description: string | null
  status: string
  closedAsNtu: boolean
  policyId: string | null
  brokerId: string | null
  productProviderId: string | null
  productId: string | null
  assigneeUserId: string | null
  priority: string
  completedAt: string | null
  createdAt: string
  createdByUserId: string | null
  lastUpdatedAt: string
  lastUpdatedByUserId: string | null
  version: number
  policyIdText: string | null
  policyNumber: string | null
  clientName: string | null
  brokerName: string | null
  branchId: string | null
  branchName: string | null
  brokerConsultantStaffId: string | null
  brokerConsultantName: string | null
  /** The staff member who initiated the case (E04-R11); null only on a case recorded without one before the rule. */
  initiatedByStaffId: string | null
  initiatedByName: string | null
  marketingAssistantStaffId: string | null
  marketingAssistantName: string | null
  assigneeName: string | null
  createdByName: string | null
  dueSummary: DueSummary | null
  /** The reason the case was closed as NTU, for an NTU closure of any case type; null otherwise. */
  ntuReasonCategory: string | null
  ntuReasonText: string | null
  /** The servicing type of a Servicing case (E07-R04); null for every other type. */
  servicingTypeId: string | null
  servicingTypeName: string | null
  /** A Membership case's outcome, its application's decision (`Approved` or `Rejected`); null while undecided and for every other type. */
  membershipOutcome: string | null
  /** A migrated case's holder in the legacy system when that holder does not hold it in IFALink, as supplied, read-only; null otherwise. */
  legacyHolder: string | null
  /** True while the case itself is on legal hold (E10-R11), not a hold on one of its documents or on its policy. */
  onLegalHold: boolean
  /** A Membership case's membership number, once its application is approved (E08-R10); never changed afterwards. */
  membershipNumber: string | null
  /** The case-level SLA in business days (E05-R18), where the case has one. */
  caseSlaBusinessDays: number | null
  /** The case's due date (`yyyy-MM-dd`) from that SLA; null while the case is Not Yet Started and when it has none (E07-R09). */
  caseDueDate: string | null
  /** When the case clock started, the case going In Progress (E05-R18); null before then. */
  caseSlaStartedAt: string | null
  /**
   * E05-R18, FR04.3 (frame 23d): the due date (`yyyy-MM-dd`) the case would get if it were started now, worked out on the
   * tenant business calendar; only on a Not Yet Started case with a case SLA, and only from the single-case read.
   */
  dueDateIfStartedNow?: string | null
  /** When the case clock was paused by a task that pauses it (E05-R18); null while the clock runs. */
  caseSlaPausedAt: string | null
  /** True when the case-level SLA has breached (E05-R18). */
  isCaseSlaBreached: boolean
  /** The reason a Cancelled case was cancelled (E04-R17); null unless it is Cancelled. */
  cancellationReason: string | null
  cancelledAt: string | null
  cancelledByUserId: string | null
  cancelledByName: string | null
  /** E07-R03: on a New Business case started from a quote, the quote (its number when the caller may see it); null otherwise. */
  quoteCaseId?: string | null
  quoteCaseNumber?: string | null
  /** E07-R03: on a quote for new business, the New Business case started from it, when the caller may see it; null otherwise. */
  newBusinessCaseId?: string | null
  newBusinessCaseNumber?: string | null
}

/** The due summary of the case's open tasks (E04-R09); due dates are business-calendar dates (`yyyy-MM-dd`). */
export interface DueSummary {
  openTasks: number
  nextDueDate: string | null
  overdueTasks: number
}

/** `GET /api/cases/{id}/tasks`: a task of the case, in sequence order. */
export interface TaskView {
  id: string
  taskNumber: string
  caseId: string
  title: string
  description: string | null
  status: string
  assigneeUserId: string | null
  /** The display name of the user holding the task; null when no user holds it (a task recorded in a queue before BRS v1.7). */
  holderName: string | null
  priority: string
  slaBusinessDays: number | null
  isMandatory: boolean
  dueDate: string | null
  /** The due date before a due-date override (E05-R13); null when the task's due date was not overridden. */
  originalDueDate: string | null
  /** Why the due date was overridden; null when it was not. */
  dueDateOverrideReason: string | null
  /** True when the task breached its SLA (E05-R10); kept once the task closes (E05-R12). */
  isSlaBreached: boolean
  /** When the breach was recorded; null for a task that has not breached. */
  breachedAt: string | null
  sequence: number
  /** True for the documents check task, completed with a Yes or No answer (E07-R05). */
  isDocumentsCheck: boolean
  /** The answer given when the documents check was completed; null until then, and for every other task. */
  documentsComplete: boolean | null
  cancellationReason: string | null
  completedAt: string | null
  cancelledAt: string | null
  /** When the task first went In Progress; null while Not Yet Started, and for a task started before it was recorded that has no SLA. */
  startedAt: string | null
  /** A migrated task's holder in the legacy system when that holder does not hold it in IFALink, as supplied, read-only; null otherwise. */
  legacyHolder: string | null
  /** When the task's SLA clock started (activation, or the last restart; E05-R14); null while it has none. */
  slaActivatedAt?: string | null
  /**
   * E05-R14, FR07.4 (frame 13e): the due date (`yyyy-MM-dd`) the task would get if its SLA were restarted now, worked out by
   * the API on the business calendar; only on the single task the detail reads, while its SLA can be restarted.
   */
  dueDateIfSlaRestartedNow?: string | null
  /** When the task last changed; the API sends it on every task (optional here so that existing fixtures stay valid). */
  lastUpdatedAt?: string
  /** The user who made the last change; null when the system did. */
  lastUpdatedByUserId?: string | null
  version: number
}

export interface CommentView {
  id: string
  caseId: string
  commentText: string
  createdByUserId: string
  createdByName: string | null
  createdAt: string
}

/** `GET /api/cases/{id}/history`: an audit event of the case or of one of its tasks. Values are JSON text. */
export interface HistoryEntry {
  id: string
  occurredAt: string
  actorUserId: string | null
  actorName: string | null
  isCrossTenant: boolean
  entityType: string
  entityId: string | null
  action: string
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
}

export interface Page<T> {
  items: T[]
  nextCursor: string | null
}

export const DETAIL_PAGE_SIZE = 25

/** The problem codes the case and task endpoints answer with. */
export const STALE_VERSION = 'concurrency.stale'
export const OPEN_TASKS = 'case.open-tasks'

export const NTU_REASON_OPTIONS = [
  { value: 'Declined', label: 'NTU Declined' },
  { value: 'FallOff', label: 'NTU Fall-Off' },
  { value: 'Other', label: 'NTU Other' },
] as const

/** The label of an NTU reason category, as the case list and the case detail show it. */
export function ntuReasonLabel(category: string): string {
  return NTU_REASON_OPTIONS.find((option) => option.value === category)?.label ?? category
}

const CASES = '/api/cases'
const TASKS = '/api/tasks'

function options(signal?: AbortSignal): { signal: AbortSignal } | undefined {
  return signal === undefined ? undefined : { signal }
}

function pageQuery(cursor: string | null): string {
  const params = new URLSearchParams({ limit: String(DETAIL_PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return params.toString()
}

export function getCase(id: string, signal?: AbortSignal): Promise<CaseView> {
  return useApi().get<CaseView>(apiPath(CASES, id), options(signal))
}

/** `GET /api/cases/{id}/tab-counts`: how much the Documents, Comments and History tabs of a case hold. */
export interface CaseTabCounts {
  documents: number
  comments: number
  history: number
}

export function getCaseTabCounts(id: string, signal?: AbortSignal): Promise<CaseTabCounts> {
  return useApi().get<CaseTabCounts>(apiPath(CASES, id, 'tab-counts'), options(signal))
}

export function listCaseTasks(id: string, signal?: AbortSignal): Promise<TaskView[]> {
  return useApi().get<TaskView[]>(apiPath(CASES, id, 'tasks'), options(signal))
}

export function listComments(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<CommentView>> {
  return useApi().get<Page<CommentView>>(`${apiPath(CASES, id, 'comments')}?${pageQuery(cursor)}`, options(signal))
}

export function addComment(id: string, commentText: string): Promise<CommentView> {
  return useApi().post<CommentView>(apiPath(CASES, id, 'comments'), { commentText })
}

export function listHistory(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<HistoryEntry>> {
  return useApi().get<Page<HistoryEntry>>(`${apiPath(CASES, id, 'history')}?${pageQuery(cursor)}`, options(signal))
}

export interface ReassignBody {
  version: number
  assigneeUserId: string
  reason: string
  alsoReassignOpenTasks: boolean
}

export function reassignCase(id: string, body: ReassignBody): Promise<CaseView> {
  return useApi().post<CaseView>(apiPath(CASES, id, 'reassign'), body)
}

export function startCase(id: string, version: number): Promise<CaseView> {
  return useApi().post<CaseView>(apiPath(CASES, id, 'start'), { version })
}

/** The policy status a Servicing case's completion may set (E07-R06): by name, with the NTU reason when Not Taken Up. */
export interface CompletionPolicyStatus {
  policyStatus: string
  ntuReasonCategory?: string
  ntuReasonText?: string
}

export function completeCase(id: string, version: number, override: { reason: string } | null, policyStatus: CompletionPolicyStatus | null = null): Promise<CaseView> {
  return useApi().post<CaseView>(apiPath(CASES, id, 'complete'), {
    version,
    ...(override === null ? {} : { override: true, reason: override.reason }),
    ...(policyStatus === null ? {} : policyStatus),
  })
}

export function closeCaseAsNtu(id: string, version: number, ntuReasonCategory: string, ntuReasonText: string | null): Promise<CaseView> {
  return useApi().post<CaseView>(apiPath(CASES, id, 'not-taken-up'), { version, ntuReasonCategory, ...(ntuReasonText === null ? {} : { ntuReasonText }) })
}

/** `POST /api/cases/{id}/cancel` (`case.cancel`, E04-R17): the case is Cancelled with the reason, and so are its open tasks. */
export function cancelCase(id: string, version: number, reason: string): Promise<CaseView> {
  return useApi().post<CaseView>(apiPath(CASES, id, 'cancel'), { version, reason })
}

/** The priorities of a case (domain model 8.1), lowest first, by the names the API reads and writes. */
export const PRIORITY_OPTIONS = [
  { value: 'Low', label: 'Low' },
  { value: 'Normal', label: 'Normal' },
  { value: 'High', label: 'High' },
] as const

export type CasePriority = (typeof PRIORITY_OPTIONS)[number]['value']

/** The priority a case's name stands for; Normal for a name the list does not know. */
export function asPriority(value: string): CasePriority {
  return PRIORITY_OPTIONS.find((option) => option.value === value)?.value ?? 'Normal'
}

/** `PUT /api/cases/{id}` (`case.update`, E04-R06): the new title, description (null clears it) and priority of an open case. */
export interface CaseEditBody {
  version: number
  title: string
  description: string | null
  priority: CasePriority
}

export function editCase(id: string, body: CaseEditBody): Promise<CaseView> {
  const { description, ...rest } = body
  return useApi().put<CaseView>(apiPath(CASES, id), description === null ? rest : { ...rest, description })
}

export function reopenCase(id: string, version: number, reason: string): Promise<CaseView> {
  return useApi().post<CaseView>(apiPath(CASES, id, 'reopen'), { version, reason })
}

/** `POST /api/cases/{caseId}/tasks` (E05-R05): an ad hoc "Other" task; its SLA is the tenant's ad hoc default and its holder the case's. */
export function addTask(caseId: string, title: string, description: string | null): Promise<TaskView> {
  return useApi().post<TaskView>(apiPath(CASES, caseId, 'tasks'), description === null ? { title } : { title, description })
}

/** An optional template of the case's task set not on the case yet, as `GET /api/cases/{caseId}/task-set` lists it. */
export interface TaskSetTemplate {
  taskTemplateId: string
  sequence: number
  title: string
  description: string | null
  /** The SLA the task would take, in business days; null for a template without one. */
  slaBusinessDays: number | null
  defaultPriority: string
}

/**
 * The task template set the case resolves to now and what it still offers (client ruling 4 of 25 November 2026): its optional
 * templates not on the case, how many of them are on the case already, and whether the caller may add them.
 */
export interface CaseTaskSet {
  caseId: string
  /** Null when no task set applies to the case. */
  taskTemplateSetId: string | null
  taskTemplateSetName: string | null
  offered: TaskSetTemplate[]
  optionalOnCase: number
  mayAdd: boolean
}

/** A task added from the task set. */
export interface AddedTaskSetTask {
  taskId: string
  taskNumber: string
  title: string
  taskTemplateId: string
  slaBusinessDays: number | null
}

/** `GET /api/cases/{caseId}/task-set` (`content.view`): the case's task set and the optional tasks it still offers. */
export function getCaseTaskSet(caseId: string, signal?: AbortSignal): Promise<CaseTaskSet> {
  return useApi().get<CaseTaskSet>(apiPath(CASES, caseId, 'task-set'), signal === undefined ? undefined : { signal })
}

/**
 * `POST /api/cases/{caseId}/task-set/tasks` (`task.execute`; the case's assignee or `task.manage`): one task per template
 * chosen, Not Yet Started, held by the case's holder, with its SLA snapshot and task number.
 */
export function addTasksFromTaskSet(caseId: string, taskTemplateIds: readonly string[]): Promise<{ tasks: AddedTaskSetTask[] }> {
  return useApi().post<{ tasks: AddedTaskSetTask[] }>(apiPath(CASES, caseId, 'task-set', 'tasks'), { taskTemplateIds: [...taskTemplateIds] })
}

export function startTask(id: string, version: number): Promise<TaskView> {
  return useApi().post<TaskView>(apiPath(TASKS, id, 'start'), { version })
}

/** `POST /api/tasks/{id}/complete`; the documents check also takes its Yes/No answer (E07-R05). */
export function completeTask(id: string, version: number, documentsComplete: boolean | null = null): Promise<TaskView> {
  return useApi().post<TaskView>(apiPath(TASKS, id, 'complete'), documentsComplete === null ? { version } : { version, documentsComplete })
}

export function cancelTask(id: string, version: number, reason: string): Promise<TaskView> {
  return useApi().post<TaskView>(apiPath(TASKS, id, 'cancel'), { version, reason })
}

export function priorityTone(priority: string): 'danger' | 'neutral' | 'info' {
  return priority === 'High' ? 'danger' : priority === 'Low' ? 'info' : 'neutral'
}

/** Open tasks are those a case cannot be completed over (E04-R12). */
export function isOpenTask(task: Pick<TaskView, 'status'>): boolean {
  return task.status === 'NotYetStarted' || task.status === 'InProgress'
}

const TASK_STATUS_LABELS: Readonly<Record<string, string>> = {
  NotYetStarted: 'Not Yet Started',
  InProgress: 'In Progress',
  Completed: 'Completed',
  Cancelled: 'Cancelled',
}

export function taskStatusLabel(status: string): string {
  return TASK_STATUS_LABELS[status] ?? status
}

/** What a refusal of a case or task action says, in place beside the action. */
export function refusalMessage(error: ApiError): string {
  if (error.status === 403) {
    return `You are not permitted to do this. ${error.title}`
  }
  if (error.status === 404) {
    return 'This case no longer exists or is outside your scope.'
  }
  if (error.status === 409 && error.code === STALE_VERSION) {
    return 'This case or one of its tasks was changed by someone else since you opened it. Reload to see the latest details, then try again.'
  }
  const details = Object.values(error.fieldErrors).flat()
  return details.length === 0 ? error.title : `${error.title} ${details.join(' ')}`
}

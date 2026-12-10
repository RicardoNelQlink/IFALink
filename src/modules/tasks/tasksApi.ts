import { inlineRefusal, useApi, type ApiError } from '../../api/client'
import { apiPath } from '../../api/path'
import type { TaskView } from '../cases/caseDetailApi'
import { candidateParams, type AssigneeCandidatePage } from '../cases/casesApi'

/** A row of `GET /api/tasks` (E05-R15): enumerations by name, dates as `yyyy-MM-dd` business-calendar dates. */
export interface TaskListItem {
  id: string
  taskNumber: string
  title: string
  caseId: string
  /** Null when the task's case is outside the caller's scope. */
  caseNumber: string | null
  caseType: string | null
  status: string
  priority: string
  isMandatory: boolean
  dueDate: string | null
  /** Overdue, DueToday, Upcoming or NoDueDate for an open task; null for a closed one. */
  dueState: string | null
  /** True when the task breached its SLA (E05-R10); kept once the task closes (E05-R12). */
  isSlaBreached: boolean
  slaActivatedAt: string | null
  assigneeUserId: string | null
  holderName: string | null
  createdAt: string
  version: number
  /** When the task first went In Progress; null while Not Yet Started, and for a task started before it was recorded that has no SLA. */
  startedAt: string | null
  /** The provider of the task's case; null for a case with none and for a case outside the caller's scope. */
  providerName: string | null
  /** The client surname of the task's case; null for a case without a policy and for a case outside the caller's scope. */
  clientSurname: string | null
  /** The business days of the task's SLA; null when it has no SLA. */
  slaBusinessDays: number | null
}

/** How many tasks each view holds under the request's filters (the assignee filter is not applied). */
export interface TaskViewCounts {
  mine: number
  team: number
}

export interface TaskPageView {
  items: TaskListItem[]
  nextCursor: string | null
  counts: TaskViewCounts
}

/** My tasks and the team view; there is no queue view (BRS v1.7, Q LINK 28 November 2026: no queue-based allocation). */
export type TaskListViewName = 'mine' | 'team'

/** The filters of the list, as the route query holds them; an empty string is "not set". */
export interface TaskFilters {
  view: TaskListViewName
  status: string
  due: string
  priority: string
  caseType: string
  productProviderId: string
  branchId: string
  assigneeUserId: string
  /** Text anywhere in the task number or title, at most `TASK_SEARCH_MAX_LENGTH` characters. */
  search: string
  /** A sort field with `-` for descending; empty is the API default (due date, earliest first). */
  sort: string
}

export const TASK_SEARCH_MAX_LENGTH = 100

export const TASK_PAGE_SIZE = 50

export const TASK_SORT_FIELDS = ['dueDate', 'priority', 'created', 'taskNumber'] as const

export const TASK_STATUS_OPTIONS = [
  { value: '', label: 'Open tasks' },
  { value: 'NotYetStarted', label: 'Not Yet Started' },
  { value: 'InProgress', label: 'In Progress' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Cancelled', label: 'Cancelled' },
] as const

export const TASK_DUE_OPTIONS = [
  { value: '', label: 'Any due date' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'today', label: 'Due today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'none', label: 'No due date' },
  /** The dashboard due groups (E11-R02): a workload dashboard count opens the list with one of these. */
  { value: 'Breached', label: 'Dashboard group: SLA breached' },
  { value: 'DueToday', label: 'Dashboard group: due today' },
  { value: 'DueThisWeek', label: 'Dashboard group: due this week' },
  { value: 'Later', label: 'Dashboard group: due later' },
  { value: 'NoSla', label: 'Dashboard group: no SLA' },
] as const

export const TASK_PRIORITY_OPTIONS = [
  { value: '', label: 'All priorities' },
  { value: 'High', label: 'High' },
  { value: 'Medium', label: 'Medium' },
  { value: 'Low', label: 'Low' },
] as const

export function taskListPath(filters: TaskFilters, cursor: string | null): string {
  const params = new URLSearchParams({ limit: String(TASK_PAGE_SIZE), view: filters.view })
  const pairs: [string, string][] = [
    ['status', filters.status],
    ['due', filters.due],
    ['priority', filters.priority],
    ['caseType', filters.caseType],
    ['productProviderId', filters.productProviderId],
    ['branchId', filters.branchId],
    ['search', filters.search.trim().slice(0, TASK_SEARCH_MAX_LENGTH)],
    ['sort', filters.sort],
  ]
  if (filters.view !== 'mine') {
    pairs.push(['assigneeUserId', filters.assigneeUserId])
  }
  for (const [key, value] of pairs) {
    if (value !== '') {
      params.set(key, value)
    }
  }
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return `/api/tasks?${params.toString()}`
}

export function listTasks(filters: TaskFilters, cursor: string | null, signal?: AbortSignal): Promise<TaskPageView> {
  return useApi().get<TaskPageView>(taskListPath(filters, cursor), signal === undefined ? undefined : { signal })
}

/** `GET /api/tasks/{id}/history`: an audit event of the task. Values are JSON text. */
export interface TaskHistoryEntry {
  id: string
  occurredAt: string
  actorUserId: string | null
  actorName: string | null
  isCrossTenant: boolean
  action: string
  beforeValues: string | null
  afterValues: string | null
  reason: string | null
}

export interface TaskHistoryPageView {
  items: TaskHistoryEntry[]
  nextCursor: string | null
}

export const TASK_HISTORY_PAGE_SIZE = 25

export function listTaskHistory(id: string, cursor: string | null, signal?: AbortSignal): Promise<TaskHistoryPageView> {
  const params = new URLSearchParams({ limit: String(TASK_HISTORY_PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get<TaskHistoryPageView>(`${apiPath('/api/tasks', id, 'history')}?${params.toString()}`, signal === undefined ? undefined : { signal })
}

/** A task of a bulk action with the version the list showed. */
export interface BulkTask {
  id: string
  version: number
}

/** A task the bulk action did not action: the status and code the single action would have answered. */
export interface BulkFailure {
  taskId: string
  status: number
  code: string
  errors: Record<string, string[]> | null
}

export interface BulkResult {
  succeeded: TaskView[]
  failed: BulkFailure[]
}

export interface BulkReassignBody {
  tasks: BulkTask[]
  assigneeUserId: string
  reason?: string
}

export function bulkStartTasks(tasks: BulkTask[]): Promise<BulkResult> {
  return useApi().post<BulkResult>('/api/tasks/bulk/start', { tasks })
}

export function bulkReassignTasks(body: BulkReassignBody): Promise<BulkResult> {
  return useApi().post<BulkResult>('/api/tasks/bulk/reassign', body)
}

const FAILURE_TEXT: Readonly<Record<string, string>> = {
  'task.not-found': 'No longer available, or outside your scope.',
  'permission.not-granted': 'You are not permitted to do this to the task.',
  'concurrency.stale': 'Changed by someone else since the list was read.',
  'task.invalid-transition': 'The task’s status does not allow this.',
  'task.case-completed': 'The task’s case is Completed.',
  'calendar.default-missing': 'No default business calendar is set up.',
  'validation.failed': 'The request was not valid for this task.',
}

/** What one failed task of a bulk action says, in plain words. */
export function failureText(failure: BulkFailure): string {
  return FAILURE_TEXT[failure.code] ?? `Refused (${String(failure.status)}).`
}

const DUE_STATE_LABELS: Readonly<Record<string, string>> = {
  Overdue: 'Overdue',
  DueToday: 'Due today',
  Upcoming: 'Upcoming',
  NoDueDate: 'No due date',
}

/** The length of an SLA in words: "3 business days". */
export function businessDaysText(days: number): string {
  return `${String(days)} business ${days === 1 ? 'day' : 'days'}`
}

export function dueStateLabel(state: string): string {
  return DUE_STATE_LABELS[state] ?? state
}

/** What a refusal of a task list action says, in place beside the action. */
export function taskRefusalMessage(error: ApiError): string {
  if (error.status === 403) {
    return `You are not permitted to do this. ${error.title}`
  }
  if (error.status === 404) {
    return 'This task no longer exists or is outside your scope.'
  }
  if (error.status === 409 && error.code === 'concurrency.stale') {
    return 'This task was changed by someone else since the list was read. Reload the list, then try again.'
  }
  const details = Object.values(error.fieldErrors).flat()
  return details.length === 0 ? error.title : `${error.title} ${details.join(' ')}`
}

/** `GET /api/tasks/{id}/sla-overrides`: a due-date override or SLA restart of a task (E05-R13, E05-R14), newest first. */
export interface TaskSlaOverrideEntry {
  id: string
  taskId: string
  overrideType: 'DueDate' | 'RestartSla'
  previousDueDate: string | null
  newDueDate: string | null
  reason: string
  actionedByUserId: string
  actionedByName: string | null
  actionedAt: string
}

export interface TaskSlaOverridePageView {
  items: TaskSlaOverrideEntry[]
  nextCursor: string | null
}

export const TASK_SLA_OVERRIDE_PAGE_SIZE = 25

export function listTaskSlaOverrides(id: string, cursor: string | null, signal?: AbortSignal): Promise<TaskSlaOverridePageView> {
  const params = new URLSearchParams({ limit: String(TASK_SLA_OVERRIDE_PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get<TaskSlaOverridePageView>(`${apiPath('/api/tasks', id, 'sla-overrides')}?${params.toString()}`, signal === undefined ? undefined : { signal })
}

export function overrideTaskDueDate(id: string, version: number, dueDate: string, reason: string): Promise<TaskView> {
  return useApi().post<TaskView>(apiPath('/api/tasks', id, 'override-due-date'), { version, dueDate, reason })
}

export function restartTaskSla(id: string, version: number, reason: string): Promise<TaskView> {
  return useApi().post<TaskView>(apiPath('/api/tasks', id, 'restart-sla'), { version, reason })
}

const SLA_REFUSALS: Readonly<Record<string, string>> = {
  'task.invalid-transition': 'Only a task that is In Progress can have its due date overridden or its SLA restarted.',
  'task.no-sla': 'The task has no SLA, so it has no due date to override or restart.',
  'task.case-completed': 'The case is Completed, so its tasks can no longer be changed.',
  'calendar.default-missing': 'No default business calendar is set up, so the due date cannot be worked out.',
}

/** What a refusal of a due-date override or SLA restart says; a stale version is handled by the caller. */
export function slaRefusalMessage(error: ApiError): string {
  if (error.status === 403) {
    return `You are not permitted to do this. ${error.title}`
  }
  if (error.status === 404) {
    return 'This task no longer exists or is outside your scope.'
  }
  const known = error.status === 409 ? SLA_REFUSALS[error.code] : undefined
  if (known !== undefined) {
    return known
  }
  const details = Object.values(error.fieldErrors).flat()
  return details.length === 0 ? error.title : `${error.title} ${details.join(' ')}`
}

/** `GET /api/tasks/{id}` (E05-R16): one task the caller can see. */
export function getTask(id: string, signal?: AbortSignal): Promise<TaskView> {
  return useApi().get<TaskView>(apiPath('/api/tasks', id), signal === undefined ? undefined : { signal })
}

/** A comment on a task (E05-R16): never edited or removed. `createdByName` is null only when the author is no longer a user of the tenant. */
export interface TaskCommentView {
  id: string
  taskId: string
  commentText: string
  createdByUserId: string
  createdByName: string | null
  createdAt: string
}

export interface TaskCommentPage {
  items: TaskCommentView[]
  nextCursor: string | null
}

export function listTaskComments(id: string, cursor: string | null, signal?: AbortSignal): Promise<TaskCommentPage> {
  const params = new URLSearchParams({ limit: '25' })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get<TaskCommentPage>(`${apiPath('/api/tasks', id, 'comments')}?${params.toString()}`, signal === undefined ? undefined : { signal })
}

export function addTaskComment(id: string, commentText: string): Promise<TaskCommentView> {
  return useApi().post<TaskCommentView>(apiPath('/api/tasks', id, 'comments'), { commentText })
}

/**
 * `GET /api/tasks/{id}/assignee-candidates` (`task.execute`; `task.manage` or the case's assignee, as for reassigning): the users the task
 * may be moved to, by the rule the reassignment applies (never a queue, BRS v1.7). The page has the shape of the case's picker.
 */
export function fetchTaskAssigneeCandidates(taskId: string, query: { search?: string; cursor?: string | null; limit?: number } = {}, signal?: AbortSignal): Promise<AssigneeCandidatePage> {
  const params = candidateParams(query.search, query.cursor, query.limit)
  return useApi().get<AssigneeCandidatePage>(`${apiPath('/api/tasks', taskId, 'assignee-candidates')}?${params.toString()}`, inlineRefusal(signal))
}

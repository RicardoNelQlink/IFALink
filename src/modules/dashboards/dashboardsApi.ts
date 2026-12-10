import { useApi, type DownloadedFile } from '../../api/client'

/** The five due groups of the own-work view (E11-R08), in display order. */
export const DUE_GROUPS = ['Breached', 'DueToday', 'DueThisWeek', 'Later', 'NoSla'] as const
export type DueGroup = (typeof DUE_GROUPS)[number]

export const DUE_GROUP_LABELS: Readonly<Record<DueGroup, string>> = {
  Breached: 'SLA breached',
  DueToday: 'Due today',
  DueThisWeek: 'Due this week',
  Later: 'Due later',
  NoSla: 'No SLA',
}

/** The due group a query value names, or an empty string when it is not one of the five. */
export function dueGroupOf(value: string): DueGroup | '' {
  return DUE_GROUPS.find((group) => group === value) ?? ''
}

export function dueGroupLabel(value: string): string {
  const group = dueGroupOf(value)
  return group === '' ? value : DUE_GROUP_LABELS[group]
}

/** The two views of the Case/Task dashboard (E11-R06), as the API names them. */
export type CaseTaskViewName = 'Manager' | 'Own'

export const VIEW_LABELS: Readonly<Record<CaseTaskViewName, string>> = {
  Manager: "My team's cases",
  Own: 'My cases',
}

/**
 * The name of a view for a user with these roles: the Operational Manager view is the team's for an Operational Manager,
 * and the whole organisation's for a System Administrator or Executive Viewer who is not one (E11-R06; BRS v1.6
 * Appendix A, "All system data only for own tenant"), so it is named for what it counts.
 */
export function viewLabel(view: CaseTaskViewName, roles: readonly string[]): string {
  return view === 'Manager' && !roles.includes('OperationalManager') ? 'All cases' : VIEW_LABELS[view]
}

/** The filters the API applied, with the names of the branch and provider chosen. */
export interface AppliedFilters {
  from: string
  to: string
  branchId: string | null
  branchName: string | null
  productProviderId: string | null
  providerName: string | null
  caseType: string | null
  status: string | null
}

export interface DueStateCount {
  dueState: DueGroup
  count: number
}

export interface BranchCount {
  branchId: string | null
  branchName: string | null
  count: number
}

export interface ProviderCount {
  productProviderId: string | null
  providerName: string | null
  count: number
}

/** The caller's open cases or tasks (E11-R08). */
export interface WorkloadSection {
  total: number
  byDueState: DueStateCount[]
  byBranch: BranchCount[]
  byProvider: ProviderCount[]
}

export interface StatusCount {
  status: string
  count: number
}

export interface OpenWorkSummary {
  total: number
  byStatus: StatusCount[]
  byDueState: DueStateCount[]
}

export interface InitiatedTask {
  id: string
  taskNumber: string
  title: string
  status: string
  dueDate: string | null
  isSlaBreached: boolean
  assigneeUserId: string | null
  assigneeName: string | null
}

export interface InitiatedCase {
  id: string
  caseNumber: string
  caseType: string
  status: string
  title: string
  policyId: string | null
  branchId: string | null
  branchName: string | null
  productProviderId: string | null
  providerName: string | null
  assigneeUserId: string | null
  assigneeName: string | null
  createdAt: string
  /** A Membership case's application's decision (`Approved` or `Rejected`); null while undecided and for every other type. */
  membershipOutcome: string | null
  tasks: InitiatedTask[]
}

export interface LinkedPolicy {
  id: string
  policyId: number
  policyNumber: string | null
  clientSurname: string | null
  status: string | null
  dateSubmitted: string | null
  caseIds: string[]
}

export interface InitiatedCases {
  staffRecordId: string | null
  caseCount: number
  limit: number
  nextCursor: string | null
  openCases: OpenWorkSummary
  openTasks: OpenWorkSummary
  cases: InitiatedCase[]
  policies: LinkedPolicy[]
}

export interface OwnWorkView {
  openCases: WorkloadSection
  openTasks: WorkloadSection
  initiated: InitiatedCases
  /** The cases assigned to the caller by state (BRS v1.6 FR01.3, "My cases (assigned)", frames 55b and R2 to R4). */
  caseStates: CaseStateCounts
}

export interface NewCasesRow {
  branchId: string | null
  branchName: string | null
  productProviderId: string | null
  providerName: string | null
  count: number
}

export interface TaskActivityRow {
  branchId: string | null
  branchName: string | null
  productProviderId: string | null
  providerName: string | null
  created: number
  completed: number
  outstanding: number
}

export interface SlaBreachRow {
  assigneeUserId: string | null
  assigneeName: string | null
  tasks: number
  cases: number
}

/**
 * The cases of the Operational Manager view by state (BRS v1.6 FR01.3): the open cases Not Yet Started and In Progress
 * now, those of them in the Breached due group, and the cases completed in the range.
 */
export interface CaseStateCounts {
  notYetStarted: number
  inProgress: number
  slaBreached: number
  completed: number
}

export type CaseState = keyof CaseStateCounts

export interface ManagerView {
  tenantWide: boolean
  newCases: NewCasesRow[]
  tasks: TaskActivityRow[]
  slaBreaches: SlaBreachRow[]
  caseStates: CaseStateCounts
}

/** `GET /api/dashboards/case-task`. */
export interface CaseTaskDashboard {
  view: CaseTaskViewName
  views: CaseTaskViewName[]
  asOn: string
  filters: AppliedFilters
  manager: ManagerView | null
  own: OwnWorkView | null
}

export interface MonthPeriod {
  index: number
  start: string
  end: string
}

export interface BusinessActivityRow {
  month: number
  caseType: string
  branchId: string | null
  branchName: string | null
  productProviderId: string | null
  providerName: string | null
  submitted: number
  submittedValue: number
  issued: number
  issuedValue: number
}

export interface ServicingRow {
  month: number
  servicingTypeId: string | null
  servicingTypeName: string | null
  productProviderId: string | null
  providerName: string | null
  opened: number
  completed: number
}

export interface CaseActivityRow {
  caseType: string
  branchId: string | null
  branchName: string | null
  productProviderId: string | null
  providerName: string | null
  opened: number
  completed: number
}

export interface SlaPerformanceRow {
  branchId: string | null
  branchName: string | null
  productProviderId: string | null
  providerName: string | null
  tasksCompleted: number
  tasksWithinSla: number
  tasksWithinSlaPercent: number | null
  taskBreaches: number
  casesCompleted: number
  casesWithinSla: number
  casesWithinSlaPercent: number | null
  caseBreaches: number
}

export interface TrendRow {
  month: number
  submitted: number
  submittedValue: number
  issued: number
  issuedValue: number
  servicingOpened: number
  servicingCompleted: number
  casesOpened: number
  casesCompleted: number
  tasksCreated: number
  tasksCompleted: number
  tasksOutstanding: number
  tasksWithinSlaPercent: number | null
  taskBreaches: number
  casesWithinSlaPercent: number | null
  caseBreaches: number
}

/** `GET /api/dashboards/executive`. */
export interface ExecutiveDashboard {
  asOn: string
  filters: AppliedFilters
  tenantWide: boolean
  months: MonthPeriod[]
  businessActivity: BusinessActivityRow[]
  servicing: ServicingRow[]
  cases: CaseActivityRow[]
  tasks: TaskActivityRow[]
  slaPerformance: SlaPerformanceRow[]
  trends: TrendRow[]
}

/**
 * The filters of both dashboards (E11-R01), as the route query holds them; an empty string is "not set". `sort` is how
 * the drill-down lists are sorted (by due date or SLA status); the counts themselves have no order to choose.
 */
export interface DashboardFilters {
  branchId: string
  productProviderId: string
  caseType: string
  status: string
  from: string
  to: string
  sort: string
}

export const EMPTY_FILTERS: DashboardFilters = { branchId: '', productProviderId: '', caseType: '', status: '', from: '', to: '', sort: '' }

/** E11-R01: the drill-down lists sort by due date or by SLA status. */
export const SORT_OPTIONS = [
  { value: '', label: 'Default order' },
  { value: 'dueDate', label: 'Due date' },
  { value: 'slaBreach', label: 'SLA status' },
] as const

export const PAGE_SIZE = 25

export type ExportFormat = 'csv' | 'xlsx'

function filterParams(filters: DashboardFilters): URLSearchParams {
  const result = new URLSearchParams()
  const pairs: [string, string][] = [
    ['branchId', filters.branchId],
    ['productProviderId', filters.productProviderId],
    ['caseType', filters.caseType],
    ['status', filters.status],
    ['from', filters.from],
    ['to', filters.to],
  ]
  for (const [key, value] of pairs) {
    if (value !== '') {
      result.set(key, value)
    }
  }
  return result
}

function withQuery(path: string, query: URLSearchParams): string {
  const text = query.toString()
  return text === '' ? path : `${path}?${text}`
}

export function caseTaskPath(view: CaseTaskViewName | null, filters: DashboardFilters, cursor: string | null): string {
  const query = filterParams(filters)
  if (view !== null) {
    query.set('view', view === 'Manager' ? 'manager' : 'own')
  }
  if (view !== 'Manager') {
    query.set('limit', String(PAGE_SIZE))
  }
  if (cursor !== null) {
    query.set('cursor', cursor)
  }
  return withQuery('/api/dashboards/case-task', query)
}

export function caseTaskExportPath(view: CaseTaskViewName, filters: DashboardFilters, format: ExportFormat): string {
  const query = filterParams(filters)
  query.set('view', view === 'Manager' ? 'manager' : 'own')
  query.set('format', format)
  return withQuery('/api/dashboards/case-task/export', query)
}

export function executivePath(filters: DashboardFilters): string {
  return withQuery('/api/dashboards/executive', filterParams(filters))
}

export function executiveExportPath(filters: DashboardFilters, format: ExportFormat): string {
  const query = filterParams(filters)
  query.set('format', format)
  return withQuery('/api/dashboards/executive/export', query)
}

export function fetchCaseTask(view: CaseTaskViewName | null, filters: DashboardFilters, cursor: string | null, signal?: AbortSignal): Promise<CaseTaskDashboard> {
  return useApi().get<CaseTaskDashboard>(caseTaskPath(view, filters, cursor), signal === undefined ? undefined : { signal })
}

export function fetchExecutive(filters: DashboardFilters, signal?: AbortSignal): Promise<ExecutiveDashboard> {
  return useApi().get<ExecutiveDashboard>(executivePath(filters), signal === undefined ? undefined : { signal })
}

export function downloadExport(path: string): Promise<DownloadedFile> {
  return useApi().download(path)
}

/** Saves a downloaded file through a temporary link, as the browser's own download would. */
export function saveFile(file: DownloadedFile, fallbackName: string): void {
  const url = URL.createObjectURL(file.blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.fileName ?? fallbackName
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export interface ListLink {
  path: string
  query: Record<string, string>
}

/** The filters a drill-down link carries to a list (E11-R02); `status` is the case's, which the task list does not filter on. */
function listQuery(filters: DashboardFilters, base: Record<string, string>, target: 'cases' | 'tasks'): Record<string, string> {
  const query: Record<string, string> = { ...base }
  const pairs: [string, string][] = [
    ['branchId', filters.branchId],
    ['productProviderId', filters.productProviderId],
    ['caseType', filters.caseType],
  ]
  if (target === 'cases') {
    pairs.push(['status', filters.status])
    pairs.push(['sort', filters.sort])
  } else if (filters.sort === 'dueDate') {
    pairs.push(['sort', 'dueDate'])
  }
  for (const [key, value] of pairs) {
    if (value !== '' && query[key] === undefined) {
      query[key] = value
    }
  }
  return query
}

export function myCasesLink(filters: DashboardFilters, group: DueGroup | null): ListLink {
  return { path: '/cases', query: listQuery(filters, group === null ? { assignee: 'me' } : { assignee: 'me', due: group }, 'cases') }
}

export function myTasksLink(filters: DashboardFilters, group: DueGroup | null): ListLink {
  return { path: '/tasks', query: listQuery(filters, group === null ? { view: 'mine' } : { view: 'mine', due: group }, 'tasks') }
}

export function initiatedCasesLink(filters: DashboardFilters, patch: { due?: DueGroup; status?: string }): ListLink {
  const base: Record<string, string> = { initiatedBy: 'me' }
  if (patch.due !== undefined) {
    base['due'] = patch.due
  }
  if (patch.status !== undefined) {
    base['status'] = patch.status
  }
  return { path: '/cases', query: listQuery(filters, base, 'cases') }
}

/** The cases created in the range in a branch and for a provider (the new cases table, E11-R07). */
export function newCasesLink(filters: DashboardFilters, applied: AppliedFilters, row: { branchId: string | null; productProviderId: string | null; caseType?: string }): ListLink {
  const base: Record<string, string> = { view: 'all', createdFrom: applied.from, createdTo: applied.to }
  if (row.branchId !== null) {
    base['branchId'] = row.branchId
  }
  if (row.productProviderId !== null) {
    base['productProviderId'] = row.productProviderId
  }
  if (row.caseType !== undefined) {
    base['caseType'] = row.caseType
  }
  return { path: '/cases', query: listQuery(filters, base, 'cases') }
}

/**
 * The cases behind one of the case-state counts (BRS v1.6 FR01.3, E11-R02): the open cases in a status, the open cases in
 * the Breached due group, or the cases completed in the range the dashboard applied, with the dashboard's filters.
 */
export function caseStateLink(filters: DashboardFilters, applied: AppliedFilters, state: CaseState): ListLink {
  const base: Record<string, string> = { view: 'all' }
  if (state === 'notYetStarted') {
    base['status'] = 'NotYetStarted'
  } else if (state === 'inProgress') {
    base['status'] = 'InProgress'
  } else if (state === 'slaBreached') {
    base['due'] = 'Breached'
  } else {
    base['completedFrom'] = applied.from
    base['completedTo'] = applied.to
  }
  return { path: '/cases', query: listQuery(filters, base, 'cases') }
}

/**
 * The caller's own cases in a state (the "My cases (assigned)" tiles of the own-work view, frame 55b): Not Yet Started and
 * In Progress now, or completed in the range the API applied.
 */
export function myCaseStateLink(filters: DashboardFilters, applied: AppliedFilters, state: Exclude<CaseState, 'slaBreached'>): ListLink {
  const base: Record<string, string> = { assignee: 'me' }
  if (state === 'notYetStarted') {
    base['status'] = 'NotYetStarted'
  } else if (state === 'inProgress') {
    base['status'] = 'InProgress'
  } else {
    base['completedFrom'] = applied.from
    base['completedTo'] = applied.to
  }
  return { path: '/cases', query: listQuery(filters, base, 'cases') }
}

/** The team's tasks in a branch and for a provider, or those breaching their SLA (E11-R07). */
export function teamTasksLink(filters: DashboardFilters, row: { branchId: string | null; productProviderId: string | null }, breached = false): ListLink {
  const base: Record<string, string> = { view: 'team' }
  if (row.branchId !== null) {
    base['branchId'] = row.branchId
  }
  if (row.productProviderId !== null) {
    base['productProviderId'] = row.productProviderId
  }
  if (breached) {
    base['due'] = 'Breached'
  }
  return { path: '/tasks', query: listQuery(filters, base, 'tasks') }
}

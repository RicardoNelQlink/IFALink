import { inlineRefusal, useApi } from '../../api/client'
import { apiPath } from '../../api/path'

/** A row of `GET /api/cases` (E04-R08): the columns the list shows, enumerations by name. */
export interface CaseListItem {
  id: string
  caseNumber: string
  caseType: string
  status: string
  title: string
  policyId: string | null
  policyNumber: string | null
  clientSurname: string | null
  productProviderId: string | null
  providerName: string | null
  branchId: string | null
  branchName: string | null
  assigneeUserId: string | null
  assigneeName: string | null
  priority: string
  createdAt: string
  /** The servicing type of a Servicing case (E07-R04); null for every other type. */
  servicingTypeId: string | null
  servicingTypeName: string | null
  closedAsNtu: boolean
  ntuReasonCategory: string | null
  ntuReasonText: string | null
  /** A Membership case's outcome, its application's decision (`Approved` or `Rejected`); null while undecided and for every other type. */
  membershipOutcome: string | null
  /**
   * The earliest due date (`yyyy-MM-dd`) among the case's open tasks; for a Servicing or Quotes case its own case due date
   * (E05-R18). Null when there is none.
   */
  dueDate: string | null
  /** True when an open task of the case has breached its SLA (E05-R10), or a Servicing or Quotes case its case SLA (E05-R18). */
  slaBreached: boolean
  version: number
}

export interface CasePageView {
  items: CaseListItem[]
  nextCursor: string | null
}

/** The filters of the list, as the route query holds them; an empty string is "not set". */
export interface CaseFilters {
  caseType: string
  status: string
  productProviderId: string
  branchId: string
  brokerConsultantStaffId: string
  marketingAssistantStaffId: string
  createdFrom: string
  createdTo: string
  /** The completion date range (`yyyy-MM-dd`, inclusive); only Completed cases are listed with it (the Completed count of the Operational Manager view, E11-R02). */
  completedFrom: string
  completedTo: string
  closedAsNtu: boolean
  /** `true`, `false` or empty (any): whether an open task of the case has breached its SLA. */
  slaBreached: string
  /** True lists the cases the caller holds (`assignee=me`). */
  mine: boolean
  /** A dashboard due group (Breached, DueToday, DueThisWeek, Later or NoSla); empty is any (E11-R02). */
  due: string
  /** True lists the cases the caller's staff record initiated (`initiatedBy=me`). */
  initiatedByMe: boolean
  /** `Approved` or `Rejected`, or empty (any): the Membership cases whose application was decided that way (IFALink-k5b). */
  membershipOutcome: string
  /**
   * E04-R03, frame 03 ("Filter by case ID, client or policy"): text the API looks for in the case number, title, description
   * and legacy case number, and in the case's policy (policy number, client surname, policy ID); empty is no search.
   */
  search: string
  /** A sort field with `-` for descending; empty is the API default (newest first). */
  sort: string
}

export const CASE_PAGE_SIZE = 50

/** The longest search the API takes (the longest case title, E04-R06). */
export const CASE_SEARCH_MAX_LENGTH = 200

export const SORT_FIELDS = ['created', 'priority', 'status', 'caseNumber', 'dueDate', 'slaBreach'] as const

export const CASE_SLA_OPTIONS = [
  { value: '', label: 'Any SLA state' },
  { value: 'true', label: 'SLA breached' },
  { value: 'false', label: 'SLA not breached' },
] as const

export const CASE_OUTCOME_OPTIONS = [
  { value: '', label: 'Any Membership outcome' },
  { value: 'Approved', label: 'Membership approved' },
  { value: 'Rejected', label: 'Membership rejected' },
] as const

export const CASE_TYPE_OPTIONS = [
  { value: '', label: 'All types' },
  { value: 'NewBusiness', label: 'New Business' },
  { value: 'Increase', label: 'Increase' },
  { value: 'Servicing', label: 'Servicing' },
  { value: 'Quotes', label: 'Quotes' },
  { value: 'Membership', label: 'Membership' },
] as const

export const CASE_STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'NotYetStarted', label: 'Not Yet Started' },
  { value: 'InProgress', label: 'In Progress' },
  { value: 'Completed', label: 'Completed' },
  { value: 'Cancelled', label: 'Cancelled' },
] as const

export function typeLabel(value: string): string {
  return CASE_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value
}

export function statusLabel(value: string): string {
  return CASE_STATUS_OPTIONS.find((option) => option.value === value)?.label ?? value
}

export function caseListPath(filters: CaseFilters, cursor: string | null): string {
  const params = new URLSearchParams({ limit: String(CASE_PAGE_SIZE) })
  const pairs: [string, string][] = [
    ['caseType', filters.caseType],
    ['status', filters.status],
    ['productProviderId', filters.productProviderId],
    ['branchId', filters.branchId],
    ['brokerConsultantStaffId', filters.brokerConsultantStaffId],
    ['marketingAssistantStaffId', filters.marketingAssistantStaffId],
    ['createdFrom', filters.createdFrom],
    ['createdTo', filters.createdTo],
    ['completedFrom', filters.completedFrom],
    ['completedTo', filters.completedTo],
    ['slaBreached', filters.slaBreached],
    ['due', filters.due],
    ['membershipOutcome', filters.membershipOutcome],
    ['search', filters.search],
    ['sort', filters.sort],
  ]
  for (const [key, value] of pairs) {
    if (value !== '') {
      params.set(key, value)
    }
  }
  if (filters.mine) {
    params.set('assignee', 'me')
  }
  if (filters.initiatedByMe) {
    params.set('initiatedBy', 'me')
  }
  if (filters.closedAsNtu) {
    params.set('closedAsNtu', 'true')
  }
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return `/api/cases?${params.toString()}`
}

export function listCases(filters: CaseFilters, cursor: string | null, signal?: AbortSignal): Promise<CasePageView> {
  return useApi().get<CasePageView>(caseListPath(filters, cursor), signal === undefined ? undefined : { signal })
}

/** A user a case may be assigned to (`userId`, the display name and the role that makes them eligible). */
export interface AssigneeUserCandidate {
  userId: string
  displayName: string
  role: string
}

/**
 * One page of users (keyset paged), from both assignee-candidate endpoints. The API's `queues` is always empty (BRS v1.7, Q LINK
 * 28 November 2026: no queue-based allocation) and is not read.
 */
export interface AssigneeCandidatePage {
  items: AssigneeUserCandidate[]
  nextCursor: string | null
  /**
   * Client ruling 4b of 25 November 2026: true on the creation picker of a creator who is assigned the case themselves, whose
   * only item is that creator (none when they may not hold the case); absent or false on every other page.
   */
  assignsCaller?: boolean
}

export const CANDIDATE_PAGE_SIZE = 25

/** The case being created, for the assignee picker of the creation wizard (`case.create`). */
export interface CreationCandidateQuery {
  caseType: string
  policyId?: string
  brokerId?: string
  productProviderId?: string
  productId?: string
  search?: string
  cursor?: string | null
  limit?: number
}

/** The search, paging and limit parameters of an assignee picker read, as the case and task candidate endpoints take them. */
export function candidateParams(search: string | undefined, cursor: string | null | undefined, limit: number | undefined): URLSearchParams {
  const params = new URLSearchParams({ limit: String(limit ?? CANDIDATE_PAGE_SIZE) })
  if (search !== undefined && search.trim() !== '') {
    params.set('search', search.trim())
  }
  if (cursor !== undefined && cursor !== null) {
    params.set('cursor', cursor)
  }
  return params
}

/** `GET /api/cases/{id}/assignee-candidates` (`case.reassign`): who the case may be reassigned to. */
export function fetchReassignmentCandidates(caseId: string, query: { search?: string; cursor?: string | null; limit?: number } = {}, signal?: AbortSignal): Promise<AssigneeCandidatePage> {
  const params = candidateParams(query.search, query.cursor, query.limit)
  return useApi().get<AssigneeCandidatePage>(`${apiPath('/api/cases', caseId, 'assignee-candidates')}?${params.toString()}`, inlineRefusal(signal))
}

/** `GET /api/cases/assignee-candidates` (`case.create`): who a case about to be created may be assigned to. */
export function fetchCreationCandidates(query: CreationCandidateQuery, signal?: AbortSignal): Promise<AssigneeCandidatePage> {
  const params = candidateParams(query.search, query.cursor, query.limit)
  params.set('caseType', query.caseType)
  for (const [key, value] of [['policyId', query.policyId], ['brokerId', query.brokerId], ['productProviderId', query.productProviderId], ['productId', query.productId]] as const) {
    if (value !== undefined && value !== '') {
      params.set(key, value)
    }
  }
  return useApi().get<AssigneeCandidatePage>(`/api/cases/assignee-candidates?${params.toString()}`, inlineRefusal(signal))
}

/** What the assignee picker holds once a choice is made; names are shown, identifiers are sent. */
export interface AssigneeTarget {
  id: string
  name: string
}

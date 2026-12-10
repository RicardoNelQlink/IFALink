import { ApiError, useApi } from '../../api/client'
import { apiPath } from '../../api/path'
import type { HistoryEntry, Page } from '../cases/caseDetailApi'

/** A row of `GET /api/policies` (E03-R10): the columns the list shows, enumerations by name. */
export interface PolicyListItem {
  id: string
  policyId: number
  /** The policy ID as shown: six digits, zero-padded (E03-R02). */
  policyIdDisplay: string
  policyNumber: string | null
  policyOwnerInitials: string | null
  policyOwnerSurname: string | null
  lifeAssuredInitials: string | null
  lifeAssuredSurname: string | null
  legacyReference: string | null
  branchId: string | null
  brokerageId: string | null
  brokerId: string | null
  productProviderId: string | null
  productId: string | null
  status: string | null
  dateSubmitted: string | null
  dateAccepted: string | null
  /** "Monthly Premium (R)" as captured (E03-R07); null while it is not captured. */
  monthlyPremium: number | null
  /** "Annual Premium (R)" as captured (E03-R07); null while it is not captured. */
  annualPremium: number | null
}

export interface PolicyPageView {
  items: PolicyListItem[]
  nextCursor: string | null
  /** How many policies in the caller's scope match the search, whatever the page. */
  totalCount: number
}

/** A provider-specific capture field of a provider (E03-R19): the section heading, the field and whether it is required. */
export interface PolicyCaptureField {
  sectionCode: string
  fieldCode: string
  /** The request field that carries it, for example `escalationPct`. */
  fieldName: string
  isRequired: boolean
}

/** `GET /api/policies/{id}` (E03-R11): the whole record; names of the referenced records come from the lookups. */
export interface PolicyView {
  id: string
  policyId: number
  /** The policy ID as shown: six digits, zero-padded (E03-R02). */
  policyIdDisplay: string
  creationOrigin: string
  policyNumber: string | null
  branchId: string | null
  brokerageId: string | null
  brokerId: string | null
  brokerConsultantStaffId: string | null
  marketingAssistantStaffId: string | null
  productProviderId: string | null
  productId: string | null
  dateSubmitted: string | null
  dateAccepted: string | null
  dateOfCommencement: string | null
  lifeAssuredDateOfBirth: string | null
  isTrustOrCompanyOwned: boolean | null
  policyOwnerInitials: string | null
  policyOwnerSurname: string | null
  lifeAssuredInitials: string | null
  lifeAssuredSurname: string | null
  policyTermYears: number | null
  policyTermLegacy: string | null
  termNeedsCorrection: boolean
  monthlyPremium: number | null
  annualPremium: number | null
  singleInvestmentAmount: number | null
  isSubmitted: boolean
  groupSchemeId: string | null
  groupSchemeName: string | null
  commissionSubtypeSanlamAd: string | null
  commissionSubtypeSanlamAh: string | null
  commissionSubtypeCadizAh: string | null
  sumAssured: number | null
  escalationPct: number | null
  commissionPctTakenByBroker: number | null
  status: string | null
  ntuReasonCategory: string | null
  ntuReasonText: string | null
  applicationRoute: string | null
  entryType: string | null
  comments: string | null
  outstandingRequirements: string | null
  other: string | null
  legacyReference: string | null
  createdAt: string
  lastUpdatedAt: string
  version: number
  /** The provider-specific sections of the policy's provider (E03-R19). */
  captureFields: PolicyCaptureField[]
}

/**
 * The fields the policy edit (`PUT /api/policies/{id}`, `policy.update`) and the direct creation (`POST /api/policies`,
 * `config.masterdata.manage`) send (E03-R04). A save replaces every field, so the screens send each one back.
 */
export interface PolicyFieldsInput {
  branchId: string | null
  brokerageId: string | null
  brokerId: string | null
  brokerConsultantStaffId: string | null
  marketingAssistantStaffId: string | null
  productProviderId: string | null
  productId: string | null
  dateSubmitted: string | null
  dateAccepted: string | null
  dateOfCommencement: string | null
  lifeAssuredDateOfBirth: string | null
  isTrustOrCompanyOwned: boolean | null
  policyOwnerInitials: string | null
  policyOwnerSurname: string | null
  lifeAssuredInitials: string | null
  lifeAssuredSurname: string | null
  policyNumber: string | null
  policyTermYears: number | null
  monthlyPremium: number | null
  annualPremium: number | null
  singleInvestmentAmount: number | null
  isSubmitted: boolean
  groupSchemeId: string | null
  commissionSubtypeSanlamAd: string | null
  commissionSubtypeSanlamAh: string | null
  commissionSubtypeCadizAh: string | null
  sumAssured: number | null
  escalationPct: number | null
  commissionPctTakenByBroker: number | null
  status: string | null
  ntuReasonCategory: string | null
  ntuReasonText: string | null
  applicationRoute: string | null
  entryType: string | null
  comments: string | null
  outstandingRequirements: string | null
  other: string | null
  legacyReference: string | null
}

/** The confirmation of the duplicate warning (E03-R08): the reason, and the fingerprint the warning returned. */
export interface DuplicateConfirmation {
  reason: string
  candidateFingerprint: string
}

/** A matching policy the caller may see, as the duplicate warning lists it. */
export interface DuplicateCandidate {
  id: string
  policyId: number
  policyIdDisplay: string
  policyNumber: string | null
  status: string | null
}

/**
 * The duplicate warning (409 `policy.duplicate-warning`, E03-R08): another active policy of the provider holds the policy
 * number. The candidates are the matches within the caller's scope only; there may be none listed.
 */
export interface DuplicateWarning {
  rule: string
  message: string
  candidateFingerprint: string
  candidates: DuplicateCandidate[]
}

/** The duplicate warning of a refused save, or null when the refusal was something else. */
export function duplicateWarningOf(error: unknown): DuplicateWarning | null {
  if (!(error instanceof ApiError) || error.code !== 'policy.duplicate-warning') {
    return null
  }
  const warning = error.problem['warning']
  if (typeof warning !== 'object' || warning === null) {
    return null
  }
  const value = warning as Partial<DuplicateWarning>
  if (typeof value.candidateFingerprint !== 'string') {
    return null
  }
  return {
    rule: typeof value.rule === 'string' ? value.rule : '',
    message: typeof value.message === 'string' ? value.message : 'Another active policy of this product provider has this policy number.',
    candidateFingerprint: value.candidateFingerprint,
    candidates: Array.isArray(value.candidates) ? value.candidates : [],
  }
}

/** The fields of a policy as an edit sends them back. */
export function fieldsOf(view: PolicyView): PolicyFieldsInput {
  return {
    branchId: view.branchId,
    brokerageId: view.brokerageId,
    brokerId: view.brokerId,
    brokerConsultantStaffId: view.brokerConsultantStaffId,
    marketingAssistantStaffId: view.marketingAssistantStaffId,
    productProviderId: view.productProviderId,
    productId: view.productId,
    dateSubmitted: view.dateSubmitted,
    dateAccepted: view.dateAccepted,
    dateOfCommencement: view.dateOfCommencement,
    lifeAssuredDateOfBirth: view.lifeAssuredDateOfBirth,
    isTrustOrCompanyOwned: view.isTrustOrCompanyOwned,
    policyOwnerInitials: view.policyOwnerInitials,
    policyOwnerSurname: view.policyOwnerSurname,
    lifeAssuredInitials: view.lifeAssuredInitials,
    lifeAssuredSurname: view.lifeAssuredSurname,
    policyNumber: view.policyNumber,
    policyTermYears: view.policyTermYears,
    monthlyPremium: view.monthlyPremium,
    annualPremium: view.annualPremium,
    singleInvestmentAmount: view.singleInvestmentAmount,
    isSubmitted: view.isSubmitted,
    groupSchemeId: view.groupSchemeId,
    commissionSubtypeSanlamAd: view.commissionSubtypeSanlamAd,
    commissionSubtypeSanlamAh: view.commissionSubtypeSanlamAh,
    commissionSubtypeCadizAh: view.commissionSubtypeCadizAh,
    sumAssured: view.sumAssured,
    escalationPct: view.escalationPct,
    commissionPctTakenByBroker: view.commissionPctTakenByBroker,
    status: view.status,
    ntuReasonCategory: view.ntuReasonCategory,
    ntuReasonText: view.ntuReasonText,
    applicationRoute: view.applicationRoute,
    entryType: view.entryType,
    comments: view.comments,
    outstandingRequirements: view.outstandingRequirements,
    other: view.other,
    legacyReference: view.legacyReference,
  }
}

/** Empty fields, for the direct creation. */
export function emptyFields(): PolicyFieldsInput {
  return {
    branchId: null,
    brokerageId: null,
    brokerId: null,
    brokerConsultantStaffId: null,
    marketingAssistantStaffId: null,
    productProviderId: null,
    productId: null,
    dateSubmitted: null,
    dateAccepted: null,
    dateOfCommencement: null,
    lifeAssuredDateOfBirth: null,
    isTrustOrCompanyOwned: null,
    policyOwnerInitials: null,
    policyOwnerSurname: null,
    lifeAssuredInitials: null,
    lifeAssuredSurname: null,
    policyNumber: null,
    policyTermYears: null,
    monthlyPremium: null,
    annualPremium: null,
    singleInvestmentAmount: null,
    isSubmitted: false,
    groupSchemeId: null,
    commissionSubtypeSanlamAd: null,
    commissionSubtypeSanlamAh: null,
    commissionSubtypeCadizAh: null,
    sumAssured: null,
    escalationPct: null,
    commissionPctTakenByBroker: null,
    status: null,
    ntuReasonCategory: null,
    ntuReasonText: null,
    applicationRoute: null,
    entryType: null,
    comments: null,
    outstandingRequirements: null,
    other: null,
    legacyReference: null,
  }
}

/** `PUT /api/policies/{id}` (`policy.update`): the fields, the version read, and a duplicate confirmation when one was asked for. */
export function updatePolicy(id: string, fields: PolicyFieldsInput, version: number, duplicateConfirmation?: DuplicateConfirmation): Promise<PolicyView> {
  return useApi().put<PolicyView>(apiPath('/api/policies', id), { ...fields, version, ...(duplicateConfirmation === undefined ? {} : { duplicateConfirmation }) })
}

/** `POST /api/policies` (`config.masterdata.manage`, OI-31): the System Administrator's direct creation with its reason. */
export function createPolicy(fields: PolicyFieldsInput, reason: string, duplicateConfirmation?: DuplicateConfirmation): Promise<PolicyView> {
  return useApi().post<PolicyView>('/api/policies', { ...fields, reason, ...(duplicateConfirmation === undefined ? {} : { duplicateConfirmation }) })
}

/** `GET /api/policies/capture-fields` (E03-R19): the provider-specific sections of a provider. */
export function listCaptureFields(productProviderId: string, signal?: AbortSignal): Promise<PolicyCaptureField[]> {
  const params = new URLSearchParams({ productProviderId })
  return useApi().get<PolicyCaptureField[]>(`/api/policies/capture-fields?${params.toString()}`, signal === undefined ? undefined : { signal })
}

/** A policy ID as the screens show it when only the number is at hand: six digits, zero-padded (E03-R02, OI-109). */
export function formatPolicyId(policyId: number): string {
  return String(policyId).padStart(6, '0')
}

/** `GET /api/policies/{id}/cases` (E03-AC07). */
export interface PolicyCaseItem {
  id: string
  caseNumber: string
  caseType: string
  status: string
  title: string
  assigneeUserId: string | null
  assigneeName: string | null
  createdAt: string
  completedAt: string | null
}

/** `GET /api/policies/{id}/tasks`. */
export interface PolicyTaskItem {
  id: string
  taskNumber: string
  title: string
  caseId: string
  caseNumber: string
  status: string
  assigneeUserId: string | null
  assigneeName: string | null
  dueDate: string | null
  isSlaBreached: boolean
  completedAt: string | null
}

/** `GET /api/policies/{id}/comments`: comments aggregated from the policy's cases and their tasks. */
export interface PolicyCommentItem {
  id: string
  caseId: string
  caseNumber: string
  taskId: string | null
  taskNumber: string | null
  commentText: string
  createdByUserId: string
  createdByName: string | null
  createdAt: string
}

export const POLICY_PAGE_SIZE = 50
export const POLICY_TAB_PAGE_SIZE = 25

/** The filters of the list, as the route query holds them; an empty string is "not set". */
export interface PolicyFilters {
  policyId: string
  policyNumber: string
  legacyReference: string
  client: string
  match: string
  brokerId: string
  brokerageId: string
  branchId: string
  productProviderId: string
  productId: string
  status: string
  from: string
  to: string
  sort: string
}

export const FILTER_KEYS = ['policyId', 'policyNumber', 'legacyReference', 'client', 'match', 'brokerId', 'brokerageId', 'branchId', 'productProviderId', 'productId', 'status', 'from', 'to', 'sort'] as const satisfies readonly (keyof PolicyFilters)[]

/** The sort fields the API offers, `-` for descending (E03-R10). */
export const POLICY_SORT_FIELDS = ['policyId', 'dateSubmitted', 'policyOwnerSurname', 'status'] as const

/**
 * The nine policy statuses (E03-R13), by API name, with the full label and short code, for reading and filtering. Upgrade is
 * historical only: shown for migrated policies, never offered to set (see `SELECTABLE_POLICY_STATUS_OPTIONS`).
 */
export const POLICY_STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'Accepted', label: 'Accepted' },
  { value: 'Lapse', label: 'Lapse' },
  { value: 'Outstanding', label: 'Outstanding (O)' },
  { value: 'FinalOffer', label: 'Final Offer (FO)' },
  { value: 'OutstandingFinalOffer', label: 'Outstanding Final Offer (O FO)' },
  { value: 'OutstandingParked', label: 'Outstanding Parked (OP)' },
  { value: 'Upgrade', label: 'Upgrade' },
  { value: 'NotTakenUp', label: 'Not Taken Up (NTU)' },
  { value: 'Cancelled', label: 'Cancelled' },
] as const

/**
 * The statuses a user may set (E03-R13, E03-AC18): every status except Upgrade. Cancelled is accepted by the API only on an
 * Accepted policy (E03-AC19, OI-114).
 */
export const SELECTABLE_POLICY_STATUS_OPTIONS = POLICY_STATUS_OPTIONS.filter((option) => option.value !== '' && option.value !== 'Upgrade')

export const MATCH_OPTIONS = [
  { value: '', label: 'Contains' },
  { value: 'prefix', label: 'Starts with' },
] as const

/** How a policy was created (`creation_origin`, domain model 7.1), in the words of E03 section 8 rather than the stored value. */
const CREATION_ORIGIN_LABELS: Readonly<Record<string, string>> = {
  NewBusinessCase: 'New Business case',
  ServicingCase: 'Servicing case',
  Administrator: 'Created directly by the System Administrator',
  Import: 'Historical import',
}

/** The creation origin as the policy screen shows it; a value the screen does not know is shown as stored, so nothing is hidden. */
export function creationOriginLabel(origin: string | null): string {
  return origin === null || origin === '' ? '–' : (CREATION_ORIGIN_LABELS[origin] ?? origin)
}

export function policyStatusLabel(status: string | null): string {
  return status === null ? 'No status' : (POLICY_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status)
}

export function policyListPath(filters: PolicyFilters, cursor: string | null): string {
  const params = new URLSearchParams({ limit: String(POLICY_PAGE_SIZE) })
  for (const key of FILTER_KEYS) {
    const value = filters[key]
    if (value !== '') {
      params.set(key, value)
    }
  }
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return `/api/policies?${params.toString()}`
}

export function listPolicies(filters: PolicyFilters, cursor: string | null, signal?: AbortSignal): Promise<PolicyPageView> {
  return useApi().get<PolicyPageView>(policyListPath(filters, cursor), signal === undefined ? undefined : { signal })
}

export function getPolicy(id: string, signal?: AbortSignal): Promise<PolicyView> {
  return useApi().get<PolicyView>(apiPath('/api/policies', id), signal === undefined ? undefined : { signal })
}

function tabPath(id: string, tab: string, cursor: string | null): string {
  const params = new URLSearchParams({ limit: String(POLICY_TAB_PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return `${apiPath('/api/policies', id, tab)}?${params.toString()}`
}

function tabOptions(signal?: AbortSignal): { signal: AbortSignal } | undefined {
  return signal === undefined ? undefined : { signal }
}

export function listPolicyCases(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<PolicyCaseItem>> {
  return useApi().get<Page<PolicyCaseItem>>(tabPath(id, 'cases', cursor), tabOptions(signal))
}

export function listPolicyTasks(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<PolicyTaskItem>> {
  return useApi().get<Page<PolicyTaskItem>>(tabPath(id, 'tasks', cursor), tabOptions(signal))
}

export function listPolicyComments(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<PolicyCommentItem>> {
  return useApi().get<Page<PolicyCommentItem>>(tabPath(id, 'comments', cursor), tabOptions(signal))
}

export function listPolicyHistory(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<HistoryEntry>> {
  return useApi().get<Page<HistoryEntry>>(tabPath(id, 'history', cursor), tabOptions(signal))
}

/** The values of the increase fields (domain model 7.2): the premiums as entered, the escalation % as a fraction. */
export interface PolicyIncreaseFigures {
  monthlyPremium: number | null
  annualPremium: number | null
  singleInvestmentAmount: number | null
  sumAssured: number | null
  escalationPct: number | null
}

/**
 * One submitted increase of the policy (E03-R12): its case, each field before and after, the changed fields, and its dates. The
 * case is null once retention has deleted it; the increase stays with its policy (ADR-0030).
 */
export interface PolicyIncreaseItem {
  id: string
  caseId: string | null
  caseNumber: string | null
  before: PolicyIncreaseFigures
  after: PolicyIncreaseFigures
  changedFields: string[]
  increaseCommencementDate: string | null
  capturedAt: string
}

/** `GET /api/policies/{id}/increases` (`content.view`, scoped): the policy's increase history, newest first. */
export function listPolicyIncreases(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<PolicyIncreaseItem>> {
  return useApi().get<Page<PolicyIncreaseItem>>(tabPath(id, 'increases', cursor), tabOptions(signal))
}

const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * An amount in rand as OI-58 sets it, "R 1 234.56": a space between thousands and a full stop before the cents; a dash
 * when there is none.
 */
export function formatRand(value: number | null): string {
  if (value === null) {
    return '–'
  }
  const text = amount.format(Math.abs(value)).replaceAll(',', ' ')
  return value < 0 ? `-R ${text}` : `R ${text}`
}

/** The client of a policy: the owner, or the life assured when the owner has no surname (E03-R01). */
export function clientName(owner: { initials: string | null; surname: string | null }, lifeAssured: { initials: string | null; surname: string | null }): string {
  const person = owner.surname !== null && owner.surname !== '' ? owner : lifeAssured
  const text = [person.initials, person.surname].filter((part): part is string => part !== null && part !== '').join(' ')
  return text === '' ? '–' : text
}

import { inlineRefusal, useApi } from '../../api/client'
import { apiPath } from '../../api/path'

/**
 * A document the application needs or may carry (E08-R03), whether the case holds one and, when it does, the file name of the
 * one added last (Figma frame 10).
 */
export interface MembershipDocumentRequirement {
  code: string
  name: string
  documentTypeId: string | null
  required: boolean
  uploaded: boolean
  fileName: string | null
}

/**
 * The notice that a brokerage with the FSP registration number already exists (E08-R06). A capturer outside the
 * brokerage's scope gets `exists` alone: the identifier, code and name are null and nothing is linked on screen.
 */
export interface ExistingBrokerageNotice {
  exists: boolean
  brokerageId: string | null
  code: string | null
  name: string | null
}

/**
 * The warning that a broker with the application's identity number already exists (E08-R11): an approval links the application
 * to that broker and updates it. A caller who may not see the broker gets `exists` and `hasMembershipNumber` alone; for any other
 * the broker, whether its branch or brokerage differs from the application's (it keeps its own), its branch, and `isActive`:
 * false for an inactive broker, which the approval reactivates (BA ruling of 2 November 2026; IFALink-k4d).
 */
export interface ExistingBrokerNotice {
  exists: boolean
  brokerId: string | null
  code: string | null
  name: string | null
  hasMembershipNumber: boolean
  branchDiffers: boolean | null
  brokerageDiffers: boolean | null
  branchId: string | null
  branchName: string | null
  brokerageId: string | null
  isActive: boolean | null
}

/**
 * One capture field as the membership form's extraction left it (E06-R06, E08-R04): `status` is Extracted, NotFound or
 * Invalid as the read found it, or Manual when the form's template does not map the field; `message` says why it is
 * flagged; `extractedValue` is the text read; `source` is Extracted when the value on screen is the form's.
 */
export interface MembershipFieldExtraction {
  code: string
  status: 'Extracted' | 'NotFound' | 'Invalid' | 'Manual'
  message: string | null
  extractedValue: string | null
  source: 'Extracted' | 'Manual'
}

/** The latest membership form's extraction as the screen carries it; its detail is `GET .../application/extraction`. */
export interface MembershipExtractionSummary {
  id: string
  status: 'Pending' | 'Extracted' | 'TemplateNotMatched' | 'Failed'
  message: string | null
  isConfirmed: boolean
  confirmedAt: string | null
  confirmedByUserId: string | null
  version: number
}

/** `GET`/`PUT /api/cases/{id}/membership`: the application as the capture screen shows it, enumerations by name. */
export interface MembershipApplicationView {
  exists: boolean
  id: string | null
  caseId: string
  status: string
  version: number | null
  branchId: string | null
  branchName: string | null
  brokerageName: string | null
  fspRegistrationNo: string | null
  businessEntityType: string | null
  businessEntityOther: string | null
  telephone: string | null
  fax: string | null
  physicalAddress: string | null
  physicalCode: string | null
  postalAddress: string | null
  postalCode: string | null
  firstNames: string | null
  surname: string | null
  knownAs: string | null
  title: string | null
  titleOther: string | null
  identityNumberType: string | null
  identityNumber: string | null
  dateOfBirth: string | null
  highestQualification: string | null
  dateOfEmployment: string | null
  statusInFsp: string | null
  cellPhone: string | null
  directOfficeNumber: string | null
  directFax: string | null
  email: string | null
  assistantEmail: string | null
  assistantFullNames: string | null
  assistantIdentityNumberType: string | null
  assistantIdentityNumber: string | null
  membershipNumber: string | null
  /** The reason of the Business Information Manager's decision: set for a rejection (E08-R08). */
  decisionReason: string | null
  decidedByUserId: string | null
  decidedAt: string | null
  /** The correction task of a requested correction, while one is open. */
  correctionTaskId: string | null
  isEditable: boolean
  existingBrokerage: ExistingBrokerageNotice | null
  /** Until the application is decided, the broker that already exists with its identity number (E08-R11). */
  existingBroker: ExistingBrokerNotice | null
  documents: MembershipDocumentRequirement[]
  /** The latest membership application form uploaded against the case, null when none (E08-R03, E08-R04). */
  extraction: MembershipExtractionSummary | null
  /** Per capture field, what the extraction found; empty until the form has been read as Extracted. */
  fieldExtractions: MembershipFieldExtraction[]
}

/** The editable fields as the API takes them; blank text is sent as null. */
export interface MembershipSaveBody {
  version: number | null
  branchId: string | null
  brokerageName: string | null
  fspRegistrationNo: string | null
  businessEntityType: string | null
  businessEntityOther: string | null
  telephone: string | null
  fax: string | null
  physicalAddress: string | null
  physicalCode: string | null
  postalAddress: string | null
  postalCode: string | null
  firstNames: string | null
  surname: string | null
  knownAs: string | null
  title: string | null
  titleOther: string | null
  identityNumberType: string | null
  identityNumber: string | null
  dateOfBirth: string | null
  highestQualification: string | null
  dateOfEmployment: string | null
  statusInFsp: string | null
  cellPhone: string | null
  directOfficeNumber: string | null
  directFax: string | null
  email: string | null
  assistantEmail: string | null
  assistantFullNames: string | null
  assistantIdentityNumberType: string | null
  assistantIdentityNumber: string | null
}

/** ADR-0067: the capture fields never written to an unsaved draft: the identity numbers, encrypted at column level (E14-R02). */
export const MEMBERSHIP_DRAFT_EXCLUDED: readonly string[] = ['identityNumber', 'assistantIdentityNumber']

export interface WarningConfirmation {
  rule: string
  reason: string
}

/**
 * The queue's reading of an application awaiting the Business Information Manager (Figma frame 10): New when submitted and
 * never returned, CorrectionSent while a General Assistant corrects it, AwaitingReview once submitted back.
 */
export type MembershipReviewState = 'New' | 'CorrectionSent' | 'AwaitingReview'

/** One application of `GET /api/membership/review-queue` (`membership.review`, IFALink-3uc). */
export interface MembershipQueueItem {
  caseId: string
  caseNumber: string
  title: string
  receivedAt: string
  /** The Membership case's status: NotYetStarted or InProgress (Figma frame 10). */
  caseStatus: string
  applicationId: string
  applicantName: string | null
  brokerageName: string | null
  status: string
  reviewState: MembershipReviewState
  version: number
}

/** One page of the review queue; `total` is the number of applications in the whole queue. */
export interface MembershipQueuePage {
  items: MembershipQueueItem[]
  nextCursor: string | null
  total: number
}

/**
 * `GET /api/membership/review-queue` (`membership.review`): the applications of the open Membership cases the caller holds
 * that await the reviewer, oldest received first, keyset paged, with the total of the whole queue.
 */
export function listReviewQueue(cursor: string | null, signal?: AbortSignal): Promise<MembershipQueuePage> {
  const query = cursor === null ? '' : `?${new URLSearchParams({ cursor }).toString()}`
  return useApi().get<MembershipQueuePage>(`/api/membership/review-queue${query}`, signal === undefined ? undefined : { signal })
}

/**
 * What the queue's status column shows for an application (Figma frame 10): "Correction requested" while a General Assistant
 * corrects it, otherwise the case status, In Progress or Not Yet Started.
 */
export function queueStatus(item: Pick<MembershipQueueItem, 'reviewState' | 'caseStatus'>): { status: string; label: string; tone: 'warning' | 'info' | 'neutral' } {
  if (item.reviewState === 'CorrectionSent') {
    return { status: 'CorrectionRequested', label: 'Correction requested', tone: 'warning' }
  }
  return item.caseStatus === 'InProgress'
    ? { status: 'InProgress', label: 'In Progress', tone: 'info' }
    : { status: item.caseStatus, label: item.caseStatus === 'NotYetStarted' ? 'Not Yet Started' : item.caseStatus, tone: 'neutral' }
}

/** The applicant as the review names them (Figma frames 10b, 10c): the first initial and the surname, "T. Mahlangu". */
export function applicantShortName(firstNames: string | null | undefined, surname: string | null | undefined): string | null {
  const last = surname?.trim() ?? ''
  const initial = firstNames?.trim().charAt(0) ?? ''
  if (last === '') {
    return initial === '' ? null : `${initial}.`
  }
  return initial === '' ? last : `${initial}. ${last}`
}

const CASES = '/api/cases'

/** 409 codes of a submission while the membership form's extraction is unfinished or unconfirmed (E08-R04, E06-AC04). */
export const EXTRACTION_PENDING = 'application.extraction-pending'
export const EXTRACTION_NOT_CONFIRMED = 'application.extraction-not-confirmed'

export function getMembership(caseId: string, signal?: AbortSignal): Promise<MembershipApplicationView> {
  return useApi().get<MembershipApplicationView>(apiPath(CASES, caseId, 'membership'), signal === undefined ? undefined : { signal })
}

export function saveMembership(caseId: string, body: MembershipSaveBody): Promise<MembershipApplicationView> {
  return useApi().put<MembershipApplicationView>(apiPath(CASES, caseId, 'membership'), body)
}

/**
 * `POST /api/cases/{id}/membership/submit` (`membership.capture`, E08-R07). A first submission names the Business
 * Information Manager (`assigneeUserId`); the resubmission of a requested correction omits it, the case keeps its BIM.
 */
export function submitMembership(
  caseId: string,
  version: number | null,
  warningConfirmations: WarningConfirmation[],
  assigneeUserId?: string,
): Promise<MembershipApplicationView> {
  return useApi().post<MembershipApplicationView>(apiPath(CASES, caseId, 'membership', 'submit'), {
    version,
    warningConfirmations,
    ...(assigneeUserId === undefined ? {} : { assigneeUserId }),
  })
}

/** `POST /api/cases/{id}/membership/approve` (`membership.review`, E08-R08). */
export function approveMembership(caseId: string, version: number): Promise<MembershipApplicationView> {
  return useApi().post<MembershipApplicationView>(apiPath(CASES, caseId, 'membership', 'approve'), { version })
}

/** `POST /api/cases/{id}/membership/reject` (`membership.review`): the reason is required (E08-AC09). */
export function rejectMembership(caseId: string, version: number, reason: string): Promise<MembershipApplicationView> {
  return useApi().post<MembershipApplicationView>(apiPath(CASES, caseId, 'membership', 'reject'), { version, reason })
}

/**
 * `POST /api/cases/{id}/membership/request-correction` (`membership.review`): the reason is required; the correction
 * task goes to the original capturer unless a General Assistant is named (E08-R08).
 */
export function requestMembershipCorrection(
  caseId: string,
  version: number,
  reason: string,
  assigneeUserId?: string,
): Promise<MembershipApplicationView> {
  return useApi().post<MembershipApplicationView>(apiPath(CASES, caseId, 'membership', 'request-correction'), {
    version,
    reason,
    ...(assigneeUserId === undefined ? {} : { assigneeUserId }),
  })
}

/** A General Assistant the correction task may be assigned to (E08-R08): an Executive Assistant with `membership.capture` in scope. */
export interface CorrectionCandidate {
  userId: string
  displayName: string
  role: string
}

/**
 * `GET /api/cases/{id}/membership/correction-candidates` (`membership.review`, IFALink-oeo): one keyset page of the General
 * Assistants, by display name, and `capturer`, the original capturer when they are one: the API's default.
 */
export interface CorrectionCandidatePage {
  items: CorrectionCandidate[]
  nextCursor: string | null
  capturer: CorrectionCandidate | null
}

export function fetchCorrectionCandidates(
  caseId: string,
  query: { search?: string; cursor?: string | null; limit?: number } = {},
  signal?: AbortSignal,
): Promise<CorrectionCandidatePage> {
  const params = new URLSearchParams({ limit: String(query.limit ?? 25) })
  if (query.search !== undefined && query.search.trim() !== '') {
    params.set('search', query.search.trim())
  }
  if (query.cursor !== undefined && query.cursor !== null) {
    params.set('cursor', query.cursor)
  }
  return useApi().get<CorrectionCandidatePage>(
    `${apiPath(CASES, caseId, 'membership', 'correction-candidates')}?${params.toString()}`,
    inlineRefusal(signal),
  )
}

/**
 * `GET /api/cases/{id}/membership/reviewer-candidates` (`membership.capture`, E08-R07): one keyset page of the Business
 * Information Managers the application may be submitted to, by display name, as the submission judges them. The capturer
 * chooses from this list whatever their role (client ruling 2 of 25 November 2026); the case creation picker's rule for a
 * creator assigned the case themselves (ruling 4b) does not apply to it. `capturer` is always null.
 */
export function fetchReviewerCandidates(
  caseId: string,
  query: { search?: string; cursor?: string | null; limit?: number } = {},
  signal?: AbortSignal,
): Promise<CorrectionCandidatePage> {
  const params = new URLSearchParams()
  if (query.search !== undefined && query.search !== '') {
    params.set('search', query.search)
  }
  if (query.limit !== undefined) {
    params.set('limit', String(query.limit))
  }
  if (query.cursor !== undefined && query.cursor !== null) {
    params.set('cursor', query.cursor)
  }
  return useApi().get<CorrectionCandidatePage>(
    `${apiPath(CASES, caseId, 'membership', 'reviewer-candidates')}?${params.toString()}`,
    inlineRefusal(signal),
  )
}

export const ENTITY_TYPES = [
  { value: 'RegisteredCompany', label: 'Registered company' },
  { value: 'SoleProprietor', label: 'Sole proprietor' },
  { value: 'Partnership', label: 'Partnership' },
  { value: 'CloseCorporation', label: 'Close corporation' },
  { value: 'Other', label: 'Other' },
] as const

export const TITLES = [
  { value: 'Mr', label: 'Mr' },
  { value: 'Mrs', label: 'Mrs' },
  { value: 'Ms', label: 'Ms' },
  { value: 'Miss', label: 'Miss' },
  { value: 'Other', label: 'Other' },
] as const

export const IDENTITY_TYPES = [
  { value: 'SouthAfricanId', label: 'South African ID' },
  { value: 'ForeignId', label: 'Foreign ID' },
  { value: 'Passport', label: 'Passport' },
] as const

export const STATUSES_IN_FSP = [
  { value: 'KeyIndividualPrincipal', label: 'Key Individual / Principal' },
  { value: 'RepresentativeSubAgent', label: 'Representative / Sub-agent' },
] as const

export function statusLabel(status: string): string {
  return status === 'SubmittedToBim'
    ? 'Submitted to BIM'
    : status === 'CorrectionRequested'
      ? 'Correction requested'
      : status
}

export function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' {
  return status === 'SubmittedToBim' || status === 'Approved'
    ? 'success'
    : status === 'Rejected'
      ? 'danger'
      : status === 'CorrectionRequested'
        ? 'warning'
        : 'info'
}

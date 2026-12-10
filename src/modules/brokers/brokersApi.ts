import { useApi } from '../../api/client'
import { apiPath } from '../../api/path'
import type { Page } from '../cases/caseDetailApi'
import type { PolicyPageView } from '../policies/policiesApi'

/** A master data record named in the header: its identifier, code and name. */
export interface BrokerReference {
  id: string
  code: string
  name: string
}

/** `GET /api/brokers/{id}/profile` (`content.view`, scoped; E09-R01): the header and the Broker Details tab. */
export interface BrokerProfile {
  id: string
  code: string
  displayName: string
  firstNames: string
  surname: string
  knownAs: string | null
  membershipNumber: string | null
  brokerage: BrokerReference
  branch: BrokerReference
  /** The brokerage's original branch (E09-R13); null while its branch has never changed. */
  originalBranch: BrokerReference | null
  brokerConsultant: BrokerReference | null
  marketingAssistant: BrokerReference | null
  classification: string | null
  status: string | null
  isActive: boolean
  statusInFsp: string | null
  email: string | null
  cellPhone: string | null
  telephone: string | null
  legacyReference: string | null
  /** The broker's contracts counted by status (E09-R01, BA ruling of 2 November 2026); counts only, under `content.view`. */
  contractSummary: BrokerContractSummary
}

/** The number of the broker's contracts in one status, the status by its API name. */
export interface BrokerContractStatusCount {
  status: string
  count: number
}

/** The contract summary of the profile header: the total, and the count of each status that has any, in the order of the status list. */
export interface BrokerContractSummary {
  total: number
  byStatus: BrokerContractStatusCount[]
}

/** `GET /api/brokers/{id}/cases`: a case linked to the broker. */
export interface BrokerCaseItem {
  id: string
  caseNumber: string
  caseType: string
  status: string
  title: string
  policyId: string | null
  assigneeUserId: string | null
  assigneeName: string | null
  createdAt: string
  completedAt: string | null
  /** A Membership case's outcome, its application's decision (`Approved` or `Rejected`); null while undecided and for every other type. */
  membershipOutcome: string | null
}

/** `GET /api/brokers/{id}/consent` (`relationship.remove_on_request`): a consent and its withdrawal. */
export interface BrokerConsentItem {
  id: string
  consentType: string
  givenAt: string
  sourceDocumentId: string
  withdrawnAt: string | null
  withdrawnByUserId: string | null
  withdrawnByName: string | null
}

/**
 * `POST /api/brokers/{id}/remove-relationship-information` (`relationship.remove_on_request`, E09-R10): what a removal on
 * request cleared. `alreadyRemoved` is true when nothing was left to clear and nothing was written.
 */
export interface BrokerRelationshipRemoval {
  brokerId: string
  requestReference: string
  alreadyRemoved: boolean
  additionalDetailsCleared: boolean
  childrenRemoved: number
  personalAssistantsRemoved: number
  productSplitsRemoved: number
  meetingNotesCleared: number
  trainingNotesCleared: number
  consentsWithdrawn: number
  popiaComplianceCleared: boolean
}

/** The longest request reference the API accepts. */
export const REQUEST_REFERENCE_MAX_LENGTH = 200

export const BROKER_TAB_PAGE_SIZE = 25

function tabPath(id: string, tab: string, cursor: string | null): string {
  const params = new URLSearchParams({ limit: String(BROKER_TAB_PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return `${apiPath('/api/brokers', id, tab)}?${params.toString()}`
}

function options(signal?: AbortSignal): { signal: AbortSignal } | undefined {
  return signal === undefined ? undefined : { signal }
}

export function getBrokerProfile(id: string, signal?: AbortSignal): Promise<BrokerProfile> {
  return useApi().get<BrokerProfile>(apiPath('/api/brokers', id, 'profile'), options(signal))
}

/** The titles the API takes for a broker (domain model 4.5); `Other` goes with `titleOther`. */
export const BROKER_TITLES = ['Mr', 'Mrs', 'Ms', 'Miss', 'Other'] as const

/**
 * `GET /api/brokers/{id}` (`content.view`, scoped; E09-R03, W082): the 35 fields of Broker Details in the order of the BRS, after
 * the identifier, code, version and active flag, with `titleOther` after the title and `popiaConsentDate` after the POPIA tick
 * box. Dates are `yyyy-mm-dd`, empty values null. The identity numbers arrive masked to their last four characters.
 */
export interface BrokerDetails {
  id: string
  code: string
  version: number
  isActive: boolean
  title: string | null
  titleOther: string | null
  firstNames: string
  surname: string
  knownAs: string | null
  brokerage: BrokerReference
  principal: string | null
  popiaCompliant: boolean
  popiaConsentDate: string | null
  dateOfBirth: string | null
  identityNumber: string | null
  fspNumber: string | null
  membershipNumber: string | null
  dateAccepted: string | null
  classification: BrokerReference | null
  status: BrokerReference | null
  brokerRating: string | null
  area: string | null
  postalAddress: string | null
  physicalAddress: string | null
  postalCode: string | null
  telephone: string | null
  cellPhone: string | null
  fax: string | null
  email: string | null
  assistantFullNames: string | null
  assistantIdNumber: string | null
  emailAssistant: string | null
  brokerConsultant: BrokerReference | null
  bcAsOf: string | null
  marketingAssistant: BrokerReference | null
  sendSms: boolean
  smsCom: boolean
  smsCell: boolean
  referredBy: string | null
  comment: string | null
  brokersPerBrokerage: number
}

/** The body of `PUT /api/brokers/{id}` (`broker.manage`): a full replace, so every field is sent; one left out is cleared. */
export interface BrokerDetailsInput {
  version: number
  title: string | null
  titleOther: string | null
  firstNames: string
  surname: string
  knownAs: string | null
  brokerageId: string
  principal: string | null
  popiaCompliant: boolean
  popiaConsentDate: string | null
  dateOfBirth: string | null
  fspNumber: string | null
  dateAccepted: string | null
  classificationId: string | null
  statusId: string | null
  brokerRating: string | null
  area: string | null
  postalAddress: string | null
  physicalAddress: string | null
  postalCode: string | null
  telephone: string | null
  cellPhone: string | null
  fax: string | null
  email: string | null
  assistantFullNames: string | null
  emailAssistant: string | null
  brokerConsultantStaffId: string | null
  bcAsOf: string | null
  marketingAssistantStaffId: string | null
  sendSms: boolean
  smsCom: boolean
  smsCell: boolean
  referredBy: string | null
  comment: string | null
}

export function getBrokerDetails(id: string, signal?: AbortSignal): Promise<BrokerDetails> {
  return useApi().get<BrokerDetails>(apiPath('/api/brokers', id), options(signal))
}

/** The identity numbers in clear (E09-R11): each read is recorded in the audit trail by the API. Never keep the answer. */
export interface BrokerIdentityNumbers {
  id: string
  identityNumber: string | null
  assistantIdNumber: string | null
}

export function getBrokerIdentityNumbers(id: string): Promise<BrokerIdentityNumbers> {
  return useApi().get<BrokerIdentityNumbers>(apiPath('/api/brokers', id, 'identity-numbers'))
}

export function saveBrokerDetails(id: string, input: BrokerDetailsInput): Promise<BrokerDetails> {
  return useApi().put<BrokerDetails>(apiPath('/api/brokers', id), input)
}

export function listBrokerCases(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<BrokerCaseItem>> {
  return useApi().get<Page<BrokerCaseItem>>(tabPath(id, 'cases', cursor), options(signal))
}

export function listBrokerPolicies(id: string, cursor: string | null, signal?: AbortSignal): Promise<PolicyPageView> {
  return useApi().get<PolicyPageView>(tabPath(id, 'policies', cursor), options(signal))
}

export function listBrokerConsent(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<BrokerConsentItem>> {
  return useApi().get<Page<BrokerConsentItem>>(tabPath(id, 'consent', cursor), options(signal))
}

/** Removes the broker's relationship information on the broker's request (E09-R10), irreversibly. */
export function removeBrokerRelationshipInformation(id: string, requestReference: string): Promise<BrokerRelationshipRemoval> {
  return useApi().post<BrokerRelationshipRemoval>(apiPath('/api/brokers', id, 'remove-relationship-information'), { requestReference })
}

/**
 * A field an event changed, as `GET /api/brokers/{id}/history` words it (IFALink-x1b): the field's label and its value before and
 * after as the screens show them, null for empty. `redacted` is true when the audit trail recorded the change without the value
 * (an identity number): both values are then null and the screen says only that it changed.
 */
export interface BrokerHistoryChange {
  field: string
  before: string | null
  after: string | null
  redacted: boolean
}

/**
 * An entry of the History tab (`content.view`, scoped; E09-R01, IFALink-x1b): a change to one of the hub's areas the user may read
 * (the API leaves out the areas whose permission the user does not hold). `area` names the area, `recordLabel` the record as its
 * screen names it (null for the broker's single Additional details record), `actionLabel` the action in words.
 */
export interface BrokerHistoryEntry {
  id: string
  occurredAt: string
  actorUserId: string | null
  actorName: string | null
  isCrossTenant: boolean
  entityType: string
  entityId: string | null
  area: string
  recordLabel: string | null
  action: string
  actionLabel: string
  reason: string | null
  changes: BrokerHistoryChange[]
}

/** `GET /api/brokers/{id}/active-policies` (`content.view`, scoped; IFALink-k2b): the broker's policies in force. */
export interface BrokerActivePolicies {
  activePolicies: number
}

export function getBrokerActivePolicies(id: string, signal?: AbortSignal): Promise<BrokerActivePolicies> {
  return useApi().get<BrokerActivePolicies>(apiPath('/api/brokers', id, 'active-policies'), options(signal))
}

/**
 * `GET /api/brokers/{id}/commission-summary` (`commission.calculate`, scoped; IFALink-k2b): the estimated IFAnet revenue of the broker's
 * policies accepted since `since` (1 March, the start of the tax year), and how many of them have a calculated record.
 */
export interface BrokerCommissionSummary {
  since: string
  estimatedIfanetRevenue: number
  policiesCounted: number
}

export function getBrokerCommissionSummary(id: string, signal?: AbortSignal): Promise<BrokerCommissionSummary> {
  return useApi().get<BrokerCommissionSummary>(apiPath('/api/brokers', id, 'commission-summary'), options(signal))
}

/** How many History events the hub's Recent activity card shows (BA ruling of 3 November 2026 on IFALink-k2a). */
export const RECENT_ACTIVITY_COUNT = 5

export function listBrokerRecentActivity(id: string, signal?: AbortSignal): Promise<Page<BrokerHistoryEntry>> {
  return useApi().get<Page<BrokerHistoryEntry>>(`${apiPath('/api/brokers', id, 'history')}?limit=${String(RECENT_ACTIVITY_COUNT)}`, options(signal))
}

export function listBrokerHistory(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<BrokerHistoryEntry>> {
  return useApi().get<Page<BrokerHistoryEntry>>(tabPath(id, 'history', cursor), options(signal))
}

/**
 * A warning returned with a capture that was saved (BA ruling 2 November 2026): `broker.consent-not-recorded` when the broker has
 * no consent record, so the information was captured without one. Empty on a read.
 */
export interface BrokerCaptureWarning {
  code: string
  message: string
}

/**
 * Whether the broker's relationship information may be captured (E09-R09, BA ruling 2 November 2026): `Given` while a consent
 * stands; `NotRecorded` when there is no consent record (captured with a warning); `Withdrawn` when it was withdrawn (refused).
 */
export type BrokerCaptureConsent = 'Given' | 'NotRecorded' | 'Withdrawn'

/** The age brackets of E09-R05 (OI-65), by the names the API takes. */
export type BrokerAgeBracket = 'Age18To35' | 'Age36To50' | 'Age51To59' | 'Age60Plus'

/**
 * The fields the Additional Details tab sends in `PUT /api/brokers/{id}/demographics`: every scalar section of the Additional
 * Broker Details (E09-R04, domain model 4.6; W078 and W083). A save replaces them all, so each section's form sends the others'
 * values as last read. Every field is optional; dates are `yyyy-mm-dd`; tick boxes are true or false; the Products and Services
 * totals are money and whole numbers. `version` is null on the first save.
 */
export interface BrokerDemographicsInput {
  preferredLanguage: string | null
  dietaryRequirements: string | null
  drinksPreference: string | null
  /** Null when it has not been recorded. */
  isSmoker: boolean | null
  qualifications: string | null
  maritalStatus: string | null
  spousePartnerName: string | null
  partnerDateOfBirth: string | null
  partnerOccupation: string | null
  weddingAnniversary: string | null
  previousOccupations: string | null
  whyFinancialAdviser: string | null
  whatKeepsMotivated: string | null
  challenges: string | null
  yearsInFinancialServices: string | null
  sportsHobbiesInterests: string | null
  targetMarketProfessional: boolean
  targetMarketSelfEmployed: boolean
  targetMarketExecutiveManagement: boolean
  targetMarketFarming: boolean
  targetMarketPensionerRetiree: boolean
  targetMarketArtisan: boolean
  targetMarketSales: boolean
  targetMarketProSportsman: boolean
  targetMarketAdministration: boolean
  targetMarketIsOther: boolean
  targetMarketOther: string | null
  marketProfileBusinessAssurance: boolean
  marketProfilePersonalLife: boolean
  marketProfilePreRetirement: boolean
  marketProfileEstatePlanning: boolean
  marketProfileInvestments: boolean
  marketProfilePostRetirement: boolean
  marketProfileGepf: boolean
  marketProfileNonUnderwritten: boolean
  marketProfileEb: boolean
  marketLanguageEnglish: boolean
  marketLanguageAfrikaans: boolean
  marketLanguageAfrican: boolean
  marketLanguageIsOther: boolean
  marketLanguageOther: string | null
  ageBracket: BrokerAgeBracket | null
  totalPremiumsLast12Months: number | null
  totalAssetsUnderAdvice: number | null
  totalClients: number | null
  totalFamilies: number | null
  /** Potential services are yes or no; null when not answered. */
  potentialShortTerm: boolean | null
  potentialGapCover: boolean | null
  potentialAstute: boolean | null
  additionalComments: string | null
  version: number | null
}

/**
 * `GET`/`PUT /api/brokers/{id}/demographics` (`relationship.manage`, scoped; E09-R04, W078 and W083): the scalar sections of the
 * Additional Details tab, the broker's consent state and, on a save, its warnings. `version` is null until the details are
 * first saved.
 */
export interface BrokerDemographics extends BrokerDemographicsInput {
  brokerId: string
  lastUpdatedAt: string | null
  consent: BrokerCaptureConsent
  warnings: BrokerCaptureWarning[]
}

export type BrokerChildGender = 'Male' | 'Female'

/** `/api/brokers/{id}/children` (`relationship.manage`): a child of the broker (domain model 4.7), every field optional. */
export interface BrokerChild {
  id: string
  brokerId: string
  name: string | null
  dateOfBirth: string | null
  gender: BrokerChildGender | null
  homeAddress: string | null
  version: number
  /** The warnings of the save that returned it; empty on a read. */
  warnings?: BrokerCaptureWarning[]
}

export interface BrokerChildInput {
  name: string | null
  dateOfBirth: string | null
  gender: BrokerChildGender | null
  homeAddress: string | null
  /** The version read; required on update, absent on add. */
  version?: number
}

/** `/api/brokers/{id}/personal-assistants` (`relationship.manage`): a personal assistant of the broker (domain model 4.7), every field optional. */
export interface BrokerPersonalAssistant {
  id: string
  brokerId: string
  name: string | null
  contactNumber: string | null
  email: string | null
  dateOfBirth: string | null
  role: string | null
  version: number
  /** The warnings of the save that returned it; empty on a read. */
  warnings?: BrokerCaptureWarning[]
}

export interface BrokerPersonalAssistantInput {
  name: string | null
  contactNumber: string | null
  email: string | null
  dateOfBirth: string | null
  role: string | null
  /** The version read; required on update, absent on add. */
  version?: number
}

export function getBrokerDemographics(id: string, signal?: AbortSignal): Promise<BrokerDemographics> {
  return useApi().get<BrokerDemographics>(apiPath('/api/brokers', id, 'demographics'), options(signal))
}

export function saveBrokerDemographics(id: string, input: BrokerDemographicsInput): Promise<BrokerDemographics> {
  return useApi().put<BrokerDemographics>(apiPath('/api/brokers', id, 'demographics'), input)
}

export function listBrokerChildren(id: string, signal?: AbortSignal): Promise<Page<BrokerChild>> {
  return useApi().get<Page<BrokerChild>>(apiPath('/api/brokers', id, 'children'), options(signal))
}

export function addBrokerChild(id: string, input: BrokerChildInput): Promise<BrokerChild> {
  return useApi().post<BrokerChild>(apiPath('/api/brokers', id, 'children'), input)
}

export function updateBrokerChild(id: string, childId: string, input: BrokerChildInput): Promise<BrokerChild> {
  return useApi().put<BrokerChild>(apiPath('/api/brokers', id, 'children', childId), input)
}

export async function removeBrokerChild(id: string, childId: string): Promise<void> {
  await useApi().delete<undefined>(apiPath('/api/brokers', id, 'children', childId))
}

export function listBrokerPersonalAssistants(id: string, signal?: AbortSignal): Promise<Page<BrokerPersonalAssistant>> {
  return useApi().get<Page<BrokerPersonalAssistant>>(apiPath('/api/brokers', id, 'personal-assistants'), options(signal))
}

export function addBrokerPersonalAssistant(id: string, input: BrokerPersonalAssistantInput): Promise<BrokerPersonalAssistant> {
  return useApi().post<BrokerPersonalAssistant>(apiPath('/api/brokers', id, 'personal-assistants'), input)
}

export function updateBrokerPersonalAssistant(id: string, assistantId: string, input: BrokerPersonalAssistantInput): Promise<BrokerPersonalAssistant> {
  return useApi().put<BrokerPersonalAssistant>(apiPath('/api/brokers', id, 'personal-assistants', assistantId), input)
}

export async function removeBrokerPersonalAssistant(id: string, assistantId: string): Promise<void> {
  await useApi().delete<undefined>(apiPath('/api/brokers', id, 'personal-assistants', assistantId))
}

export type BrokerProductSplitType = 'RecurringPremium' | 'Investments'

/** The categories of a product split, each a percentage held as a fraction (0.6 is 60%), null when not filled (domain model 4.7). */
export interface BrokerProductSplitCategories {
  lifeCover: number | null
  disabilityCover: number | null
  criticalIllness: number | null
  incomeProtection: number | null
  funeral: number | null
  singlePremium: number | null
  endowmentsSingle: number | null
  endowmentsRecurring: number | null
  raSingle: number | null
  raRecurring: number | null
  other: number | null
  /** The name of the other investment (investments split only). */
  otherText: string | null
}

/**
 * `/api/brokers/{id}/product-splits` (`relationship.manage`, scoped; E09-R04, E09-R05, W083): the product split of the
 * Products and Services section, one per split type per product provider. A split holds only its own type's categories, and
 * the categories filled total exactly 100% (OI-66); the API decides again.
 */
export interface BrokerProductSplit extends BrokerProductSplitCategories {
  id: string
  brokerId: string
  splitType: BrokerProductSplitType
  productProviderId: string
  productProviderName: string
  version: number
  /** The warnings of the save that returned it; empty on a read. */
  warnings?: BrokerCaptureWarning[]
}

export interface BrokerProductSplitInput extends BrokerProductSplitCategories {
  /** Required on add; on edit the type and the provider cannot change. */
  splitType?: BrokerProductSplitType
  productProviderId?: string
  /** The version read; required on update, absent on add. */
  version?: number
}

export function listBrokerProductSplits(id: string, signal?: AbortSignal): Promise<Page<BrokerProductSplit>> {
  return useApi().get<Page<BrokerProductSplit>>(apiPath('/api/brokers', id, 'product-splits'), options(signal))
}

export function addBrokerProductSplit(id: string, input: BrokerProductSplitInput): Promise<BrokerProductSplit> {
  return useApi().post<BrokerProductSplit>(apiPath('/api/brokers', id, 'product-splits'), input)
}

export function updateBrokerProductSplit(id: string, splitId: string, input: BrokerProductSplitInput): Promise<BrokerProductSplit> {
  return useApi().put<BrokerProductSplit>(apiPath('/api/brokers', id, 'product-splits', splitId), input)
}

export async function removeBrokerProductSplit(id: string, splitId: string): Promise<void> {
  await useApi().delete<undefined>(apiPath('/api/brokers', id, 'product-splits', splitId))
}

/**
 * `/api/brokers/{id}/meeting-notes` (`relationship.manage`, scoped; E09-R06, W079): a meeting with the broker, listed newest
 * first. `canEdit` is true on the caller's own note saved less than 24 hours ago (OI-48), until `editableUntil`; the API
 * decides again on every edit.
 */
export interface BrokerMeetingNote {
  id: string
  brokerId: string
  meetingDate: string
  attendees: string
  notes: string
  /** The user who saved the note; null for a note saved by no tenant user. */
  createdByUserId?: string | null
  /** The author's display name; absent or null when the author is unknown. */
  createdByName?: string | null
  createdAt: string
  lastUpdatedAt: string
  editableUntil: string
  canEdit: boolean
  version: number
}

export interface BrokerMeetingNoteInput {
  meetingDate: string | null
  attendees: string
  notes: string
  /** The version read; required on edit, absent on add. */
  version?: number
}

/**
 * `/api/brokers/{id}/training` (`relationship.manage`, scoped; E09-R07, W079): a training given to the broker, latest training
 * first, with the names of the training provider, product provider and product it names. Entries are added and read only.
 */
export interface BrokerTrainingRecord {
  id: string
  brokerId: string
  trainingDate: string
  trainingProviderId: string | null
  trainingProviderName: string | null
  productProviderId: string | null
  productProviderName: string | null
  productId: string | null
  productName: string | null
  notes: string | null
  /** The user who added the entry; null for an entry added by no tenant user. */
  createdByUserId?: string | null
  /** The author's display name; absent or null when the author is unknown. */
  createdByName?: string | null
  createdAt: string
}

export interface BrokerTrainingRecordInput {
  trainingDate: string | null
  trainingProviderId: string | null
  productProviderId: string | null
  productId: string | null
  notes: string | null
}

export function listBrokerMeetingNotes(id: string, signal?: AbortSignal): Promise<Page<BrokerMeetingNote>> {
  return useApi().get<Page<BrokerMeetingNote>>(apiPath('/api/brokers', id, 'meeting-notes'), options(signal))
}

export function addBrokerMeetingNote(id: string, input: BrokerMeetingNoteInput): Promise<BrokerMeetingNote> {
  return useApi().post<BrokerMeetingNote>(apiPath('/api/brokers', id, 'meeting-notes'), input)
}

export function updateBrokerMeetingNote(id: string, noteId: string, input: BrokerMeetingNoteInput): Promise<BrokerMeetingNote> {
  return useApi().put<BrokerMeetingNote>(apiPath('/api/brokers', id, 'meeting-notes', noteId), input)
}

export function listBrokerTraining(id: string, signal?: AbortSignal): Promise<Page<BrokerTrainingRecord>> {
  return useApi().get<Page<BrokerTrainingRecord>>(apiPath('/api/brokers', id, 'training'), options(signal))
}

export function addBrokerTraining(id: string, input: BrokerTrainingRecordInput): Promise<BrokerTrainingRecord> {
  return useApi().post<BrokerTrainingRecord>(apiPath('/api/brokers', id, 'training'), input)
}

/** The status of a broker contract as the API names it (domain model 4.10). */
export type BrokerContractStatus =
  | 'Contract'
  | 'SubCode'
  | 'TransferToIfanet'
  | 'TransferFromIfanet'
  | 'Suspended'
  | 'Terminated'
  | 'OpenArea'
  | 'Cancelled'
  | 'PMCM'

/**
 * `/api/brokers/{id}/contracts` (`contract.manage`, scoped; E09-R08, W084): a contract of the broker with one product provider.
 * `statusChangedOn` is the business date the contract was added or its status last changed; the API sets it.
 * `providerAllowsPmcmContracts` says whether PMCM may be chosen (OI-67); the API decides again.
 */
export interface BrokerContract {
  id: string
  brokerId: string
  productProviderId: string
  productProviderName: string
  providerAllowsPmcmContracts: boolean
  accreditedWithProvider: boolean
  code: string | null
  dateCodeAwarded: string | null
  status: BrokerContractStatus
  caseCountPerYear: number | null
  statusChangedOn: string
  version: number
}

export interface BrokerContractInput {
  /** Required on add; on edit the provider cannot change. */
  productProviderId?: string | null
  accreditedWithProvider: boolean
  code: string | null
  dateCodeAwarded: string | null
  status: BrokerContractStatus | null
  caseCountPerYear: number | null
  /** The version read; required on edit, absent on add. */
  version?: number
}

/** `GET /api/brokers/{id}/contracts/available-providers`: an active provider the broker has no contract with (E09-AC01). */
export interface BrokerContractProviderOption {
  id: string
  code: string
  name: string
  allowsPmcmContracts: boolean
}

export function listBrokerContracts(id: string, signal?: AbortSignal): Promise<Page<BrokerContract>> {
  return useApi().get<Page<BrokerContract>>(apiPath('/api/brokers', id, 'contracts'), options(signal))
}

export function listBrokerContractProviders(id: string, signal?: AbortSignal): Promise<Page<BrokerContractProviderOption>> {
  return useApi().get<Page<BrokerContractProviderOption>>(apiPath('/api/brokers', id, 'contracts', 'available-providers'), options(signal))
}

export function addBrokerContract(id: string, input: BrokerContractInput): Promise<BrokerContract> {
  return useApi().post<BrokerContract>(apiPath('/api/brokers', id, 'contracts'), input)
}

export function updateBrokerContract(id: string, contractId: string, input: BrokerContractInput): Promise<BrokerContract> {
  return useApi().put<BrokerContract>(apiPath('/api/brokers', id, 'contracts', contractId), input)
}

/** A row of `GET /api/brokers` (`content.view`, scoped; IFALink-kao): the read-only broker search. No identity number. */
export interface BrokerSearchItem {
  id: string
  code: string
  displayName: string
  firstNames: string
  surname: string
  membershipNumber: string | null
  brokerage: BrokerReference
  /** The branch the broker belongs to (BR10.7). */
  branch: BrokerReference
  /** The status by name; null while the broker has none. */
  status: string | null
  isActive: boolean
}

export const BROKER_SEARCH_PAGE_SIZE = 50

/** One page of the broker search: the text matches name, code, membership number, brokerage and status. */
export function searchBrokers(search: string, cursor: string | null, signal?: AbortSignal, branchId = ''): Promise<Page<BrokerSearchItem>> {
  const params = new URLSearchParams({ limit: String(BROKER_SEARCH_PAGE_SIZE) })
  if (search !== '') {
    params.set('search', search)
  }
  if (branchId !== '') {
    params.set('branchId', branchId)
  }
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get<Page<BrokerSearchItem>>(`/api/brokers?${params.toString()}`, signal === undefined ? undefined : { signal })
}

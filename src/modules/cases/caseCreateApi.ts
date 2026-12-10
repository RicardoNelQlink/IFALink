import { ApiError, useApi } from '../../api/client'
import { apiPath } from '../../api/path'
import type { CaseView } from './caseDetailApi'
import { typeLabel, type AssigneeTarget } from './casesApi'

/** The case types the wizard offers (E04-R05 step 1), by the names the API reads. */
export const CREATION_CASE_TYPES = [
  { value: 'NewBusiness', label: 'New Business', hint: 'A new application to a provider. A policy shell is created with the case.' },
  { value: 'Increase', label: 'Increase', hint: 'A change that raises the cover or premium of an existing policy.' },
  { value: 'Servicing', label: 'Servicing', hint: 'A change or request on an existing policy, by servicing type.' },
  { value: 'Quotes', label: 'Quotes', hint: 'A quote request, linked to an existing policy or without one.' },
  { value: 'Membership', label: 'Membership', hint: 'A broker membership. It has no policy.' },
] as const

/** The policy chosen to link, with what the later steps need from its search row. */
export interface PolicyChoice {
  id: string
  policyId: number
  policyNumber: string | null
  ownerSurname: string | null
  productProviderId: string | null
  productId: string | null
}

/** Everything the wizard collects; the identifiers are sent, the names are shown. */
export interface CaseDraft {
  caseType: string
  productProviderId: string
  productId: string
  policy: PolicyChoice | null
  /** Quotes only: continue with the requesting broker and provider instead of a policy. */
  withoutPolicy: boolean
  /** Servicing only: the chosen servicing type (E07-R04), an identifier from the servicing type list. */
  servicingTypeId: string
  brokerId: string
  /** The staff member who initiated the case (E04-R11), a staff record; empty until chosen or pre-filled. */
  initiatedByStaffId: string
  initiatedByName: string
  /** True once the user has chosen or cleared the initiator, so the prefill no longer replaces it. */
  initiatorTouched: boolean
  title: string
  titleEdited: boolean
  description: string
  /** The priority chosen at creation (BA ruling 18 of 11 November 2026): Low, Normal or High. */
  priority: string
  assignee: AssigneeTarget | null
}

export function emptyDraft(): CaseDraft {
  return {
    caseType: '',
    productProviderId: '',
    productId: '',
    policy: null,
    withoutPolicy: false,
    servicingTypeId: '',
    brokerId: '',
    initiatedByStaffId: '',
    initiatedByName: '',
    initiatorTouched: false,
    title: '',
    titleEdited: false,
    description: '',
    priority: 'Normal',
    assignee: null,
  }
}

/**
 * ADR-0067: the case creation fields never written to an unsaved draft. None of them is classified high sensitivity in the
 * domain model; `formDraftExclusions.spec.ts` checks this list against the form's fields.
 */
export const CASE_CREATE_DRAFT_EXCLUDED: readonly string[] = []

export const TITLE_MAX_LENGTH = 200

/** Membership has no policy and no provider; New Business names a broker, provider and product (its policy is created with the case); the rest link a policy (a quote may use a broker and provider instead). */
export function hasProviderStep(caseType: string): boolean {
  return caseType !== '' && caseType !== 'Membership'
}

/** E07-R04: a Servicing case is always for an existing policy (E07-R07, the policy shell, is withdrawn). */
export function needsPolicy(draft: CaseDraft): boolean {
  return draft.caseType === 'Increase' || draft.caseType === 'Servicing' || (draft.caseType === 'Quotes' && !draft.withoutPolicy)
}

/** The provider and product the case will carry, which decide its task template set: the policy's, else the chosen ones. */
export function effectiveProvider(draft: CaseDraft): { productProviderId: string; productId: string } {
  if (draft.policy !== null) {
    return { productProviderId: draft.policy.productProviderId ?? '', productId: draft.policy.productId ?? '' }
  }
  return { productProviderId: draft.productProviderId, productId: draft.productId }
}

/** E04-R06: "{Case type}: {client surname or broker name}: {provider}", leaving out what is not known. */
export function defaultTitle(caseType: string, who: string | undefined, provider: string | undefined): string {
  if (caseType === '') {
    return ''
  }
  return [typeLabel(caseType), who, provider].filter((part): part is string => part !== undefined && part.trim() !== '').join(': ')
}

/** The body of `POST /api/cases`; only the members the API reads for this case type are sent. */
export interface CaseCreateBody {
  caseType: string
  title: string
  description?: string
  /** Sent only when it is not Normal, which is what the API takes when it is omitted. */
  priority?: string
  policyId?: string
  brokerId?: string
  productProviderId?: string
  productId?: string
  servicingTypeId?: string
  initiatedByStaffId?: string
  assigneeUserId?: string
}

export function createBody(draft: CaseDraft): CaseCreateBody {
  const body: CaseCreateBody = { caseType: draft.caseType, title: draft.title.trim() }
  if (draft.description.trim() !== '') {
    body.description = draft.description.trim()
  }
  if (draft.priority !== 'Normal') {
    body.priority = draft.priority
  }
  if (draft.caseType === 'Servicing') {
    body.servicingTypeId = draft.servicingTypeId
  }
  if (draft.caseType === 'NewBusiness') {
    body.brokerId = draft.brokerId
    body.productProviderId = draft.productProviderId
    body.productId = draft.productId
  } else if (draft.policy !== null && needsPolicy(draft)) {
    body.policyId = draft.policy.id
  } else {
    if (draft.brokerId !== '') {
      body.brokerId = draft.brokerId
    }
    if (draft.caseType === 'Quotes' && draft.productProviderId !== '') {
      body.productProviderId = draft.productProviderId
      // E07-R01: a quote without a policy may name its product type (optional).
      if (draft.productId !== '') {
        body.productId = draft.productId
      }
    }
  }
  if (draft.initiatedByStaffId !== '') {
    body.initiatedByStaffId = draft.initiatedByStaffId
  }
  if (draft.assignee !== null) {
    body.assigneeUserId = draft.assignee.id
  }
  return body
}

/** `POST /api/cases` (`case.create`): the case, Not Yet Started, with its number and tasks. */
export function createCase(body: CaseCreateBody): Promise<CaseView> {
  return useApi().post<CaseView>('/api/cases', body)
}

/**
 * The body of `POST /api/cases/{id}/start-new-business` (E07-R03): what the New Business wizard adds to the quote, whose
 * broker and provider the case takes; the product is the one chosen (pre-filled with the quote's).
 */
export type StartNewBusinessBody = Omit<CaseCreateBody, 'caseType' | 'policyId' | 'brokerId' | 'productProviderId' | 'servicingTypeId'>

export function startNewBusinessBody(draft: CaseDraft): StartNewBusinessBody {
  const created = createBody({ ...draft, caseType: 'NewBusiness' })
  const body: StartNewBusinessBody = { title: created.title }
  if (created.description !== undefined) {
    body.description = created.description
  }
  if (created.priority !== undefined) {
    body.priority = created.priority
  }
  if (created.productId !== undefined && created.productId !== '') {
    body.productId = created.productId
  }
  if (created.initiatedByStaffId !== undefined) {
    body.initiatedByStaffId = created.initiatedByStaffId
  }
  if (created.assigneeUserId !== undefined) {
    body.assigneeUserId = created.assigneeUserId
  }
  return body
}

/** Quotes that may start a New Business case (E07-R03): a Completed quote without a policy, none started from it yet. */
export function canStartNewBusinessFrom(quote: Pick<CaseView, 'caseType' | 'policyId' | 'status' | 'newBusinessCaseId'>): boolean {
  return quote.caseType === 'Quotes' && quote.policyId === null && quote.status === 'Completed' && (quote.newBusinessCaseId ?? null) === null
}

/** `POST /api/cases/{id}/start-new-business` (`case.create`, E07-R03): the New Business case, Not Yet Started, linked to the quote. */
export function startNewBusiness(quoteId: string, body: StartNewBusinessBody): Promise<CaseView> {
  return useApi().post<CaseView>(apiPath('/api/cases', quoteId, 'start-new-business'), body)
}

/** An active Broker Sales Desk Consultant within the user's scope, whom the creation accepts as the initiator (E04-R11). */
export interface InitiatorCandidate {
  staffRecordId: string
  code: string
  fullName: string
  branchId: string | null
}

export interface InitiatorCandidatePage {
  /** The default initiator: the user's own staff record; null when they have none that may initiate a case. */
  prefill: { staffRecordId: string; fullName: string } | null
  items: InitiatorCandidate[]
  nextCursor: string | null
}

export const INITIATOR_PAGE_SIZE = 25

/** `GET /api/cases/initiator-candidates` (`case.create`): the candidates depend on the user alone, not on the case. */
export function fetchInitiatorCandidates(query: { search?: string; cursor?: string | null }, signal?: AbortSignal): Promise<InitiatorCandidatePage> {
  const params = new URLSearchParams({ limit: String(INITIATOR_PAGE_SIZE) })
  if (query.search !== undefined && query.search.trim() !== '') {
    params.set('search', query.search.trim())
  }
  if (query.cursor !== undefined && query.cursor !== null) {
    params.set('cursor', query.cursor)
  }
  return useApi().get<InitiatorCandidatePage>(`/api/cases/initiator-candidates?${params.toString()}`, signal === undefined ? undefined : { signal })
}

/** A row of `GET /api/policies` (E03-R10), as the policy step needs it. */
export interface PolicySearchItem {
  id: string
  policyId: number
  policyNumber: string | null
  policyOwnerInitials: string | null
  policyOwnerSurname: string | null
  lifeAssuredSurname: string | null
  productProviderId: string | null
  productId: string | null
  status: string | null
}

export interface PolicySearchPage {
  items: PolicySearchItem[]
  nextCursor: string | null
}

export interface PolicySearch {
  policyNumber: string
  policyId: string
  client: string
  productProviderId: string
  productId: string
}

export const POLICY_PAGE_SIZE = 25

export function policySearchPath(search: PolicySearch, cursor: string | null): string {
  const params = new URLSearchParams({ limit: String(POLICY_PAGE_SIZE) })
  for (const [key, value] of Object.entries(search)) {
    if (value.trim() !== '') {
      params.set(key, value.trim())
    }
  }
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return `/api/policies?${params.toString()}`
}

export function searchPolicies(search: PolicySearch, cursor: string | null, signal?: AbortSignal): Promise<PolicySearchPage> {
  return useApi().get<PolicySearchPage>(policySearchPath(search, cursor), signal === undefined ? undefined : { signal })
}

export function toChoice(item: PolicySearchItem): PolicyChoice {
  return {
    id: item.id,
    policyId: item.policyId,
    policyNumber: item.policyNumber,
    ownerSurname: item.policyOwnerSurname,
    productProviderId: item.productProviderId,
    productId: item.productId,
  }
}

/** One task the case will be created with (`GET /api/task-template-sets/resolve`, W050). */
export interface PlannedTask {
  templateId: string
  sequence: number
  title: string
  description: string | null
  slaBusinessDays: number | null
  priority: string
  isMandatory: boolean
}

export interface TaskPlan {
  setName: string
  caseSlaBusinessDays: number | null
  tasks: PlannedTask[]
}

/** The task priorities in declaration order (BRS v1.6: Low, Medium, High). */
const PRIORITIES = ['Low', 'Medium', 'High'] as const

/** The resolve endpoint serialises the priority as its number (declaration order); both forms are read as names. */
function priorityName(value: unknown): string {
  if (typeof value === 'number') {
    return PRIORITIES[value] ?? String(value)
  }
  return typeof value === 'string' ? value : 'Medium'
}

interface RawTemplate {
  templateId: string
  sequence: number
  title: string
  description?: string | null
  slaBusinessDays?: number | null
  defaultPriority?: unknown
  isMandatory: boolean
}

interface RawSet {
  name: string
  caseSlaBusinessDays?: number | null
  templates: RawTemplate[]
}

/**
 * The tasks a case of this type, provider and product is created with; null when no active set applies (the case then
 * has no tasks). A Servicing case's set is chosen by its servicing type as well (E02-R16).
 */
export async function resolveTaskPlan(
  query: { caseType: string; productProviderId: string; productId: string; servicingTypeId?: string },
  signal?: AbortSignal,
): Promise<TaskPlan | null> {
  const params = new URLSearchParams({ caseType: query.caseType })
  if (query.caseType === 'Servicing' && query.servicingTypeId !== undefined && query.servicingTypeId !== '') {
    params.set('servicingTypeId', query.servicingTypeId)
  }
  if (query.productProviderId !== '') {
    params.set('productProviderId', query.productProviderId)
    if (query.productId !== '') {
      params.set('productId', query.productId)
    }
  }
  try {
    const raw = await useApi().get<RawSet>(`/api/task-template-sets/resolve?${params.toString()}`, signal === undefined ? undefined : { signal })
    return {
      setName: raw.name,
      caseSlaBusinessDays: raw.caseSlaBusinessDays ?? null,
      tasks: [...raw.templates]
        .sort((a, b) => a.sequence - b.sequence)
        .map((template) => ({
          templateId: template.templateId,
          sequence: template.sequence,
          title: template.title,
          description: template.description ?? null,
          slaBusinessDays: template.slaBusinessDays ?? null,
          priority: priorityName(template.defaultPriority),
          isMandatory: template.isMandatory,
        })),
    }
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 404) {
      return null
    }
    throw caught
  }
}

export function slaText(days: number | null): string {
  if (days === null) {
    return 'No SLA'
  }
  return `${String(days)} business ${days === 1 ? 'day' : 'days'}`
}

/** The wizard step each API field belongs to, so a 400 returns the user to the step that needs attention. */
export const FIELD_STEPS: Readonly<Record<string, 'type' | 'provider' | 'policy' | 'servicing' | 'details'>> = {
  caseType: 'type',
  servicingTypeId: 'servicing',
  productProviderId: 'provider',
  productId: 'provider',
  initiatedByStaffId: 'details',
  policyId: 'policy',
  brokerId: 'policy',
  title: 'details',
  description: 'details',
  priority: 'details',
  assigneeUserId: 'details',
}

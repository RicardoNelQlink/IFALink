import type { CaseView } from './caseDetailApi'
import { emptyDraft, type CaseDraft, type PolicySearchItem } from './caseCreateApi'
import { CASE_A_ID } from './fixtures'

/** Obviously fake identifiers and records for the creation wizard tests. */
export const PROVIDER_ID = '00000000-0000-4000-8000-000000000b01'
export const PRODUCT_ID = '00000000-0000-4000-8000-000000000b02'
export const BROKER_ID = '00000000-0000-4000-8000-000000000b03'
export const POLICY_UUID = '00000000-0000-4000-8000-000000000b04'
export const USER_ID = '00000000-0000-4000-8000-000000000b05'
export const SERVICING_TYPE_ID = '00000000-0000-4000-8000-000000000b09'
export const INITIATOR_ID = '00000000-0000-4000-8000-000000000b07'
export const MANDATORY_TEMPLATE_ID = '00000000-0000-4000-8000-000000000b11'
export const OPTIONAL_TEMPLATE_ID = '00000000-0000-4000-8000-000000000b12'

export const POLICY_ITEM: PolicySearchItem = {
  id: POLICY_UUID,
  policyId: 10234,
  policyNumber: 'P-10234',
  policyOwnerInitials: 'A',
  policyOwnerSurname: 'Sample',
  lifeAssuredSurname: null,
  productProviderId: PROVIDER_ID,
  productId: PRODUCT_ID,
  status: 'Submitted',
}

/** The resolve endpoint as it serialises today: priorities as their numbers. */
export const TASK_SET_RAW = {
  setId: '00000000-0000-4000-8000-000000000b10',
  name: 'Example Provider New Business',
  caseType: 0,
  productProviderId: PROVIDER_ID,
  caseSlaRuleId: null,
  caseSlaBusinessDays: null,
  templates: [
    { templateId: OPTIONAL_TEMPLATE_ID, setId: 'x', revision: 1, sequence: 2, title: 'Request medical report', description: null, slaRuleId: null, slaBusinessDays: null, defaultPriority: 1, isMandatory: false, pausesCaseSla: false },
    { templateId: MANDATORY_TEMPLATE_ID, setId: 'x', revision: 1, sequence: 1, title: 'Check the documents', description: null, slaRuleId: 's1', slaBusinessDays: 2, defaultPriority: 2, isMandatory: true, pausesCaseSla: false },
  ],
}

export const CANDIDATES = {
  items: [{ userId: USER_ID, displayName: 'Ada Example', role: 'OperationalAdministrator' }],
  nextCursor: null,
  // BRS v1.7 (28 November 2026): the API's queues is always empty.
  queues: [],
}

/**
 * The creation picker of a creator who is assigned the case themselves (client ruling 4b of 25 November 2026): that creator
 * alone.
 */
export const SELF_CANDIDATES = {
  items: [{ userId: USER_ID, displayName: 'Ada Example', role: 'ExecutiveAssistant' }],
  nextCursor: null,
  queues: [],
  assignsCaller: true,
}

export function draftFor(overrides: Partial<CaseDraft> = {}): CaseDraft {
  return { ...emptyDraft(), ...overrides }
}

export function createdCase(overrides: Partial<CaseView> = {}): CaseView {
  return { id: CASE_A_ID, caseNumber: 'NB-26-00009', caseType: 'NewBusiness', title: 'New Business: Sample: Example Provider', status: 'NotYetStarted', version: 1, ...overrides } as CaseView
}

export const INITIATORS = {
  prefill: { staffRecordId: INITIATOR_ID, fullName: 'Cindy Example' },
  items: [
    { staffRecordId: INITIATOR_ID, code: 'SF0003', fullName: 'Cindy Example', branchId: null },
    { staffRecordId: '00000000-0000-4000-8000-000000000b08', code: 'SF0004', fullName: 'Sam Example', branchId: null },
  ],
  nextCursor: null,
}

export const NO_PREFILL = { prefill: null, items: INITIATORS.items, nextCursor: null }

/** The user's own staff record is not a Broker Sales Desk Consultant's, so it is the prefill and not among the items (E04-R11). */
export const OWN_NOT_LISTED = {
  prefill: { staffRecordId: INITIATOR_ID, fullName: 'Cindy Example' },
  items: [{ staffRecordId: '00000000-0000-4000-8000-000000000b08', code: 'SF0004', fullName: 'Sam Example', branchId: null }],
  nextCursor: null,
}

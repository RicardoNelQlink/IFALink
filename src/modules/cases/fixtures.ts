import type { CaseListItem } from './casesApi'

/** Obviously fake identifiers and cases for tests: low-entropy GUIDs and example names. */
export const CASE_A_ID = '00000000-0000-4000-8000-000000000c11'
export const CASE_B_ID = '00000000-0000-4000-8000-000000000c12'
export const CASE_C_ID = '00000000-0000-4000-8000-000000000c13'

export function caseItem(id: string, number: string, overrides: Partial<CaseListItem> = {}): CaseListItem {
  return {
    id,
    caseNumber: number,
    caseType: 'NewBusiness',
    status: 'InProgress',
    title: `Case ${number}`,
    policyId: null,
    policyNumber: null,
    clientSurname: 'Example',
    productProviderId: null,
    providerName: 'Example Provider',
    branchId: null,
    branchName: 'Example Branch',
    assigneeUserId: null,
    assigneeName: 'Ada Example',
    priority: 'Normal',
    createdAt: '2026-10-20T08:00:00Z',
    servicingTypeId: null,
    servicingTypeName: null,
    closedAsNtu: false,
    ntuReasonCategory: null,
    ntuReasonText: null,
    membershipOutcome: null,
    dueDate: null,
    slaBreached: false,
    version: 1,
    ...overrides,
  }
}

export const CASE_A = caseItem(CASE_A_ID, 'NB-26-00001', { policyNumber: 'P-0001' })
export const CASE_B = caseItem(CASE_B_ID, 'SV-26-00002', { caseType: 'Servicing', status: 'NotYetStarted', priority: 'High', clientSurname: 'Sample', assigneeUserId: null, assigneeName: null })
export const CASE_C = caseItem(CASE_C_ID, 'NB-26-00003', { status: 'Completed', closedAsNtu: true, ntuReasonCategory: 'FallOff', priority: 'Low' })

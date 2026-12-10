import type { CommissionCalculator } from './commissionCalculatorApi'
import type { PaymentUpdateItem } from './paymentsApi'
import type { PolicyCaseItem, PolicyCommentItem, PolicyListItem, PolicyTaskItem, PolicyView } from './policiesApi'

/** Obviously fake identifiers and policies for the policy tests. */
export const POLICY_ID = '00000000-0000-4000-8000-000000000e01'
export const POLICY_B_ID = '00000000-0000-4000-8000-000000000e02'

export function policyItem(id: string, policyId: number, overrides: Partial<PolicyListItem> = {}): PolicyListItem {
  return {
    id,
    policyId,
    policyIdDisplay: String(policyId).padStart(6, '0'),
    policyNumber: `P-${String(policyId).padStart(4, '0')}`,
    policyOwnerInitials: 'A',
    policyOwnerSurname: 'Example',
    lifeAssuredInitials: null,
    lifeAssuredSurname: null,
    legacyReference: null,
    branchId: 'b1',
    brokerageId: null,
    brokerId: 'br1',
    productProviderId: 'pv1',
    productId: 'pr1',
    status: 'Accepted',
    dateSubmitted: '2026-10-01',
    dateAccepted: null,
    monthlyPremium: 1250,
    annualPremium: 15000,
    ...overrides,
  }
}

export function policyView(overrides: Partial<PolicyView> = {}): PolicyView {
  return {
    id: POLICY_ID,
    policyId: 1,
    policyIdDisplay: '000001',
    creationOrigin: 'NewBusinessCase',
    policyNumber: 'P-0001',
    branchId: 'b1',
    brokerageId: null,
    brokerId: 'br1',
    brokerConsultantStaffId: 'bc1',
    marketingAssistantStaffId: 'ma1',
    productProviderId: 'pv1',
    productId: 'pr1',
    dateSubmitted: '2026-10-01',
    dateAccepted: null,
    dateOfCommencement: '2026-11-01',
    lifeAssuredDateOfBirth: null,
    isTrustOrCompanyOwned: false,
    policyOwnerInitials: 'A',
    policyOwnerSurname: 'Example',
    lifeAssuredInitials: null,
    lifeAssuredSurname: null,
    policyTermYears: 10,
    policyTermLegacy: null,
    termNeedsCorrection: false,
    monthlyPremium: 1284.5,
    annualPremium: 15414,
    singleInvestmentAmount: null,
    isSubmitted: true,
    groupSchemeId: null,
    groupSchemeName: null,
    commissionSubtypeSanlamAd: null,
    commissionSubtypeSanlamAh: null,
    commissionSubtypeCadizAh: null,
    sumAssured: 500000,
    escalationPct: null,
    commissionPctTakenByBroker: null,
    status: 'Accepted',
    ntuReasonCategory: null,
    ntuReasonText: null,
    applicationRoute: null,
    entryType: null,
    comments: null,
    outstandingRequirements: null,
    other: null,
    legacyReference: null,
    createdAt: '2026-10-01T08:00:00Z',
    lastUpdatedAt: '2026-10-02T08:00:00Z',
    version: 1,
    captureFields: [],
    ...overrides,
  }
}

/** The "Sanlam and FMI" section with Escalation %, required, as the seed gives the Sanlam providers (E03-R19). */
export const SANLAM_AND_FMI = [{ sectionCode: 'Sanlam and FMI', fieldCode: 'escalation_pct', fieldName: 'escalationPct', isRequired: true }] as const

export function policyCase(id: string, caseNumber: string, overrides: Partial<PolicyCaseItem> = {}): PolicyCaseItem {
  return {
    id,
    caseNumber,
    caseType: 'NewBusiness',
    status: 'InProgress',
    title: `Case ${caseNumber}`,
    assigneeUserId: null,
    assigneeName: 'Ada Example',
    createdAt: '2026-10-20T08:00:00Z',
    completedAt: null,
    ...overrides,
  }
}

export function policyTask(id: string, taskNumber: string, overrides: Partial<PolicyTaskItem> = {}): PolicyTaskItem {
  return {
    id,
    taskNumber,
    title: `Task ${taskNumber}`,
    caseId: '00000000-0000-4000-8000-000000000c11',
    caseNumber: 'NB-26-00011',
    status: 'NotYetStarted',
    assigneeUserId: null,
    assigneeName: 'Ada Example',
    dueDate: '2026-10-30',
    isSlaBreached: false,
    completedAt: null,
    ...overrides,
  }
}

export function policyComment(id: string, text: string, overrides: Partial<PolicyCommentItem> = {}): PolicyCommentItem {
  return {
    id,
    caseId: '00000000-0000-4000-8000-000000000c11',
    caseNumber: 'NB-26-00011',
    taskId: null,
    taskNumber: null,
    commentText: text,
    createdByUserId: '00000000-0000-4000-8000-0000000000a9',
    createdByName: 'Ada Example',
    createdAt: '2026-10-21T08:00:00Z',
    ...overrides,
  }
}

export function paymentItem(id: string, overrides: Partial<PaymentUpdateItem> = {}): PaymentUpdateItem {
  return {
    id,
    policyId: POLICY_ID,
    paymentAmount: 1284.5,
    paymentDate: '2026-10-30',
    paymentStatus: 'Ok',
    policyStatus: 'Accepted',
    ntuReasonCategory: null,
    ntuReasonText: null,
    comment: null,
    lapseAmount: null,
    lapseDate: null,
    originalAmount: 76.06,
    rateSetVersionId: '00000000-0000-4000-8000-000000000b01',
    createdAt: '2026-10-31T08:00:00Z',
    createdByUserId: '00000000-0000-4000-8000-0000000000a9',
    lastUpdatedAt: '2026-10-31T08:00:00Z',
    version: 1,
    ...overrides,
  }
}

/** The calculator of the workbook example (E16-AC04): Sanl Risk, type RI, submitted 2023-03-12, R1 200.00 a month; not saved yet. */
export function commissionCalculator(overrides: Partial<CommissionCalculator> = {}): CommissionCalculator {
  return {
    id: POLICY_ID,
    policyId: 1,
    policyIdDisplay: '000001',
    policy: {
      providerName: 'Sanlam',
      providerAbbreviation: 'Sanl Risk',
      productName: 'Risk cover',
      productTypeCode: 'RI',
      dateOfBirth: '1980-08-08',
      dateSubmitted: '2023-03-12',
      dateAccepted: null,
      policyTermYears: 15,
      monthlyPremium: 1200,
      annualPremium: null,
      singleInvestmentAmount: 0,
      entryType: 'Normal',
      commissionPctTakenByBroker: 1,
    },
    inputs: {
      sanlamAdSubtype: null,
      sanlamAhSubtype: null,
      cadizAhSubtype: null,
      actualRevenuePaid: null,
      finalRevenuePaid: null,
      submittedActualRevenue: null,
      lapseRevenue: null,
      manualAcOverride: null,
      manualAdOverride: null,
      manualAhOverride: null,
      overrideReason: null,
    },
    subtypeOptions: { sanlamAd: [], sanlamAh: [], cadizAh: [] },
    status: 'Calculated',
    rateSetVersionId: '00000000-0000-4000-8000-000000000b01',
    rateSetVersionNo: 1,
    outputs: {
      be: 42,
      bf: 33,
      ag: 0.011375,
      z: 15,
      aa: 0,
      ab: 0,
      ac: 0,
      ad: 6686.55,
      ah: 76.06,
      ai: 22.82,
      ax: 0,
      aj: 0,
      al: 0,
      am: 0,
      an: 0,
      ao: 0,
      ap: 0,
      manualCommissionRequired: false,
      manualRevenueRequired: false,
      manualFeeRequired: false,
    },
    manualInputRequired: false,
    isStored: false,
    calculatedAt: null,
    calculatedByName: null,
    overrideRecordedAt: null,
    overrideRecordedByName: null,
    version: null,
    historicalOutputs: null,
    ...overrides,
  }
}

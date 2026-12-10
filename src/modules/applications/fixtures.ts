import type { ApplicationCaptureView, ApplicationIncrease, CaptureField, ExtractionView, SubmissionStep } from './applicationApi'

export const CASE_ID = '00000000-0000-4000-8000-000000000c65'
export const POLICY_RECORD_ID = '00000000-0000-4000-8000-000000000a65'
export const EXTRACTION_ID = '00000000-0000-4000-8000-000000000e65'
export const BROKER_ID = '00000000-0000-4000-8000-000000000b01'

type Requirement = CaptureField['requirement']

function field(code: string, label: string, kind: string, requirement: Requirement, overrides: Partial<CaptureField> = {}): CaptureField {
  return {
    code,
    label,
    kind,
    requirement,
    condition: null,
    section: null,
    isReadOnly: requirement === 'SystemGenerated',
    value: null,
    source: 'Manual',
    extractionStatus: null,
    extractionMessage: null,
    extractedValue: null,
    ...overrides,
  }
}

/** The fields of NB-STD in the BRS order (E06-R09), as the API sends them. */
export function baseFields(): CaptureField[] {
  return [
    field('branchId', 'Branch', 'Dropdown', 'Required'),
    field('brokerageId', 'Brokerage', 'Dropdown', 'Required'),
    field('brokerId', 'Broker', 'Dropdown', 'Required', { value: BROKER_ID }),
    field('brokerConsultantStaffId', 'Broker Consultant', 'Dropdown', 'Required'),
    field('marketingAssistantStaffId', 'Marketing Assistant', 'Dropdown', 'Required'),
    field('dateSubmitted', 'Date submitted', 'Date', 'Conditional', { condition: 'Required when Submitted is Yes.' }),
    field('dateAccepted', 'Date accepted', 'Date', 'Conditional', { condition: 'Required when the policy status is Accepted.' }),
    field('dateOfCommencement', 'Date of commencement', 'Date', 'Required'),
    field('lifeAssuredDateOfBirth', 'Date of birth of life assured', 'Date', 'Required'),
    field('isTrustOrCompanyOwned', 'Trust/Company', 'YesNo', 'Required'),
    field('groupSchemeId', 'Group scheme', 'Dropdown', 'Optional'),
    field('policyOwnerInitials', 'Policy owner initials', 'Text', 'Conditional', { condition: 'Required unless a group scheme is selected.' }),
    field('policyOwnerSurname', 'Policy owner surname', 'Text', 'Conditional', { condition: 'Required unless a group scheme is selected.' }),
    field('lifeAssuredInitials', 'Life assured initials', 'Text', 'Conditional', { condition: 'Required unless a group scheme is selected.' }),
    field('lifeAssuredSurname', 'Life assured surname', 'Text', 'Conditional', { condition: 'Required unless a group scheme is selected.' }),
    field('productProviderId', 'Product provider', 'Dropdown', 'Required'),
    field('productId', 'Product type', 'Dropdown', 'Required'),
    field('applicationRoute', 'Application route', 'Dropdown', 'Optional'),
    field('policyNumber', 'Policy number', 'Alphanumeric', 'Conditional', { condition: 'Required to complete the case.' }),
    field('policyId', 'Policy ID', 'SystemGenerated', 'SystemGenerated', { value: '000065' }),
    field('policyTermYears', 'Policy term (years)', 'WholeNumber', 'Required'),
    field('monthlyPremium', 'Monthly premium (R)', 'Currency', 'Required'),
    field('annualPremium', 'Annual premium (R)', 'Currency', 'Optional'),
    field('singleInvestmentAmount', 'Single investment / lump sum (R)', 'Currency', 'Optional'),
    field('sumAssured', 'Sum assured or cover (R)', 'Currency', 'Optional'),
    field('status', 'Policy status', 'Dropdown', 'Required'),
    field('commissionPctTakenByBroker', '% Commission taken by broker', 'Percentage', 'Required', { value: 0.0325 }),
    field('comments', 'Comments', 'Text', 'Optional'),
    field('outstandingRequirements', 'Outstanding requirements', 'Text', 'Optional'),
    field('entryType', 'Entry type', 'Dropdown', 'Required'),
    field('other', 'Other', 'Text', 'Optional'),
    field('isSubmitted', 'Submitted', 'TickBox', 'Optional', { value: false }),
  ]
}

export const SANLAM_FIELD = field('escalationPct', 'Escalation %', 'Percentage', 'Optional', { section: 'Sanlam and FMI', value: 0.05 })

export function withProviderSection(fields: CaptureField[]): CaptureField[] {
  const at = fields.findIndex((item) => item.code === 'sumAssured') + 1
  return [...fields.slice(0, at), SANLAM_FIELD, ...fields.slice(at)]
}

/** A submission step as the API sends it once the application is submitted (domain model 10.4). */
export function submissionStep(overrides: Partial<SubmissionStep> = {}): SubmissionStep {
  return {
    id: 's1',
    mode: 'Manual',
    status: 'Pending',
    submittedAt: null,
    checklist: [],
    providerReference: null,
    createdAt: '2026-11-03T09:31:00Z',
    createdByUserId: 'u1',
    lastUpdatedAt: '2026-11-03T09:31:00Z',
    lastUpdatedByUserId: 'u1',
    version: 1,
    ...overrides,
  }
}

export function applicationView(overrides: Partial<ApplicationCaptureView> = {}): ApplicationCaptureView {
  return {
    caseId: CASE_ID,
    caseType: 'NewBusiness',
    caseStatus: 'InProgress',
    screenCode: 'NB-STD',
    policyRecordId: POLICY_RECORD_ID,
    policyIdDisplay: '000065',
    version: 3,
    groupSchemeName: null,
    fields: baseFields(),
    statusOptions: ['Pending', 'Accepted', 'Declined'],
    applicationRouteOptions: ['Hand', 'Portal'],
    policyNumberRequiredRoutes: ['Portal'],
    missingForSubmission: [],
    extraction: null,
    submission: null,
    outstandingInformationTask: null,
    escalationTask: null,
    increase: null,
    ...overrides,
  }
}

const INCREASE_CODES = ['monthlyPremium', 'annualPremium', 'singleInvestmentAmount', 'sumAssured', 'escalationPct', 'increaseCommencementDate']

/**
 * The screen of an Increase case (E06-R12) as the API sends it: NB-STD pre-filled from the policy, every field read-only but
 * the increase fields, the Sanlam section and the increase commencement date after it, and the increase as given.
 */
export function increaseView(increase: Partial<ApplicationIncrease> = {}, overrides: Partial<ApplicationCaptureView> = {}): ApplicationCaptureView {
  const filled = withProviderSection(baseFields()).map((item) => {
    const values: Record<string, CaptureField['value']> = { monthlyPremium: 500, sumAssured: 100000, policyOwnerSurname: 'Smith', status: 'Accepted', policyNumber: 'SAN123' }
    return { ...item, value: values[item.code] ?? item.value, isReadOnly: !INCREASE_CODES.includes(item.code) }
  })
  const at = filled.findIndex((item) => item.code === 'escalationPct') + 1
  const commencement = field('increaseCommencementDate', 'Increase commences', 'Date', 'Required', { value: increase.increaseCommencementDate ?? null })
  const figures = { monthlyPremium: 500, annualPremium: null, singleInvestmentAmount: null, sumAssured: 100000, escalationPct: 0.05 }
  return applicationView({
    caseType: 'Increase',
    fields: [...filled.slice(0, at), commencement, ...filled.slice(at)],
    increase: {
      id: null,
      policyId: POLICY_RECORD_ID,
      caseId: CASE_ID,
      before: figures,
      after: figures,
      increaseCommencementDate: null,
      capturedAt: null,
      version: null,
      ...increase,
    },
    ...overrides,
  })
}

export function extractionView(overrides: Partial<ExtractionView> = {}): ExtractionView {
  return {
    id: EXTRACTION_ID,
    caseId: CASE_ID,
    documentId: null,
    status: 'Extracted',
    message: null,
    screenCode: 'NB-STD',
    pdfTemplateName: 'Sanlam application',
    uploadedByUserId: '00000000-0000-4000-8000-0000000000a1',
    uploadedByName: 'Ada Example',
    uploadedAt: '2026-11-02T08:00:00Z',
    extractedAt: '2026-11-02T08:01:00Z',
    fields: [],
    isConfirmed: false,
    confirmedAt: null,
    confirmedByUserId: null,
    confirmedByName: null,
    version: 2,
    ...overrides,
  }
}

/** A summary of an extraction as the screen view carries it. */
export function summaryOf(extraction: ExtractionView): NonNullable<ApplicationCaptureView['extraction']> {
  return {
    id: extraction.id,
    status: extraction.status,
    message: extraction.message,
    isConfirmed: extraction.isConfirmed,
    confirmedAt: extraction.confirmedAt,
    confirmedByUserId: extraction.confirmedByUserId,
    version: extraction.version,
  }
}

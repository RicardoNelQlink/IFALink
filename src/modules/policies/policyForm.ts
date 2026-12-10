import { moneyValue } from '../../format/money'
import { percentFromFraction } from '../../format/percent'
import type { FieldErrors } from '../../api/client'
import type { PolicyCaptureField, PolicyFieldsInput, PolicyView } from './policiesApi'

/**
 * The policy edit and direct creation form (E03-R04): every input as text, as the controls hold it, keyed by the request
 * field name so that the API's field errors land on the right control. Percentages are entered as percentages (3.25) and
 * sent as fractions (0.0325). `isTrustOrCompanyOwned` is '', 'true' or 'false'.
 */
export interface PolicyFormState {
  branchId: string
  brokerageId: string
  brokerId: string
  brokerConsultantStaffId: string
  marketingAssistantStaffId: string
  productProviderId: string
  productId: string
  groupSchemeId: string
  isSubmitted: boolean
  dateSubmitted: string
  dateAccepted: string
  dateOfCommencement: string
  lifeAssuredDateOfBirth: string
  isTrustOrCompanyOwned: string
  policyOwnerInitials: string
  policyOwnerSurname: string
  lifeAssuredInitials: string
  lifeAssuredSurname: string
  policyNumber: string
  policyTermYears: string
  monthlyPremium: string
  annualPremium: string
  singleInvestmentAmount: string
  escalationPct: string
  commissionPctTakenByBroker: string
  status: string
  ntuReasonCategory: string
  ntuReasonText: string
  applicationRoute: string
  entryType: string
  comments: string
  outstandingRequirements: string
  other: string
}

/**
 * ADR-0067: the policy fields never written to an unsaved draft. None of them is classified high sensitivity in the domain
 * model; `formDraftExclusions.spec.ts` checks this list against the form's fields.
 */
export const POLICY_DRAFT_EXCLUDED: readonly string[] = []

/** The labels of the provider-specific fields the API can configure (E03-R19), by request field name. */
const CAPTURE_FIELD_LABELS: Readonly<Record<string, string>> = {
  escalationPct: 'Escalation %',
}

export function captureFieldLabel(fieldName: string): string {
  return CAPTURE_FIELD_LABELS[fieldName] ?? fieldName
}

/** A provider-specific field's value as the policy view shows it. */
export function captureFieldValue(view: PolicyView, fieldName: string): string {
  if (fieldName === 'escalationPct') {
    return view.escalationPct === null ? '–' : (percentFromFraction(view.escalationPct, { maxDecimals: 4 }) ?? '–')
  }
  return '–'
}

/** A fraction as a percentage for a text input: 0.0325 is "3.25". */
export function percentText(fraction: number | null): string {
  if (fraction === null) {
    return ''
  }
  return String(Number((fraction * 100).toFixed(4)))
}

function text(value: string | null): string {
  return value ?? ''
}

function numberText(value: number | null): string {
  return value === null ? '' : String(value)
}

/** The form state of saved fields. */
export function formStateOf(fields: PolicyFieldsInput): PolicyFormState {
  return {
    branchId: text(fields.branchId),
    brokerageId: text(fields.brokerageId),
    brokerId: text(fields.brokerId),
    brokerConsultantStaffId: text(fields.brokerConsultantStaffId),
    marketingAssistantStaffId: text(fields.marketingAssistantStaffId),
    productProviderId: text(fields.productProviderId),
    productId: text(fields.productId),
    groupSchemeId: text(fields.groupSchemeId),
    isSubmitted: fields.isSubmitted,
    dateSubmitted: text(fields.dateSubmitted),
    dateAccepted: text(fields.dateAccepted),
    dateOfCommencement: text(fields.dateOfCommencement),
    lifeAssuredDateOfBirth: text(fields.lifeAssuredDateOfBirth),
    isTrustOrCompanyOwned: fields.isTrustOrCompanyOwned === null ? '' : String(fields.isTrustOrCompanyOwned),
    policyOwnerInitials: text(fields.policyOwnerInitials),
    policyOwnerSurname: text(fields.policyOwnerSurname),
    lifeAssuredInitials: text(fields.lifeAssuredInitials),
    lifeAssuredSurname: text(fields.lifeAssuredSurname),
    policyNumber: text(fields.policyNumber),
    policyTermYears: numberText(fields.policyTermYears),
    monthlyPremium: numberText(fields.monthlyPremium),
    annualPremium: numberText(fields.annualPremium),
    singleInvestmentAmount: numberText(fields.singleInvestmentAmount),
    escalationPct: percentText(fields.escalationPct),
    commissionPctTakenByBroker: percentText(fields.commissionPctTakenByBroker),
    status: text(fields.status),
    ntuReasonCategory: text(fields.ntuReasonCategory),
    ntuReasonText: text(fields.ntuReasonText),
    applicationRoute: text(fields.applicationRoute),
    entryType: text(fields.entryType),
    comments: text(fields.comments),
    outstandingRequirements: text(fields.outstandingRequirements),
    other: text(fields.other),
  }
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

const WHOLE = /^\d+$/
const MINIMUM_TERM_YEARS = 1
const MAXIMUM_TERM_YEARS = 99
const PERCENT = /^\d+(\.\d{1,2})?$/

/**
 * The fields to send, from the form and the fields the form does not show (kept as they were, since a save replaces every
 * field), with the errors of inputs that are not numbers. A provider-specific field is sent only when the selected
 * provider has it (E03-R19); the API drops it otherwise.
 */
export function fieldsFromForm(state: PolicyFormState, base: PolicyFieldsInput, captureFields: readonly PolicyCaptureField[]): { fields: PolicyFieldsInput; errors: FieldErrors } {
  const errors: FieldErrors = {}
  const money = (key: 'monthlyPremium' | 'annualPremium' | 'singleInvestmentAmount', label: string): number | null => {
    const value = state[key].trim()
    if (value === '') {
      return null
    }
    const amount = moneyValue(value)
    if (amount === null) {
      errors[key] = [`${label} must be an amount in rand, with at most two decimal places, such as R 1 284.50.`]
    }
    return amount
  }
  const percent = (key: 'escalationPct' | 'commissionPctTakenByBroker', label: string): number | null => {
    const value = state[key].trim()
    if (value === '') {
      return null
    }
    if (!PERCENT.test(value) || Number(value) > 100) {
      errors[key] = [`${label} must be a percentage from 0 to 100, with at most two decimal places.`]
      return null
    }
    return Number((Number(value) / 100).toFixed(4))
  }
  const term = state.policyTermYears.trim()
  let policyTermYears: number | null = null
  if (term !== '') {
    if (WHOLE.test(term) && Number(term) >= MINIMUM_TERM_YEARS && Number(term) <= MAXIMUM_TERM_YEARS) {
      policyTermYears = Number(term)
    } else {
      errors['policyTermYears'] = [`Policy term must be a whole number of years from ${String(MINIMUM_TERM_YEARS)} to ${String(MAXIMUM_TERM_YEARS)}.`]
    }
  }
  const hasEscalation = captureFields.some((field) => field.fieldName === 'escalationPct')
  const fields: PolicyFieldsInput = {
    ...base,
    branchId: blankToNull(state.branchId),
    brokerageId: blankToNull(state.brokerageId),
    brokerId: blankToNull(state.brokerId),
    brokerConsultantStaffId: blankToNull(state.brokerConsultantStaffId),
    marketingAssistantStaffId: blankToNull(state.marketingAssistantStaffId),
    productProviderId: blankToNull(state.productProviderId),
    productId: blankToNull(state.productId),
    groupSchemeId: blankToNull(state.groupSchemeId),
    isSubmitted: state.isSubmitted,
    dateSubmitted: blankToNull(state.dateSubmitted),
    dateAccepted: blankToNull(state.dateAccepted),
    dateOfCommencement: blankToNull(state.dateOfCommencement),
    lifeAssuredDateOfBirth: blankToNull(state.lifeAssuredDateOfBirth),
    isTrustOrCompanyOwned: state.isTrustOrCompanyOwned === '' ? null : state.isTrustOrCompanyOwned === 'true',
    policyOwnerInitials: blankToNull(state.policyOwnerInitials),
    policyOwnerSurname: blankToNull(state.policyOwnerSurname),
    lifeAssuredInitials: blankToNull(state.lifeAssuredInitials),
    lifeAssuredSurname: blankToNull(state.lifeAssuredSurname),
    policyNumber: blankToNull(state.policyNumber),
    policyTermYears,
    monthlyPremium: money('monthlyPremium', 'Monthly premium'),
    annualPremium: money('annualPremium', 'Annual premium'),
    singleInvestmentAmount: money('singleInvestmentAmount', 'Single investment / lump sum'),
    escalationPct: hasEscalation ? percent('escalationPct', 'Escalation %') : null,
    commissionPctTakenByBroker: percent('commissionPctTakenByBroker', '% Commission taken by broker'),
    status: blankToNull(state.status),
    ntuReasonCategory: state.status === 'NotTakenUp' ? blankToNull(state.ntuReasonCategory) : null,
    ntuReasonText: state.status === 'NotTakenUp' ? blankToNull(state.ntuReasonText) : null,
    applicationRoute: blankToNull(state.applicationRoute),
    entryType: blankToNull(state.entryType),
    comments: blankToNull(state.comments),
    outstandingRequirements: blankToNull(state.outstandingRequirements),
    other: blankToNull(state.other),
  }
  return { fields, errors }
}

/** The provider's capture fields grouped under their section headings, in the order the API gives them. */
export function sectionsOf(captureFields: readonly PolicyCaptureField[]): { heading: string; fields: PolicyCaptureField[] }[] {
  const result: { heading: string; fields: PolicyCaptureField[] }[] = []
  for (const field of captureFields) {
    const section = result.find((item) => item.heading === field.sectionCode)
    if (section === undefined) {
      result.push({ heading: field.sectionCode, fields: [field] })
    } else {
      section.fields.push(field)
    }
  }
  return result
}

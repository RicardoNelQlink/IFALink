import { ApiError, useApi, type FieldErrors } from '../../api/client'
import { apiPath } from '../../api/path'
import { moneyValue } from '../../format/money'
import type { DuplicateConfirmation } from '../policies/policiesApi'

/** One field of the capture screen (E06-R06, E06-R09). `value` is as the API holds it: percentages are fractions. */
export interface CaptureField {
  code: string
  label: string
  kind: string
  requirement: 'Required' | 'Conditional' | 'Optional' | 'SystemGenerated'
  condition: string | null
  section: string | null
  isReadOnly: boolean
  value: string | number | boolean | null
  source: 'Extracted' | 'Manual'
  extractionStatus: 'Extracted' | 'NotFound' | 'Invalid' | 'Manual' | null
  extractionMessage: string | null
  extractedValue: string | null
}

export interface CaptureExtractionSummary {
  id: string
  status: string
  message: string | null
  isConfirmed: boolean
  confirmedAt: string | null
  confirmedByUserId: string | null
  version: number
}

/** The status of the submission step (domain model 10.4), which moves forward only (E06-R14). */
export type SubmissionStatus = 'Pending' | 'Submitted' | 'Acknowledged'

/**
 * The submission step of a submitted application (domain model 10.4, E06-R14): always Manual; the moment it was first recorded
 * as sent, the checklist of documents sent, the provider's reference (E06-R15), and its version, which the submission panel
 * sends back as `submissionVersion`.
 */
export interface SubmissionStep {
  id: string
  mode: string
  status: SubmissionStatus
  submittedAt: string | null
  checklist: string[]
  providerReference: string | null
  createdAt: string
  createdByUserId: string | null
  lastUpdatedAt: string
  lastUpdatedByUserId: string | null
  version: number
}

export interface ApplicationTask {
  id: string
  taskNumber: string
  title: string
  status: string
}

/** The fields an Increase may change (domain model 7.2, E06-R12): premiums as entered, the escalation % as a fraction. */
export interface IncreaseFigures {
  monthlyPremium: number | null
  annualPremium: number | null
  singleInvestmentAmount: number | null
  sumAssured: number | null
  escalationPct: number | null
}

/**
 * The increase of an Increase case (E06-R12): each field before and after, the date it commences, when it was captured once
 * submitted, and the version of its draft, which a save and a submission send back (null until a draft is saved).
 */
export interface ApplicationIncrease {
  id: string | null
  policyId: string
  caseId: string
  before: IncreaseFigures
  after: IncreaseFigures
  increaseCommencementDate: string | null
  capturedAt: string | null
  version: number | null
}

/**
 * `GET /api/cases/{id}/application`: the capture screen NB-STD of a New Business or Increase case. An Increase case has the
 * same screen pre-filled from its policy, with only the increase fields editable, and its `increase`.
 */
export interface ApplicationCaptureView {
  caseId: string
  caseType: string
  caseStatus: string
  screenCode: string
  policyRecordId: string
  policyIdDisplay: string
  version: number
  groupSchemeName: string | null
  fields: CaptureField[]
  statusOptions: string[]
  applicationRouteOptions: string[]
  policyNumberRequiredRoutes: string[]
  missingForSubmission: string[]
  extraction: CaptureExtractionSummary | null
  submission: SubmissionStep | null
  outstandingInformationTask: ApplicationTask | null
  escalationTask: ApplicationTask | null
  increase: ApplicationIncrease | null
}

export interface FieldResult {
  captureFieldCode: string
  label: string
  kind: string
  pdfFieldName: string
  value: string | null
  status: string
  message: string | null
}

/** The latest application form's extraction (W064). */
export interface ExtractionView {
  id: string
  caseId: string
  documentId: string | null
  status: 'Pending' | 'Extracted' | 'TemplateNotMatched' | 'Failed'
  message: string | null
  screenCode: string
  pdfTemplateName: string | null
  uploadedByUserId: string
  uploadedByName: string | null
  uploadedAt: string
  extractedAt: string | null
  fields: FieldResult[]
  isConfirmed: boolean
  confirmedAt: string | null
  confirmedByUserId: string | null
  confirmedByName: string | null
  version: number
}

export interface CaseExtraction {
  caseId: string
  extraction: ExtractionView | null
}

export interface ValidationWarning {
  ruleId: string
  fieldCode: string | null
  message: string
}

export interface WarningConfirmation {
  ruleId: string
  reason: string
}

export const STALE_VERSION = 'concurrency.stale'
export const CONFIRMATION_REQUIRED = 'validation.confirmation-required'
export const EXTRACTION_NOT_CONFIRMED = 'application.extraction-not-confirmed'
export const DUPLICATE_WARNING = 'policy.duplicate-warning'

/** The body of a draft save: every screen field by code, `null` for a field left empty (the API clears it). */
export type CaptureBody = Record<string, string | number | boolean | null>

/** The screen's form state: every field as the control holds it (text); a percentage as entered (3.25). */
export type CaptureFormState = Record<string, string>

const CASES = '/api/cases'

function options(signal?: AbortSignal): { signal: AbortSignal } | undefined {
  return signal === undefined ? undefined : { signal }
}

export function getApplication(caseId: string, signal?: AbortSignal): Promise<ApplicationCaptureView> {
  return useApi().get<ApplicationCaptureView>(apiPath(CASES, caseId, 'application'), options(signal))
}

/** The version of an Increase case's draft as read, sent back with a save and a submission; nothing for a New Business case. */
function increaseVersionOf(increaseVersion: number | null | undefined): { increaseVersion: number } | Record<string, never> {
  return increaseVersion === null || increaseVersion === undefined ? {} : { increaseVersion }
}

export function saveApplicationDraft(caseId: string, body: CaptureBody, version: number, duplicateConfirmation?: DuplicateConfirmation, increaseVersion?: number | null): Promise<ApplicationCaptureView> {
  return useApi().put<ApplicationCaptureView>(apiPath(CASES, caseId, 'application'), {
    ...body,
    version,
    ...increaseVersionOf(increaseVersion),
    ...(duplicateConfirmation === undefined ? {} : { duplicateConfirmation }),
  })
}

export function submitApplication(caseId: string, version: number, confirmations: readonly WarningConfirmation[], increaseVersion?: number | null): Promise<ApplicationCaptureView> {
  return useApi().post<ApplicationCaptureView>(apiPath(CASES, caseId, 'application', 'submit'), { version, confirmations, ...increaseVersionOf(increaseVersion) })
}

/** The increase fields with their labels, in screen order (E06-R12), for the before and after of an increase. */
export const INCREASE_FIGURES: readonly { key: keyof IncreaseFigures; label: string; percentage: boolean }[] = [
  { key: 'monthlyPremium', label: 'Monthly premium (R)', percentage: false },
  { key: 'annualPremium', label: 'Annual premium (R)', percentage: false },
  { key: 'singleInvestmentAmount', label: 'Single investment / lump sum (R)', percentage: false },
  { key: 'sumAssured', label: 'Sum assured or cover (R)', percentage: false },
  { key: 'escalationPct', label: 'Escalation %', percentage: true },
]

/**
 * `PUT /api/cases/{id}/submission` (E06-R14, E06-R15): the submission panel, which replaces what it records. On a New Business
 * case the policy's dates and policy number are sent; on an Increase case they are the policy's and read-only, so they are left
 * out (the API keeps them).
 */
export interface SubmissionBody {
  status: SubmissionStatus
  checklist: string[]
  providerReference: string | null
  dateSubmitted?: string | null
  dateAccepted?: string | null
  dateOfCommencement?: string | null
  policyNumber?: string | null
  version: number
  submissionVersion: number
  duplicateConfirmation?: DuplicateConfirmation
}

export function recordSubmission(caseId: string, body: SubmissionBody): Promise<ApplicationCaptureView> {
  return useApi().put<ApplicationCaptureView>(apiPath(CASES, caseId, 'submission'), body)
}

/** The statuses of the submission step, in the order it moves through them, with their labels. */
export const SUBMISSION_STATUSES: readonly { value: SubmissionStatus; label: string }[] = [
  { value: 'Pending', label: 'Pending (not yet sent to the provider)' },
  { value: 'Submitted', label: 'Submitted (sent to the provider)' },
  { value: 'Acknowledged', label: 'Acknowledged (the provider has responded)' },
]

export const CHECKLIST_MAX_ITEMS = 30
export const CHECKLIST_ITEM_MAX_LENGTH = 200
export const PROVIDER_REFERENCE_MAX_LENGTH = 100

/** The checklist from its text: one document per line, trimmed, blank lines dropped. */
export function checklistOf(text: string): string[] {
  return text.split('\n').map((line) => line.trim()).filter((line) => line !== '')
}

/** The client-side checks of the checklist; the API checks again. */
export function checklistProblem(items: readonly string[]): string | null {
  if (items.length > CHECKLIST_MAX_ITEMS) {
    return `The checklist names at most ${String(CHECKLIST_MAX_ITEMS)} documents.`
  }
  if (items.some((item) => item.length > CHECKLIST_ITEM_MAX_LENGTH)) {
    return `Describe each document in at most ${String(CHECKLIST_ITEM_MAX_LENGTH)} characters.`
  }
  const seen = new Set<string>()
  for (const item of items) {
    const key = item.toLowerCase()
    if (seen.has(key)) {
      return `"${item}" is listed more than once.`
    }
    seen.add(key)
  }
  return null
}

export function pendApplication(caseId: string, note: string | null): Promise<ApplicationCaptureView> {
  return useApi().post<ApplicationCaptureView>(apiPath(CASES, caseId, 'application', 'pend'), note === null ? {} : { note })
}

export function escalateApplication(caseId: string, note: string | null): Promise<ApplicationCaptureView> {
  return useApi().post<ApplicationCaptureView>(apiPath(CASES, caseId, 'application', 'escalate'), note === null ? {} : { note })
}

export function getExtraction(caseId: string, signal?: AbortSignal): Promise<CaseExtraction> {
  return useApi().get<CaseExtraction>(apiPath(CASES, caseId, 'application', 'extraction'), options(signal))
}

export function uploadApplicationForm(caseId: string, file: File): Promise<ExtractionView> {
  const form = new FormData()
  form.append('file', file, file.name)
  return useApi().postForm<ExtractionView>(apiPath(CASES, caseId, 'application', 'upload'), form)
}

export function confirmExtraction(caseId: string, extractionId: string, version: number): Promise<ExtractionView> {
  return useApi().post<ExtractionView>(apiPath(CASES, caseId, 'application', 'confirm'), { extractionId, version })
}

export const MAX_FORM_BYTES = 25 * 1024 * 1024

/** The client-side checks on the chosen application form; the API checks again. */
export function formFileProblem(file: File): string | null {
  if (!file.name.toLowerCase().endsWith('.pdf')) {
    return 'The application form must be a PDF file.'
  }
  if (file.size === 0) {
    return 'The file is empty.'
  }
  if (file.size > MAX_FORM_BYTES) {
    return 'The file is larger than 25 MB.'
  }
  return null
}

/** The warnings of a submission that needs confirmations, or null when the refusal was something else. */
export function warningsOf(error: unknown): ValidationWarning[] | null {
  if (!(error instanceof ApiError) || error.code !== CONFIRMATION_REQUIRED) {
    return null
  }
  const warnings = error.problem['warnings']
  if (!Array.isArray(warnings)) {
    return null
  }
  return warnings
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => ({
      ruleId: typeof item['ruleId'] === 'string' ? item['ruleId'] : '',
      fieldCode: typeof item['fieldCode'] === 'string' ? item['fieldCode'] : null,
      message: typeof item['message'] === 'string' ? item['message'] : '',
    }))
}

const REFUSALS: Readonly<Record<string, string>> = {
  [EXTRACTION_NOT_CONFIRMED]: 'Review and confirm the extracted information before submitting. Use Confirm extracted values above.',
  'application.extraction-pending': 'The form is still being read. Try again when the read has finished.',
  'application.already-submitted': 'The application is submitted already.',
  'application.not-submitted': 'Submit the application before recording its submission to the provider.',
  'application.already-pended': 'The case is pended for outstanding information already.',
  'application.not-pended': 'Pend the case for outstanding information before escalating.',
  'application.already-escalated': 'The outstanding information is escalated already.',
  'application.extraction-superseded': 'A later form was uploaded. Review its extraction instead.',
  'application.extraction-confirmed': 'The extracted information is confirmed already.',
  'application.nothing-extracted': 'Nothing was extracted from the form; capture the application manually.',
  'case.closed': 'The case is closed, so the application can no longer change.',
  [STALE_VERSION]: 'The application changed since you opened it. Reload it, check your entries and try again.',
}

/** The message of a refused action: the screen's own wording for the codes it knows, otherwise the API's. */
export function refusalMessage(error: ApiError): string {
  return REFUSALS[error.code] ?? error.title
}

/** A fraction as a percentage for a text input: 0.0325 is "3.25". */
export function percentText(fraction: number): string {
  return String(Number((fraction * 100).toFixed(4)))
}

/** The form state of a screen view: one text entry per editable field. */
export function formStateOf(fields: readonly CaptureField[]): CaptureFormState {
  const state: CaptureFormState = {}
  for (const field of fields) {
    const value = field.value
    if (value === null) {
      state[field.code] = ''
    } else if (field.kind === 'Percentage' && typeof value === 'number') {
      state[field.code] = percentText(value)
    } else if (field.kind === 'Date' && typeof value === 'string') {
      state[field.code] = value.slice(0, 10)
    } else {
      state[field.code] = String(value)
    }
  }
  return state
}

const MONEY = /^\d+(\.\d{1,2})?$/
const WHOLE = /^\d+$/

/**
 * The draft-save body from the form: every editable field, enumerations and identifiers by name, `null` for an empty one
 * (the API clears a field left out), percentages as fractions. Entries that are not numbers are returned as errors by
 * field code and nothing is sent.
 */
export function bodyOf(fields: readonly CaptureField[], state: CaptureFormState): { body: CaptureBody; errors: FieldErrors } {
  const body: CaptureBody = {}
  const errors: FieldErrors = {}
  for (const field of fields) {
    if (field.isReadOnly || field.requirement === 'SystemGenerated') {
      continue
    }
    const text = (state[field.code] ?? '').trim()
    switch (field.kind) {
      case 'TickBox':
        body[field.code] = text === 'true'
        break
      case 'YesNo':
        body[field.code] = text === '' ? null : text === 'true'
        break
      case 'WholeNumber':
        if (text !== '' && !WHOLE.test(text)) {
          errors[field.code] = [`${field.label} must be a whole number.`]
        }
        body[field.code] = text === '' ? null : Number(text)
        break
      case 'Currency': {
        const amount = moneyValue(text)
        if (text !== '' && amount === null) {
          errors[field.code] = [`${field.label} must be an amount in rand, with at most two decimal places, such as R 1 284.50.`]
        }
        body[field.code] = text === '' ? null : amount
        break
      }
      case 'Percentage':
        if (text !== '' && (!MONEY.test(text) || Number(text) > 100)) {
          errors[field.code] = [`${field.label} must be a percentage from 0 to 100, with at most two decimal places.`]
        }
        body[field.code] = text === '' ? null : Number((Number(text) / 100).toFixed(4))
        break
      default:
        body[field.code] = text === '' ? null : text
    }
  }
  return { body, errors }
}

/** The lookup list behind a dropdown field, with the role it is limited to, by field code. */
export const LOOKUPS: Readonly<Record<string, { list: string; roleType?: string }>> = {
  branchId: { list: 'branches' },
  brokerageId: { list: 'brokerages' },
  brokerId: { list: 'brokers' },
  brokerConsultantStaffId: { list: 'staff', roleType: 'BrokerConsultant' },
  marketingAssistantStaffId: { list: 'staff', roleType: 'MarketingAssistant' },
  groupSchemeId: { list: 'group-schemes' },
  productProviderId: { list: 'providers' },
  productId: { list: 'products' },
}

/** Groups the fields into consecutive runs of the same section, in the API's order; a null section is the main screen. */
export function groupsOf(fields: readonly CaptureField[]): { heading: string | null; fields: CaptureField[] }[] {
  const groups: { heading: string | null; fields: CaptureField[] }[] = []
  for (const field of fields) {
    const last = groups[groups.length - 1]
    if (last !== undefined && last.heading === field.section) {
      last.fields.push(field)
    } else {
      groups.push({ heading: field.section, fields: [field] })
    }
  }
  return groups
}

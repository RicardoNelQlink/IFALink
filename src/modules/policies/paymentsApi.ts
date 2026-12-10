import type { FieldErrors } from '../../api/client'
import { ApiError, useApi } from '../../api/client'
import { apiPath } from '../../api/path'
import type { Page } from '../cases/caseDetailApi'
import { moneyValue } from '../../format/money'
import { todayInTenantZone } from '../admin/format'
import { POLICY_TAB_PAGE_SIZE } from './policiesApi'

/** A payment update as the Payments tab lists it (E03-R16, domain model 7.3); enumerations by name. */
export interface PaymentUpdateItem {
  id: string
  policyId: string
  paymentAmount: number | null
  paymentDate: string | null
  paymentStatus: string | null
  /** The policy status selected with the update: a snapshot, fixed at creation (OI-69). */
  policyStatus: string | null
  ntuReasonCategory: string | null
  ntuReasonText: string | null
  comment: string | null
  lapseAmount: number | null
  lapseDate: string | null
  /** The estimated IFAnet revenue (AH) of the calculator when the update was created; null while none was calculated. */
  originalAmount: number | null
  rateSetVersionId: string | null
  createdAt: string
  createdByUserId: string | null
  lastUpdatedAt: string
  version: number
}

/** `POST /api/policies/{id}/payments` (`payment.update`, E03-R15): every field is optional (OI-113); Original Amount is the calculator's, not sent. */
export interface PaymentUpdateInput {
  paymentAmount: number | null
  paymentDate: string | null
  paymentStatus: string | null
  /** The status selected when it differs from the policy's current one; null keeps the current status. */
  policyStatus: string | null
  ntuReasonCategory: string | null
  ntuReasonText: string | null
  comment: string | null
  lapseAmount: number | null
  lapseDate: string | null
}

export const PAYMENT_STATUS_OPTIONS = [
  { value: '', label: 'Not set' },
  { value: 'Ok', label: 'Ok' },
  { value: 'Query', label: 'Query' },
] as const

export function paymentStatusLabel(status: string | null): string {
  return status === null ? '–' : (PAYMENT_STATUS_OPTIONS.find((option) => option.value === status)?.label ?? status)
}

/** `GET /api/policies/{id}/payments` (`content.view`, scoped): the policy's payment updates, newest first. */
export function listPolicyPayments(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page<PaymentUpdateItem>> {
  const params = new URLSearchParams({ limit: String(POLICY_TAB_PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get<Page<PaymentUpdateItem>>(`${apiPath('/api/policies', id, 'payments')}?${params.toString()}`, signal === undefined ? undefined : { signal })
}

/**
 * Original Amount as a payment update created now would store it (`GET /api/policies/{id}/payments/original-amount`,
 * `payment.update`; E03-R14, E16-R02): `Calculated` with the amount (0 with `manualRevenueRequired` until the override is
 * captured on the Commissions Calculator, E16-R12), or why there is none. Nothing is stored; the update's own figure is
 * calculated again when it is saved.
 */
export interface OriginalAmountPreview {
  status: 'Calculated' | 'SubmissionDateRequired' | 'RatesNotConfigured'
  amount: number | null
  manualRevenueRequired: boolean
  rateSetVersionNo: number | null
  submissionDate: string | null
}

export function getOriginalAmountPreview(id: string, signal?: AbortSignal): Promise<OriginalAmountPreview> {
  return useApi().get<OriginalAmountPreview>(apiPath('/api/policies', id, 'payments', 'original-amount'), signal === undefined ? undefined : { signal })
}

/** The code of the 409 the API gives when a request identifier was already used for another policy or by another user (ADR-0040). */
export const REQUEST_REUSED_CODE = 'request.reused'

/** A new request identifier: one per user action, kept until the create succeeds (ADR-0040). */
export function newRequestId(): string {
  return crypto.randomUUID()
}

/** The update a create answered with, and whether the answer was a replay of a save already recorded (200 where the first got 201). */
export interface PaymentUpdateCreated {
  item: PaymentUpdateItem
  replayed: boolean
}

/**
 * `POST /api/policies/{id}/payments` (`payment.update`): saving also sets the policy's current status (OI-69). The
 * `requestId` makes the request safe to repeat: the API answers a repeat with the update the first request created, with 200
 * where the first got 201, and either is a success here (ADR-0040); `replayed` is true for the 200.
 */
export async function createPaymentUpdate(id: string, input: PaymentUpdateInput, requestId: string): Promise<PaymentUpdateCreated> {
  let status = 201
  const item = await useApi().post<PaymentUpdateItem>(apiPath('/api/policies', id, 'payments'), { ...input, requestId }, { onStatus: (value) => { status = value } })
  return { item, replayed: status === 200 }
}

/** `PUT /api/policies/{id}/payments/{paymentId}` (`payment.update`, E03-R16): the payment fields, with the version read. */
export interface PaymentUpdateEdit {
  paymentAmount: number | null
  paymentDate: string | null
  paymentStatus: string | null
  comment: string | null
  lapseAmount: number | null
  lapseDate: string | null
}

export function editPaymentUpdate(id: string, paymentId: string, input: PaymentUpdateEdit, version: number): Promise<PaymentUpdateItem> {
  return useApi().put<PaymentUpdateItem>(apiPath('/api/policies', id, 'payments', paymentId), { ...input, version })
}

/**
 * One payment update of the policy, read by its id (UX-07): null when the policy has no such update (404
 * payment-update.not-found), so the screen says it was not found only when it is not there. Any other refusal (the policy
 * outside the caller's scope, a permission) is thrown as before and shown as an error, never as "not found".
 */
export async function getPaymentUpdate(id: string, paymentId: string, signal?: AbortSignal): Promise<PaymentUpdateItem | null> {
  try {
    return await useApi().get<PaymentUpdateItem>(apiPath('/api/policies', id, 'payments', paymentId), signal === undefined ? undefined : { signal })
  } catch (caught) {
    if (caught instanceof ApiError && caught.status === 404 && caught.code === 'payment-update.not-found') {
      return null
    }
    throw caught
  }
}

/** What the Add payment update screen holds while the user types (E03-R14). */
export interface PaymentFormState {
  paymentAmount: string
  paymentDate: string
  paymentStatus: string
  policyStatus: string
  ntuReasonCategory: string
  ntuReasonText: string
  comment: string
  lapseAmount: string
  lapseDate: string
}

/** A new form, the policy status pre-filled with the policy's current one (domain model 7.3). */
export function emptyPaymentForm(currentStatus: string | null): PaymentFormState {
  return {
    paymentAmount: '',
    paymentDate: '',
    paymentStatus: '',
    policyStatus: currentStatus ?? '',
    ntuReasonCategory: '',
    ntuReasonText: '',
    comment: '',
    lapseAmount: '',
    lapseDate: '',
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Today as yyyy-mm-dd in the tenant's time zone, for the "not in the future" check the API repeats. */
export function todayText(now: Date = new Date()): string {
  return todayInTenantZone(now)
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * The request from the form, with the errors found before sending (E03-R15): Payment Amount greater than 0, Payment Date a
 * date not in the future, both lapse fields when the status is Lapse, an NTU reason category with Not Taken Up and text for
 * NTU Other. Nothing else is mandatory (OI-113). The API repeats every check.
 */
export function paymentInputFromForm(state: PaymentFormState, currentStatus: string | null, today: string): { input: PaymentUpdateInput; errors: FieldErrors } {
  const errors: FieldErrors = {}
  const status = state.policyStatus === '' ? currentStatus : state.policyStatus
  const selected = state.policyStatus !== '' && state.policyStatus !== currentStatus ? state.policyStatus : null

  const amount = state.paymentAmount.trim()
  let paymentAmount: number | null = null
  if (amount !== '') {
    const value = moneyValue(amount)
    if (value === null || value <= 0) {
      errors['paymentAmount'] = ['Payment amount must be an amount in rand greater than 0, with at most two decimal places, such as R 1 284.50.']
    } else {
      paymentAmount = value
    }
  }

  const paymentDate = blankToNull(state.paymentDate)
  if (paymentDate !== null && (!DATE.test(paymentDate) || Number.isNaN(Date.parse(paymentDate)))) {
    errors['paymentDate'] = ['Payment Date must be a date (yyyy-mm-dd).']
  } else if (paymentDate !== null && paymentDate > today) {
    errors['paymentDate'] = ['Payment Date cannot be in the future.']
  }

  let lapseAmount: number | null = null
  let lapseDate: string | null = null
  if (status === 'Lapse') {
    const lapse = state.lapseAmount.trim()
    if (lapse === '') {
      errors['lapseAmount'] = ['Lapse Amount is required when the policy status is Lapse.']
    } else if (moneyValue(lapse) === null) {
      errors['lapseAmount'] = ['Lapse amount must be an amount in rand, with at most two decimal places, such as R 1 284.50.']
    } else {
      lapseAmount = moneyValue(lapse)
    }
    lapseDate = blankToNull(state.lapseDate)
    if (lapseDate === null) {
      errors['lapseDate'] = ['Lapse Date is required when the policy status is Lapse.']
    } else if (!DATE.test(lapseDate) || Number.isNaN(Date.parse(lapseDate))) {
      errors['lapseDate'] = ['Lapse Date must be a date (yyyy-mm-dd).']
    }
  }

  const ntu = selected === 'NotTakenUp'
  if (ntu && state.ntuReasonCategory === '') {
    errors['ntuReasonCategory'] = ['Choose an NTU category when the policy status is Not Taken Up.']
  } else if (ntu && state.ntuReasonCategory === 'Other' && state.ntuReasonText.trim() === '') {
    errors['ntuReasonText'] = ['Write the reason for NTU Other.']
  }

  return {
    errors,
    input: {
      paymentAmount,
      paymentDate,
      paymentStatus: blankToNull(state.paymentStatus),
      policyStatus: selected,
      ntuReasonCategory: ntu ? blankToNull(state.ntuReasonCategory) : null,
      ntuReasonText: ntu && state.ntuReasonCategory === 'Other' ? blankToNull(state.ntuReasonText) : null,
      comment: blankToNull(state.comment),
      lapseAmount,
      lapseDate,
    },
  }
}

/** The edit form as the update stands. The policy status and the NTU reason are fixed at creation, so they are not edited. */
export function editFormOf(item: PaymentUpdateItem): PaymentFormState {
  return {
    ...emptyPaymentForm(item.policyStatus),
    paymentAmount: item.paymentAmount === null ? '' : item.paymentAmount.toFixed(2),
    paymentDate: item.paymentDate ?? '',
    paymentStatus: item.paymentStatus ?? '',
    comment: item.comment ?? '',
    lapseAmount: item.lapseAmount === null ? '' : item.lapseAmount.toFixed(2),
    lapseDate: item.lapseDate ?? '',
  }
}

/**
 * The edit request from the form, with the errors found before sending (E03-R16): the same checks as a new update, with
 * the lapse fields required when the update carried the status Lapse. The API repeats every check.
 */
export function paymentEditFromForm(state: PaymentFormState, item: PaymentUpdateItem, today: string): { input: PaymentUpdateEdit; errors: FieldErrors } {
  const { input, errors } = paymentInputFromForm({ ...state, policyStatus: item.policyStatus ?? '' }, item.policyStatus, today)
  return {
    errors,
    input: {
      paymentAmount: input.paymentAmount,
      paymentDate: input.paymentDate,
      paymentStatus: input.paymentStatus,
      comment: input.comment,
      lapseAmount: input.lapseAmount,
      lapseDate: input.lapseDate,
    },
  }
}

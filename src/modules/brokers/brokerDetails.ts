import type { FieldErrors } from '../../api/client'
import type { BrokerDetails, BrokerDetailsInput } from './brokersApi'
import { todayInTenantZone } from '../admin/format'

/** The permission that edits Broker Details (E09-R03). */
export const BROKER_MANAGE = 'broker.manage'

/** The Broker Details form: every value a string or a tick box, so a control can bind to it; dates are `yyyy-mm-dd`. */
export interface BrokerDetailsForm {
  title: string
  titleOther: string
  firstNames: string
  surname: string
  knownAs: string
  brokerageId: string
  principal: string
  popiaCompliant: boolean
  popiaConsentDate: string
  dateOfBirth: string
  fspNumber: string
  dateAccepted: string
  classificationId: string
  statusId: string
  brokerRating: string
  area: string
  postalAddress: string
  physicalAddress: string
  postalCode: string
  telephone: string
  cellPhone: string
  fax: string
  email: string
  assistantFullNames: string
  emailAssistant: string
  brokerConsultantStaffId: string
  bcAsOf: string
  marketingAssistantStaffId: string
  sendSms: boolean
  smsCom: boolean
  smsCell: boolean
  referredBy: string
  comment: string
}

/**
 * ADR-0067: the broker fields never written to an unsaved draft: the identity numbers, encrypted at column level (E14-R02).
 * The form shows them and never edits them; they are listed so that they stay out if it ever does.
 */
export const BROKER_DETAILS_DRAFT_EXCLUDED: readonly string[] = ['identityNumber', 'assistantIdNumber']

export function formFrom(details: BrokerDetails): BrokerDetailsForm {
  return {
    title: details.title ?? '',
    titleOther: details.titleOther ?? '',
    firstNames: details.firstNames,
    surname: details.surname,
    knownAs: details.knownAs ?? '',
    brokerageId: details.brokerage.id,
    principal: details.principal ?? '',
    popiaCompliant: details.popiaCompliant,
    popiaConsentDate: details.popiaConsentDate ?? '',
    dateOfBirth: details.dateOfBirth ?? '',
    fspNumber: details.fspNumber ?? '',
    dateAccepted: details.dateAccepted ?? '',
    classificationId: details.classification?.id ?? '',
    statusId: details.status?.id ?? '',
    brokerRating: details.brokerRating ?? '',
    area: details.area ?? '',
    postalAddress: details.postalAddress ?? '',
    physicalAddress: details.physicalAddress ?? '',
    postalCode: details.postalCode ?? '',
    telephone: details.telephone ?? '',
    cellPhone: details.cellPhone ?? '',
    fax: details.fax ?? '',
    email: details.email ?? '',
    assistantFullNames: details.assistantFullNames ?? '',
    emailAssistant: details.emailAssistant ?? '',
    brokerConsultantStaffId: details.brokerConsultant?.id ?? '',
    bcAsOf: details.bcAsOf ?? '',
    marketingAssistantStaffId: details.marketingAssistant?.id ?? '',
    sendSms: details.sendSms,
    smsCom: details.smsCom,
    smsCell: details.smsCell,
    referredBy: details.referredBy ?? '',
    comment: details.comment ?? '',
  }
}

function optional(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * The body of a save: every field, as the API replaces the whole record. Dependent values follow their rules (E09-R14): the
 * consent date goes only with the tick box, the other title only with `Other`, the as-of date only with a Broker Consultant.
 */
export function inputFrom(form: BrokerDetailsForm, version: number): BrokerDetailsInput {
  return {
    version,
    title: optional(form.title),
    titleOther: form.title === 'Other' ? optional(form.titleOther) : null,
    firstNames: form.firstNames.trim(),
    surname: form.surname.trim(),
    knownAs: optional(form.knownAs),
    brokerageId: form.brokerageId,
    principal: optional(form.principal),
    popiaCompliant: form.popiaCompliant,
    popiaConsentDate: form.popiaCompliant ? optional(form.popiaConsentDate) : null,
    dateOfBirth: optional(form.dateOfBirth),
    fspNumber: optional(form.fspNumber),
    dateAccepted: optional(form.dateAccepted),
    classificationId: optional(form.classificationId),
    statusId: optional(form.statusId),
    brokerRating: optional(form.brokerRating),
    area: optional(form.area),
    postalAddress: optional(form.postalAddress),
    physicalAddress: optional(form.physicalAddress),
    postalCode: optional(form.postalCode),
    telephone: optional(form.telephone),
    cellPhone: optional(form.cellPhone),
    fax: optional(form.fax),
    email: optional(form.email),
    assistantFullNames: optional(form.assistantFullNames),
    emailAssistant: optional(form.emailAssistant),
    brokerConsultantStaffId: optional(form.brokerConsultantStaffId),
    bcAsOf: form.brokerConsultantStaffId === '' ? null : optional(form.bcAsOf),
    marketingAssistantStaffId: optional(form.marketingAssistantStaffId),
    sendSms: form.sendSms,
    smsCom: form.smsCom,
    smsCell: form.smsCell,
    referredBy: optional(form.referredBy),
    comment: optional(form.comment),
  }
}

/** Today as `yyyy-mm-dd` in the tenant's time zone; the API decides again. */
export function today(): string {
  return todayInTenantZone()
}

/**
 * The rules checked as the user types, for immediate feedback (the API checks them all again): the POPIA consent date is
 * required when the tick box is ticked and not in the future (E09-R14); the date of birth is not in the future; the as-of
 * date needs a Broker Consultant; the other title needs the title `Other`'s text. Keyed by the API's field names.
 */
export function validateForm(form: BrokerDetailsForm, now: string = today()): FieldErrors {
  const errors: FieldErrors = {}
  if (form.firstNames.trim() === '') {
    errors['firstNames'] = ['Enter the first names.']
  }
  if (form.surname.trim() === '') {
    errors['surname'] = ['Enter the surname.']
  }
  if (form.brokerageId === '') {
    errors['brokerageId'] = ['Choose the brokerage.']
  }
  if (form.title === 'Other' && form.titleOther.trim() === '') {
    errors['titleOther'] = ['Enter the title when the title is Other.']
  }
  if (form.popiaCompliant) {
    if (form.popiaConsentDate === '') {
      errors['popiaConsentDate'] = ['Enter the date the broker gave POPIA consent.']
    } else if (form.popiaConsentDate > now) {
      errors['popiaConsentDate'] = ['The POPIA consent date must not be in the future.']
    }
  }
  if (form.dateOfBirth > now) {
    errors['dateOfBirth'] = ['The date of birth must not be in the future.']
  }
  if (form.bcAsOf !== '' && form.brokerConsultantStaffId === '') {
    errors['bcAsOf'] = ['Choose a Broker Consultant before entering the as-of date.']
  }
  return errors
}

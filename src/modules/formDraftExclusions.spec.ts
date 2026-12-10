import { describe, expect, it } from 'vitest'
import { HIGH_SENSITIVITY_FIELDS } from '../stores/formDrafts'
import { BROKER_DETAILS_DRAFT_EXCLUDED, formFrom } from './brokers/brokerDetails'
import { brokerDetails } from './brokers/fixtures'
import { CASE_CREATE_DRAFT_EXCLUDED, emptyDraft } from './cases/caseCreateApi'
import { MEMBERSHIP_DRAFT_EXCLUDED, type MembershipSaveBody } from './membership/membershipApi'
import { emptyFields } from './policies/policiesApi'
import { formStateOf, POLICY_DRAFT_EXCLUDED } from './policies/policyForm'

/**
 * ADR-0067 decision 3: a field classified high sensitivity in the domain model (encrypted at column level, E14-R02:
 * `broker.identity_number`, `broker.assistant_id_number`, `membership_application.identity_number` and
 * `membership_application.assistant_identity_number`) is never written to a draft. Each form's exclusion list is checked
 * against its fields, so that a high-sensitivity field added later fails here until it is excluded in the same change. A
 * field named like an identity or passport number is taken to be one.
 */
const NAMED_LIKE_AN_IDENTITY_NUMBER = /(?:^|[a-z])(?:id|identity)number$|passport/i

function sensitive(fields: readonly string[]): string[] {
  return fields.filter((field) => HIGH_SENSITIVITY_FIELDS.has(field) || NAMED_LIKE_AN_IDENTITY_NUMBER.test(field))
}

/** Every field of the membership capture form, as it is saved: the compiler holds this list to the request body. */
const MEMBERSHIP_FIELDS: Record<keyof MembershipSaveBody, null> = {
  version: null,
  branchId: null,
  brokerageName: null,
  fspRegistrationNo: null,
  businessEntityType: null,
  businessEntityOther: null,
  telephone: null,
  fax: null,
  physicalAddress: null,
  physicalCode: null,
  postalAddress: null,
  postalCode: null,
  firstNames: null,
  surname: null,
  knownAs: null,
  title: null,
  titleOther: null,
  identityNumberType: null,
  identityNumber: null,
  dateOfBirth: null,
  highestQualification: null,
  dateOfEmployment: null,
  statusInFsp: null,
  cellPhone: null,
  directOfficeNumber: null,
  directFax: null,
  email: null,
  assistantEmail: null,
  assistantFullNames: null,
  assistantIdentityNumberType: null,
  assistantIdentityNumber: null,
}

const FORMS: [string, readonly string[], readonly string[]][] = [
  ['NewBusinessCapture', Object.keys(emptyDraft()), CASE_CREATE_DRAFT_EXCLUDED],
  ['Policy', [...Object.keys(formStateOf(emptyFields())), 'reason'], POLICY_DRAFT_EXCLUDED],
  // The broker form and the record it edits: the identity numbers are shown, never edited, and are excluded all the same.
  ['BrokerDetails', [...Object.keys(formFrom(brokerDetails())), ...Object.keys(brokerDetails())], BROKER_DETAILS_DRAFT_EXCLUDED],
  ['MembershipCapture', Object.keys(MEMBERSHIP_FIELDS), MEMBERSHIP_DRAFT_EXCLUDED],
]

describe('form draft exclusions (IFALink-qe05, ADR-0067)', () => {
  it.each(FORMS)('%s_EveryHighSensitivityField_IsExcluded', (_name, fields, excluded) => {
    for (const field of sensitive(fields)) {
      expect(excluded).toContain(field)
    }
  })

  it.each(FORMS)('%s_EveryExcludedField_IsClassifiedHighSensitivity', (_name, _fields, excluded) => {
    for (const field of excluded) {
      expect(HIGH_SENSITIVITY_FIELDS.has(field)).toBe(true)
    }
  })

  it('TheClassification_NamesTheEncryptedColumnsOfTheDomainModel', () => {
    expect([...HIGH_SENSITIVITY_FIELDS].sort()).toEqual(['assistantIdNumber', 'assistantIdentityNumber', 'identityNumber'])
  })

  it.each<[string, readonly string[]]>([
    ['BrokerDetails', ['identityNumber', 'assistantIdNumber']],
    ['MembershipCapture', ['identityNumber', 'assistantIdentityNumber']],
  ])('%s_ExcludesItsIdentityNumbers', (name, expected) => {
    const excluded = FORMS.find(([form]) => form === name)?.[2] ?? []

    expect([...excluded].sort()).toEqual([...expected].sort())
  })

  it('TheIdentityTypes_AreNotHighSensitivity', () => {
    expect(sensitive(['identityNumberType', 'assistantIdentityNumberType', 'identityType'])).toEqual([])
  })
})

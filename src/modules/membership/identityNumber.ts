/**
 * The identity number rules of E08-R05 (OI-43), evaluated here for immediate feedback; the API checks
 * everything again on submission. A South African ID is 13 digits with a valid check digit whose date
 * part matches the date of birth, and each failure blocks. A foreign ID or passport number cannot be
 * checked: it is accepted with a warning the user confirms.
 */
export type IdentityType = 'SouthAfricanId' | 'ForeignId' | 'Passport'

export const SA_ID_LENGTH = 13
export const FOREIGN_MIN_LENGTH = 3
export const FOREIGN_MAX_LENGTH = 20

/** The rule codes the API records when the warning is confirmed. */
export const FOREIGN_IDENTITY_RULE = 'membership.foreign-identity-number'
export const ASSISTANT_FOREIGN_IDENTITY_RULE = 'membership.assistant-foreign-identity-number'

/** True when `value` is 13 digits whose Luhn check digit is valid. */
export function hasValidChecksum(value: string): boolean {
  if (!/^\d{13}$/.test(value)) {
    return false
  }
  let sum = 0
  for (let index = 0; index < SA_ID_LENGTH; index += 1) {
    let digit = Number(value[SA_ID_LENGTH - 1 - index])
    if (index % 2 === 1) {
      digit *= 2
      if (digit > 9) {
        digit -= 9
      }
    }
    sum += digit
  }
  return sum % 10 === 0
}

/** True when the first six digits (YYMMDD) are the date of birth (`yyyy-MM-dd`); the century is not in the number. */
export function datePartMatches(id: string, dateOfBirth: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth)
  if (match === null || id.length < 6) {
    return false
  }
  return id.slice(0, 6) === `${(match[1] ?? '').slice(2)}${match[2] ?? ''}${match[3] ?? ''}`
}

/**
 * True when the API returned the number masked (asterisks, then at most the last four characters: ADR-0028, E09-R11).
 * A masked value is shown as returned; it is not an identity number and is never judged or sent back.
 */
export function isMaskedIdentity(value: string): boolean {
  return value.includes('*')
}

/** The blocking message for an identity number, or null when it passes. An empty or masked number is not judged here. */
export function identityProblem(type: IdentityType | '', number: string, dateOfBirth: string, label: string): string | null {
  const value = number.trim()
  if (value === '' || isMaskedIdentity(value)) {
    return null
  }
  if (type === '') {
    return 'Choose the identity type.'
  }
  if (type === 'SouthAfricanId') {
    if (!hasValidChecksum(value)) {
      return `${label} is not a valid South African ID number: 13 digits with a valid check digit.`
    }
    if (dateOfBirth !== '' && !datePartMatches(value, dateOfBirth)) {
      return `${label} does not match the date of birth.`
    }
    return null
  }
  if (value.length < FOREIGN_MIN_LENGTH || value.length > FOREIGN_MAX_LENGTH || !/^[A-Za-z0-9]+$/.test(value)) {
    return `${label} must be ${String(FOREIGN_MIN_LENGTH)} to ${String(FOREIGN_MAX_LENGTH)} letters and digits.`
  }
  return null
}

/** True when the number is a foreign ID or passport number that needs the confirmed warning. */
export function needsWarning(type: IdentityType | '', number: string): boolean {
  return (type === 'ForeignId' || type === 'Passport') && number.trim() !== '' && !isMaskedIdentity(number) && identityProblem(type, number, '', '') === null
}

import type { FieldErrors } from '../../api/client'
import type { BrokerAgeBracket, BrokerCaptureConsent, BrokerDemographics, BrokerDemographicsInput } from './brokersApi'

/**
 * E09-R09: the statement every capture screen of third-party information shows. Spouse or partner, children and personal
 * assistant information is captured on the broker's confirmation, given as part of the consent recorded at membership
 * onboarding, that it is provided with the person's knowledge and consent and, for a child, that the broker is the competent
 * person.
 */
export const THIRD_PARTY_STATEMENT =
  'The broker has confirmed, as part of the consent given at membership onboarding, that this information is provided with the knowledge and consent of the person concerned and, for a child, that the broker is the competent person. It is used only for relationship management.'

/** The permission of the Additional Broker Details screen (E09 section 7). */
export const RELATIONSHIP_MANAGE = 'relationship.manage'

/** A form value as the API takes it: trimmed, and null when blank (every field of the tab is optional, E09-R04). */
export function optional(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/** The messages the API returned for one field, if any. */
export function fieldErrors(errors: FieldErrors, field: string): string[] {
  return errors[field] ?? []
}

/**
 * The fields a save of `/demographics` sends, as last read (`details`): a save replaces every scalar section, so a section's
 * form sends its own values over these and the other sections are kept as they are.
 */
export function demographicsInput(details: BrokerDemographics): BrokerDemographicsInput {
  // Everything but what the API reports and never takes.
  const input: Partial<BrokerDemographics> & BrokerDemographicsInput = { ...details }
  delete input.brokerId
  delete input.lastUpdatedAt
  delete input.consent
  delete input.warnings
  return input
}

/** The age brackets of E09-R05 (OI-65: 51 to 59 added; OI-103 open with the client for its own file). */
export const AGE_BRACKETS: readonly { value: BrokerAgeBracket; label: string }[] = [
  { value: 'Age18To35', label: '18 to 35' },
  { value: 'Age36To50', label: '36 to 50' },
  { value: 'Age51To59', label: '51 to 59' },
  { value: 'Age60Plus', label: '60+' },
]

/** What the tab says about the broker's consent before a capture (E09-R09, BA ruling 2 November 2026); null when it stands. */
export function consentNotice(consent: BrokerCaptureConsent): string | null {
  if (consent === 'Withdrawn') {
    return 'The broker has withdrawn consent, so relationship information cannot be captured.'
  }
  if (consent === 'NotRecorded') {
    return 'No consent is recorded for this broker. Information can still be captured; record the consent when it is available.'
  }
  return null
}

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/

/**
 * A percentage as typed (0 to 100, at most two decimal places) in hundredths of a per cent, so totals are added as whole numbers
 * and never in floating point; null when blank, undefined when it is not a percentage of that form.
 */
export function percentHundredths(value: string): number | null | undefined {
  const trimmed = value.trim()
  if (trimmed === '') {
    return null
  }
  if (!PERCENT.test(trimmed)) {
    return undefined
  }
  const [whole = '0', fraction = ''] = trimmed.split('.')
  const hundredths = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return hundredths > 10000 ? undefined : hundredths
}

/** A percentage in hundredths as the fraction the API takes (6000 is 0.6): the division of whole numbers is exact to four places. */
export function hundredthsToFraction(hundredths: number): number {
  return hundredths / 10000
}

/** A fraction from the API as a percentage with two decimal places for a form ("60.00"); blank when not filled. */
export function fractionToPercent(fraction: number | null): string {
  return fraction === null ? '' : (Math.round(fraction * 10000) / 100).toFixed(2)
}

/**
 * Money as it is typed (audit step 5): an amount in rand with at most two decimal places, which may be written as the
 * screens show it, "R 1 284.50", with the rand sign and spaces between the thousands. The sign and every kind of space
 * (ordinary, no-break and narrow no-break, which `Intl` puts between thousands) are removed; what is left must be digits
 * with an optional full stop and one or two decimals. A comma is not accepted, as either separator: whether it is the
 * decimal or the thousands separator is the open separator convention (OI-58), so it is refused rather than guessed.
 *
 * The amount stays the text of a decimal ("1284.50"): the caller decides how it is sent, and the browser never rounds it.
 */
const SPACES = /[\s  ]/g
const RAND_SIGN = /^r/i
const AMOUNT = /^\d+(\.\d{1,2})?$/

/** The amount as a decimal's text without the sign or spaces, or null when the text is not an amount in rand. */
export function moneyText(input: string): string | null {
  const compact = input.replace(SPACES, '').replace(RAND_SIGN, '')
  return AMOUNT.test(compact) ? compact : null
}

/** The amount as a number for a request body, or null when the text is not an amount in rand. */
export function moneyValue(input: string): number | null {
  const text = moneyText(input)
  return text === null ? null : Number(text)
}

/** The keyboard for an amount or a percentage: digits and a decimal point. */
export const DECIMAL_INPUT = 'decimal'

/** The keyboard for a whole number: digits only. */
export const WHOLE_NUMBER_INPUT = 'numeric'

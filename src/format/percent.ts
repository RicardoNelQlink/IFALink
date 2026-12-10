/**
 * The one place percentages are written for display (UX-01). Every percentage on screen comes from one of these, so the
 * unit is always stated where it is formatted, never assumed by a template:
 *
 * - {@link percentFromFraction}: the API sends a fraction (0.125 is 12.5%): the PP rate, an escalation, a broker split;
 * - {@link percentFromValue}: the API sends a percentage already (12.5 is 12.5%): AP, report and dashboard ratios;
 * - {@link cssPercent}: a width or position in CSS, never shown as text.
 *
 * Digits are moved and rounded as decimal text, half away from zero, so binary floating point never adds or drops a digit
 * (0.011375 reads 1.1375%, not 1.1375000000000002%). The ESLint rule in eslint.config.js refuses a "%" written anywhere else.
 */

export interface PercentOptions {
  /** Exactly this many decimal places, rounded half away from zero (2 gives 12.50%). */
  decimals?: number
  /** At most this many decimal places, rounded half away from zero, without trailing zeros (4 gives 1.1375%, 12.5%). */
  maxDecimals?: number
}

const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/

/** A number as plain decimal text, without an exponent. */
function decimalText(value: number): string {
  const text = String(value)
  if (!/e/i.test(text)) {
    return text
  }
  return value.toFixed(20).replace(/\.?0+$/, '')
}

/** Moves the decimal point of decimal text two places to the right. */
function timesHundred(text: string): string | null {
  const match = DECIMAL.exec(text)
  if (match === null) {
    return null
  }
  const [, sign = '', whole = '', fraction = ''] = match
  const digits = whole + fraction.padEnd(2, '0')
  const left = digits.slice(0, whole.length + 2).replace(/^0+(?=\d)/, '')
  const right = digits.slice(whole.length + 2)
  return `${sign}${left}${right === '' ? '' : `.${right}`}`
}

/** Rounds decimal text half away from zero to the options' places; unchanged without options. */
function rounded(text: string, options: PercentOptions): string {
  const places = options.decimals ?? options.maxDecimals
  const match = DECIMAL.exec(text)
  if (places === undefined || match === null) {
    return text
  }
  const [, sign = '', whole = '', fraction = ''] = match
  const kept = fraction.slice(0, places).padEnd(places, '0')
  let units = BigInt(whole + kept)
  if ((fraction[places] ?? '0') >= '5') {
    units += 1n
  }
  const digits = units.toString().padStart(places + 1, '0')
  let left = digits.slice(0, digits.length - places)
  let right = digits.slice(digits.length - places)
  if (options.decimals === undefined) {
    right = right.replace(/0+$/, '')
  }
  left = left === '' ? '0' : left
  const negative = sign === '-' && /[1-9]/.test(left + right)
  return `${negative ? '-' : ''}${left}${right === '' ? '' : `.${right}`}`
}

/** A fraction the API sent (0.125) as its percentage ("12.5%"); null when there is none. */
export function percentFromFraction(fraction: number | null | undefined, options: PercentOptions = {}): string | null {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) {
    return null
  }
  const text = timesHundred(decimalText(fraction))
  return text === null ? null : `${rounded(text, options)}%`
}

/** A percentage the API sent as a percentage (12.5, or its text) as "12.5%"; null when there is none. */
export function percentFromValue(value: number | string | null | undefined, options: PercentOptions = {}): string | null {
  if (value === null || value === undefined || value === '') {
    return null
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return null
  }
  const text = typeof value === 'number' ? decimalText(value) : value.trim()
  return `${rounded(text, options)}%`
}

/** A ratio from 0 to 1 as a CSS percentage, for a width or a position (never shown as text). */
export function cssPercent(ratio: number): string {
  return `${String(Math.round(ratio * 100))}%`
}

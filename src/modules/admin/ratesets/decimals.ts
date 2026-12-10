/**
 * Decimal text handling for rates and amounts. The browser checks them as text, with whole-number arithmetic on the digits,
 * and never as floating point: what is shown is what the API returned, and what is sent is what the user typed.
 */

interface Parts {
  whole: string
  fraction: string
}

function partsOf(text: string): Parts | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim())
  if (match === null) {
    return null
  }
  return { whole: match[1] ?? '', fraction: (match[2] ?? '').replace(/0+$/, '') }
}

function unitsOf(parts: Parts, scale: number): bigint {
  return BigInt(parts.whole + parts.fraction.padEnd(scale, '0'))
}

/** Whether the text is a number from 0 to `maximum` with at most `scale` decimal places (the API's rule, E16 section 5). */
export function isDecimalWithin(text: string, maximum: string, scale: number): boolean {
  const parts = partsOf(text)
  const limit = partsOf(maximum)
  if (parts === null || limit === null || parts.fraction.length > scale) {
    return false
  }
  return unitsOf(parts, scale) <= unitsOf(limit, scale)
}

/** A number the API returned, as text exactly as it is (no rounding, no exponent), or a dash when there is none. */
export function plain(value: unknown): string {
  if (typeof value !== 'number') {
    return '–'
  }
  const text = String(value)
  if (!/e/i.test(text)) {
    return text
  }
  return value.toFixed(6).replace(/\.?0+$/, '')
}

/** An amount of rand with its cents, padded by text so that R12.5 reads R12.50. */
export function rand(value: unknown): string {
  const text = plain(value)
  if (text === '–') {
    return text
  }
  const [whole = '', fraction = ''] = text.split('.')
  return `R ${whole}.${fraction.padEnd(2, '0')}`
}

/** `yyyy-MM-dd` and a real calendar date. */
export function isIsoDate(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (match === null) {
    return false
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function shifted(text: string, places: number): string | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text.trim())
  if (match === null) {
    return null
  }
  const whole = match[1] ?? ''
  const fraction = match[2] ?? ''
  const digits = places > 0 ? whole + fraction.padEnd(places, '0') : whole.padStart(1 - places, '0') + fraction
  const point = places > 0 ? whole.length + places : digits.length - fraction.length + places
  const left = digits.slice(0, point).replace(/^0+(?=\d)/, '')
  const right = digits.slice(point).replace(/0+$/, '')
  return right === '' ? left : `${left}.${right}`
}

/** A fraction as a percentage, moved by text: `0.0325` reads `3.25`. Null when the text is not a number from 0. */
export function percentOf(fraction: string): string | null {
  return shifted(fraction, 2)
}

/** A percentage as a fraction, moved by text: `3.25` is sent as `0.0325`. Null when the text is not a number from 0. */
export function fractionOf(percent: string): string | null {
  return shifted(percent, -2)
}

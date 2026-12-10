import type { ScreenValidationRule } from './screenRules'

/** What a rule found wrong with a field, for the browser to show beside it. */
export interface RuleFinding {
  ruleId: string
  fieldCode: string
  ruleType: string
  severity: 'Blocking' | 'Warning'
  message: string
  requiresConfirmation: boolean
}

export type RuleMode = 'Draft' | 'Submission'

const TEXT_MAX_LENGTH = 4000
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)$/
const WHOLE = /^[+-]?\d+$/
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** A draft save checks the rules the API marks `appliesOnDraft` (data type, format and range, OI-36); a submission checks every rule. */
export function appliesIn(rule: Pick<ScreenValidationRule, 'appliesOnDraft'>, mode: RuleMode): boolean {
  return mode === 'Submission' || rule.appliesOnDraft
}

/** The captured text of a field when it is filled in (not blank), trimmed; otherwise null. */
function filled(values: Readonly<Record<string, string | undefined>>, fieldCode: string): string | null {
  const raw = values[fieldCode]
  return raw === undefined || raw.trim() === '' ? null : raw.trim()
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function parseDecimal(value: string): number | null {
  return DECIMAL.test(value) ? Number(value) : null
}

/** A date as days since the epoch, or null when it is not a real `yyyy-MM-dd` date. */
function parseDate(value: string): number | null {
  const match = DATE.exec(value)
  if (match === null) {
    return null
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const time = Date.UTC(year, month - 1, day)
  const check = new Date(time)
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day ? time : null
}

function isMoney(value: string): boolean {
  if (!DECIMAL.test(value)) {
    return false
  }
  const fraction = value.split('.')[1] ?? ''
  return fraction.replace(/0+$/, '').length <= 2
}

function isDataType(value: string, dataType: string, maxLength: number | null): boolean {
  switch (dataType) {
    case 'Text':
      return maxLength === null || value.length <= maxLength
    case 'WholeNumber':
      return WHOLE.test(value)
    case 'Number':
      return parseDecimal(value) !== null
    case 'Money':
      return isMoney(value)
    case 'Date':
      return parseDate(value) !== null
    case 'Boolean':
      return value.toLowerCase() === 'true' || value.toLowerCase() === 'false'
    default:
      return false
  }
}

/** 13 digits; YYMMDD a real date in either century; the last digit the check digit of the first twelve. */
function isSaIdNumber(value: string): boolean {
  if (!/^\d{13}$/.test(value)) {
    return false
  }
  const birth = value.slice(0, 6)
  if (parseDate(`19${birth.slice(0, 2)}-${birth.slice(2, 4)}-${birth.slice(4, 6)}`) === null && parseDate(`20${birth.slice(0, 2)}-${birth.slice(2, 4)}-${birth.slice(4, 6)}`) === null) {
    return false
  }
  let sum = 0
  for (let index = 0; index < 13; index += 1) {
    let digit = Number(value[12 - index])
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

function matchesNamedFormat(value: string, format: string): boolean {
  switch (format) {
    case 'Email':
      return value.length <= 254 && EMAIL.test(value)
    case 'SaIdNumber':
      return isSaIdNumber(value)
    case 'PhoneNumber': {
      const digits = value.replaceAll(' ', '').replaceAll('-', '')
      const national = digits.startsWith('+27') ? digits.slice(3) : digits.startsWith('0') ? digits.slice(1) : null
      return national !== null && national.length === 9 && national[0] !== '0' && /^\d+$/.test(national)
    }
    case 'PostalCode':
      return /^\d{4}$/.test(value)
    default:
      return false
  }
}

/**
 * Whether a value matches a rule's format. Only the named formats are checked here. A rule with a configured pattern is
 * never run in the browser: an administrator's pattern could hang the tab, so the API alone evaluates it (with a match
 * timeout) and its field error is shown on save. The browser counts such a rule as met.
 */
function matchesFormat(value: string, parameters: Record<string, unknown>): boolean {
  if (value.length > TEXT_MAX_LENGTH) {
    return false
  }
  return typeof parameters['namedFormat'] === 'string' ? matchesNamedFormat(value, parameters['namedFormat']) : true
}

function within(value: number, min: number | null, minInclusive: boolean, max: number | null, maxInclusive: boolean): boolean {
  if (min !== null && (minInclusive ? value < min : value <= min)) {
    return false
  }
  return max === null || (maxInclusive ? value <= max : value < max)
}

function bound(raw: unknown, valueType: string, today: number): number | null {
  if (raw === undefined || raw === null) {
    return null
  }
  if (valueType === 'Date') {
    return raw === 'today' ? today : typeof raw === 'string' ? parseDate(raw) : null
  }
  return typeof raw === 'number' ? raw : typeof raw === 'string' ? parseDecimal(raw) : null
}

function inRange(value: string, parameters: Record<string, unknown>, today: number): boolean {
  const valueType = typeof parameters['valueType'] === 'string' ? parameters['valueType'] : ''
  const minInclusive = parameters['minInclusive'] !== false
  const maxInclusive = parameters['maxInclusive'] !== false
  if (valueType === 'Number') {
    const number = parseDecimal(value)
    return number !== null && within(number, bound(parameters['min'], valueType, today), minInclusive, bound(parameters['max'], valueType, today), maxInclusive)
  }
  if (valueType === 'Date') {
    const date = parseDate(value)
    return date !== null && within(date, bound(parameters['min'], valueType, today), minInclusive, bound(parameters['max'], valueType, today), maxInclusive)
  }
  return false
}

function crossFieldHolds(value: string | null, other: string | null, parameters: Record<string, unknown>): boolean {
  if (parameters['operator'] === 'RequiredIf') {
    const equals = typeof parameters['equals'] === 'string' ? parameters['equals'].trim() : null
    const triggered = other !== null && (equals === null || other.toLowerCase() === equals.toLowerCase())
    return !triggered || value !== null
  }
  if (value === null || other === null) {
    return true
  }
  let comparison: number | null = null
  switch (parameters['valueType']) {
    case 'Number': {
      const left = parseDecimal(value)
      const right = parseDecimal(other)
      comparison = left === null || right === null ? null : Math.sign(left - right)
      break
    }
    case 'Date': {
      const from = parseDate(value)
      const to = parseDate(other)
      comparison = from === null || to === null ? null : Math.sign(from - to)
      break
    }
    case 'Text':
      comparison = value < other ? -1 : value > other ? 1 : 0
      break
    default:
      break
  }
  if (comparison === null) {
    return false
  }
  switch (parameters['operator']) {
    case 'LessThan':
      return comparison < 0
    case 'LessThanOrEqual':
      return comparison <= 0
    case 'GreaterThan':
      return comparison > 0
    case 'GreaterThanOrEqual':
      return comparison >= 0
    case 'Equal':
      return comparison === 0
    case 'NotEqual':
      return comparison !== 0
    default:
      return false
  }
}

/** Whether one rule is satisfied by the values; the same checks as the API's evaluator, so that the two agree. */
export function ruleSatisfied(rule: ScreenValidationRule, values: Readonly<Record<string, string | undefined>>, today: string): boolean {
  const value = filled(values, rule.fieldCode)
  const parameters = rule.parameters
  switch (rule.ruleType) {
    case 'Mandatory':
      return value !== null
    case 'DataType':
      return value === null || isDataType(value, textOf(parameters['dataType']), typeof parameters['maxLength'] === 'number' ? parameters['maxLength'] : null)
    case 'Format':
      return value === null || matchesFormat(value, parameters)
    case 'Range':
      return value === null || inRange(value, parameters, parseDate(today) ?? 0)
    case 'CrossField':
      return crossFieldHolds(value, filled(values, textOf(parameters['otherField'])), parameters)
    default:
      return true
  }
}

/**
 * The findings of the rules that apply in the mode, in the order the rules came. `today` is the tenant's date as
 * `yyyy-MM-dd`, for range bounds of "today". An unknown rule type is never reported: the API decides.
 */
export function evaluateRules(rules: readonly ScreenValidationRule[], values: Readonly<Record<string, string | undefined>>, mode: RuleMode, today: string): RuleFinding[] {
  return rules
    .filter((rule) => appliesIn(rule, mode))
    .filter((rule) => !ruleSatisfied(rule, values, today))
    .map((rule) => ({
      ruleId: rule.id,
      fieldCode: rule.fieldCode,
      ruleType: rule.ruleType,
      severity: rule.severity === 'Warning' ? 'Warning' : 'Blocking',
      message: rule.message,
      requiresConfirmation: rule.requiresConfirmation,
    }))
}

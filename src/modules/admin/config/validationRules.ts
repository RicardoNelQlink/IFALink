import { inlineRefusal, useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'
import type { SelectOption } from '../../../components/SelectInput.vue'
import { humanise } from './common'

export const RULE_TYPES = ['Mandatory', 'DataType', 'Format', 'Range', 'CrossField'] as const
export const SEVERITIES = ['Blocking', 'Warning'] as const
export const DATA_TYPES = ['Text', 'WholeNumber', 'Number', 'Money', 'Date', 'Boolean'] as const
export const NAMED_FORMATS = ['Email', 'SaIdNumber', 'PhoneNumber', 'PostalCode'] as const
export const RANGE_VALUE_TYPES = ['Number', 'Date'] as const
export const CROSS_VALUE_TYPES = ['Number', 'Date', 'Text'] as const
export const OPERATORS = ['LessThan', 'LessThanOrEqual', 'GreaterThan', 'GreaterThanOrEqual', 'Equal', 'NotEqual', 'RequiredIf'] as const

export function optionsOf(values: readonly string[]): SelectOption[] {
  return values.map((value) => ({ value, label: humanise(value) }))
}

/** A validation rule as `GET /api/admin/validation-rules` serves it (E04-R13). */
export interface ValidationRule {
  id: string
  screenCode: string
  fieldCode: string
  ruleType: string
  severity: string
  message: string
  requiresConfirmation: boolean
  /** The parameters object of the rule type (see the API's rule parameter shapes). */
  parameters: Record<string, unknown>
  isActive: boolean
  version: number
}

const BASE = '/api/admin/validation-rules'

/** `inline` leaves a refusal to the caller: a screen without the validation rules permission reads them as an optional choice. */
export function loadRules(screen: string, signal?: AbortSignal, refusal?: 'inline'): Promise<{ items: ValidationRule[] }> {
  const query = screen.trim() === '' ? '' : `?${new URLSearchParams({ screen: screen.trim() }).toString()}`
  return useApi().get(`${BASE}${query}`, refusal === 'inline' ? inlineRefusal(signal) : signal === undefined ? undefined : { signal })
}

export function loadRule(id: string, signal?: AbortSignal): Promise<ValidationRule> {
  return useApi().get(apiPath(BASE, id), signal === undefined ? undefined : { signal })
}

/** The editable parameters of every rule type, as the text the user types; only the fields of the rule type are used. */
export interface ParametersDraft {
  dataType: string
  maxLength: string
  formatMode: 'pattern' | 'named'
  pattern: string
  namedFormat: string
  valueType: string
  min: string
  max: string
  minInclusive: boolean
  maxInclusive: boolean
  operator: string
  otherField: string
  equals: string
}

export interface RuleDraft {
  screenCode: string
  fieldCode: string
  ruleType: string
  severity: string
  message: string
  requiresConfirmation: boolean
  parameters: ParametersDraft
}

export function emptyParameters(): ParametersDraft {
  return {
    dataType: 'Text',
    maxLength: '',
    formatMode: 'named',
    pattern: '',
    namedFormat: 'Email',
    valueType: 'Number',
    min: '',
    max: '',
    minInclusive: true,
    maxInclusive: true,
    operator: 'LessThanOrEqual',
    otherField: '',
    equals: '',
  }
}

function text(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

export function parametersDraftOf(ruleType: string, parameters: Record<string, unknown>): ParametersDraft {
  const draft = emptyParameters()
  if (ruleType === 'DataType') {
    draft.dataType = text(parameters['dataType']) || 'Text'
    draft.maxLength = text(parameters['maxLength'])
  } else if (ruleType === 'Format') {
    draft.formatMode = typeof parameters['pattern'] === 'string' ? 'pattern' : 'named'
    draft.pattern = text(parameters['pattern'])
    draft.namedFormat = text(parameters['namedFormat']) || 'Email'
  } else if (ruleType === 'Range') {
    draft.valueType = text(parameters['valueType']) || 'Number'
    draft.min = text(parameters['min'])
    draft.max = text(parameters['max'])
    draft.minInclusive = parameters['minInclusive'] !== false
    draft.maxInclusive = parameters['maxInclusive'] !== false
  } else if (ruleType === 'CrossField') {
    draft.operator = text(parameters['operator']) || 'LessThanOrEqual'
    draft.otherField = text(parameters['otherField'])
    draft.valueType = text(parameters['valueType']) || 'Number'
    draft.equals = text(parameters['equals'])
  }
  return draft
}

export function ruleDraftOf(rule: ValidationRule | null): RuleDraft {
  return {
    screenCode: rule?.screenCode ?? '',
    fieldCode: rule?.fieldCode ?? '',
    ruleType: rule?.ruleType ?? 'Mandatory',
    severity: rule?.severity ?? 'Blocking',
    message: rule?.message ?? '',
    requiresConfirmation: rule?.requiresConfirmation ?? false,
    parameters: rule === null ? emptyParameters() : parametersDraftOf(rule.ruleType, rule.parameters),
  }
}

/** A whole number as a number, or the text itself so that the API names the member it cannot read. */
function whole(value: string): number | string {
  return /^\d+$/.test(value.trim()) ? Number(value.trim()) : value.trim()
}

/** A bound: a decimal as a number for Number ranges; a date or `today` stays text. */
function bound(value: string, valueType: string): number | string {
  const trimmed = value.trim()
  return valueType === 'Number' && /^-?\d+(\.\d+)?$/.test(trimmed) ? Number(trimmed) : trimmed
}

/** The parameters object of the rule type from the typed fields: members that are empty are left out. */
export function parametersOf(ruleType: string, draft: ParametersDraft): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  if (ruleType === 'DataType') {
    body['dataType'] = draft.dataType
    if (draft.dataType === 'Text' && draft.maxLength.trim() !== '') {
      body['maxLength'] = whole(draft.maxLength)
    }
  } else if (ruleType === 'Format') {
    if (draft.formatMode === 'pattern') {
      body['pattern'] = draft.pattern
    } else {
      body['namedFormat'] = draft.namedFormat
    }
  } else if (ruleType === 'Range') {
    body['valueType'] = draft.valueType
    if (draft.min.trim() !== '') {
      body['min'] = bound(draft.min, draft.valueType)
    }
    if (draft.max.trim() !== '') {
      body['max'] = bound(draft.max, draft.valueType)
    }
    if (!draft.minInclusive) {
      body['minInclusive'] = false
    }
    if (!draft.maxInclusive) {
      body['maxInclusive'] = false
    }
  } else if (ruleType === 'CrossField') {
    body['operator'] = draft.operator
    body['otherField'] = draft.otherField.trim()
    if (draft.operator === 'RequiredIf') {
      if (draft.equals !== '') {
        body['equals'] = draft.equals
      }
    } else {
      body['valueType'] = draft.valueType
    }
  }
  return body
}

/** Every change carries the reason for it (BA ruling 2 November 2026, IFALink-k7b); the API refuses one without. */
export function createRule(draft: RuleDraft, reason: string): Promise<ValidationRule> {
  return useApi().post(BASE, {
    screenCode: draft.screenCode.trim(),
    fieldCode: draft.fieldCode.trim(),
    ruleType: draft.ruleType,
    severity: draft.severity,
    message: draft.message.trim(),
    requiresConfirmation: draft.severity === 'Warning' && draft.requiresConfirmation,
    parameters: parametersOf(draft.ruleType, draft.parameters),
    reason: reason.trim(),
  })
}

/** The screen, field and rule type are fixed at creation; an update sends the rest, and the status. */
export function updateRule(rule: ValidationRule, draft: RuleDraft, isActive: boolean, reason: string): Promise<ValidationRule> {
  return useApi().put(apiPath(BASE, rule.id), {
    version: rule.version,
    severity: draft.severity,
    message: draft.message.trim(),
    requiresConfirmation: draft.severity === 'Warning' && draft.requiresConfirmation,
    parameters: parametersOf(rule.ruleType, draft.parameters),
    isActive,
    reason: reason.trim(),
  })
}

/** The screens validation rules are kept for, by the code the API uses (Figma frame 56 names them). */
const SCREEN_LABELS: Readonly<Record<string, string>> = {
  'NB-STD': 'New Business',
  MEMBERSHIP: 'Membership',
}

/** The name of a screen code; the code itself for one this screen does not know. */
export function screenLabel(code: string): string {
  return SCREEN_LABELS[code] ?? code
}

/** Field codes whose name is not their code spelt out. */
const FIELD_LABELS: Readonly<Record<string, string>> = {
  policyTermYears: 'Policy term (years)',
  singleInvestmentAmount: 'Single investment amount',
  idNumber: 'ID number',
  fspNumber: 'FSP number',
}

/** The name of a field code: "monthlyPremium" is "Monthly premium". */
export function fieldLabel(code: string): string {
  const known = FIELD_LABELS[code]
  if (known !== undefined) {
    return known
  }
  const words = humanise(code).replace(/_/g, ' ').trim()
  return words === '' ? code : words.charAt(0).toUpperCase() + words.slice(1).toLowerCase()
}

/** Patterns that have a plain description (Figma frame 56: "Letters and digits only"). */
const PATTERN_DESCRIPTIONS: Readonly<Record<string, string>> = {
  '^[A-Za-z0-9]+$': 'Letters and digits only',
  '^[A-Za-z0-9]*$': 'Letters and digits only',
  '^[0-9]+$': 'Digits only',
  '^\\d+$': 'Digits only',
  '^[A-Za-z]+$': 'Letters only',
}

/** What a rule requires, in a few words, for the list. */
export function describeParameters(rule: ValidationRule): string {
  const p = rule.parameters
  switch (rule.ruleType) {
    case 'DataType':
      return humanise(text(p['dataType'])) + (p['maxLength'] === undefined ? '' : `, up to ${text(p['maxLength'])} characters`)
    case 'Format':
      return typeof p['pattern'] === 'string' ? (PATTERN_DESCRIPTIONS[p['pattern']] ?? `Pattern ${p['pattern']}`) : humanise(text(p['namedFormat']))
    case 'Range': {
      const low = p['min'] === undefined ? '' : `${p['minInclusive'] === false ? 'above' : 'from'} ${text(p['min'])}`
      const high = p['max'] === undefined ? '' : `${p['maxInclusive'] === false ? 'below' : 'up to'} ${text(p['max'])}`
      return [low, high].filter((part) => part !== '').join(' ')
    }
    case 'CrossField':
      return `${humanise(text(p['operator']))} ${text(p['otherField'])}${p['equals'] === undefined ? '' : ` = ${text(p['equals'])}`}`
    default:
      return 'A value is required'
  }
}

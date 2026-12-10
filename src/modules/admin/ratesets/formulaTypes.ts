import { fractionOf, isDecimalWithin, percentOf, plain } from './decimals'

/**
 * The fixed library of commission formula types (ADR-0055 decision 1) as the rate set screens show it: which formula type may
 * calculate which output, the parameters each reads, and the completeness check an assignment must pass before it is saved
 * (decision 5). It mirrors the API's own library (IFALink-Api `FormulaLibrary`), which re-evaluates everything; a refusal of
 * the API is shown as it is returned. Parameter names and choice values are the API's.
 */
export type OutputCode = 'Z' | 'AC' | 'AA' | 'AD' | 'AH'

export type FormulaType = 'PercentageOfPremium' | 'PremiumFactorRate' | 'TermThreshold' | 'Banded' | 'PassThrough' | 'ManualValue'

export interface Choice {
  value: string
  label: string
}

/** The outputs an assignment is held for, in the order the calculator works them out. */
export const OUTPUTS: readonly { code: OutputCode; label: string }[] = [
  { code: 'Z', label: 'Z (effective policy term)' },
  { code: 'AC', label: 'AC (Ovation initial fee)' },
  { code: 'AA', label: 'AA (internal term and other calc)' },
  { code: 'AD', label: 'AD (estimated broker commission)' },
  { code: 'AH', label: 'AH (estimated IFAnet revenue)' },
]

export const FORMULA_TYPES: readonly { type: FormulaType; label: string; description: string }[] = [
  { type: 'PercentageOfPremium', label: 'Percentage of premium', description: 'Premium × rate.' },
  { type: 'PremiumFactorRate', label: 'Premium × factor × rate', description: 'With an optional cap and an optional multiplier (for example the 50 per cent variants).' },
  { type: 'TermThreshold', label: 'Term-based with threshold', description: 'One rate below a term threshold and another from it (Masterplan, Dreamweaver).' },
  { type: 'Banded', label: 'Banded or tiered', description: 'Bands from the rate lookup (Ovation; the sliding scales once their bands are supplied).' },
  { type: 'PassThrough', label: 'Pass-through', description: 'One output equals another (for example AD from AA).' },
  { type: 'ManualValue', label: 'Manual value', description: 'Entered on the calculator, or an override.' },
]

const ALL: readonly FormulaType[] = ['PercentageOfPremium', 'PremiumFactorRate', 'TermThreshold', 'Banded', 'PassThrough', 'ManualValue']

/** The formula types that may calculate an output. */
export function typesFor(output: OutputCode): readonly FormulaType[] {
  switch (output) {
    case 'Z':
      return ['PassThrough']
    case 'AA':
      return ['PercentageOfPremium', 'PremiumFactorRate', 'PassThrough']
    case 'AC':
      return ['Banded', 'ManualValue']
    default:
      return ALL
  }
}

export function formulaTypeLabel(type: string): string {
  return FORMULA_TYPES.find((item) => item.type === type)?.label ?? type
}

export function outputLabel(code: string): string {
  return OUTPUTS.find((item) => item.code === code)?.label ?? code
}

/**
 * How a parameter is entered: a plain number (a factor, a term), a rate entered as a percentage and sent as a fraction, one of
 * a few choices, or free text (a provider abbreviation, a subtype label).
 */
export type ParameterKind = 'number' | 'rate' | 'choice' | 'text'

export interface ParameterField {
  /** The API's parameter name. */
  name: string
  label: string
  kind: ParameterKind
  required: boolean
  hint?: string
  /** For a choice: the values it takes; an optional choice also offers "none" as the empty value. */
  options?: readonly Choice[]
}

/** What the form holds for an assignment's parameters: one text per parameter name; a rate as the percentage typed. */
export type ParameterValues = Record<string, string>

const TEXT_MAX = 40
const PARAMETER_MAX = '999.999999'
const SCALE = 6

const NONE: Choice = { value: '', label: 'None' }
const SUBTYPES: readonly Choice[] = [
  { value: 'sanlamAdSubtype', label: 'Sanlam subtype (AD rate)' },
  { value: 'sanlamAhSubtype', label: 'Sanlam subtype (AH rate)' },
  { value: 'cadizAhSubtype', label: 'Cadiz subtype (AH rate)' },
  { value: 'entryType', label: 'Entry type' },
]
const BASES: readonly Choice[] = [
  { value: '', label: 'The premium' },
  { value: 'AD', label: 'AD (estimated broker commission)' },
]

function number(name: string, label: string, required: boolean, hint?: string): ParameterField {
  return hint === undefined ? { name, label, kind: 'number', required } : { name, label, kind: 'number', required, hint }
}

function rate(name: string, label: string, required: boolean, hint?: string): ParameterField {
  return hint === undefined ? { name, label, kind: 'rate', required } : { name, label, kind: 'rate', required, hint }
}

function choice(name: string, label: string, required: boolean, options: readonly Choice[], hint?: string): ParameterField {
  return hint === undefined ? { name, label, kind: 'choice', required, options } : { name, label, kind: 'choice', required, options, hint }
}

function text(name: string, label: string, hint: string): ParameterField {
  return { name, label, kind: 'text', required: false, hint }
}

function baseField(output: OutputCode): ParameterField[] {
  // AD is calculated before AH, so only AH can take it as its base.
  return output === 'AH' ? [choice('base', 'Rate applies to', false, BASES)] : []
}

function lookupSubtype(): ParameterField {
  return choice('lookupSubtype', 'Lookup row chosen by', false, [NONE, ...SUBTYPES], 'The calculator input whose value is the subtype of the rate lookup row.')
}

function percentageFields(output: OutputCode, values: ParameterValues): ParameterField[] {
  const source = values['rateSource'] ?? ''
  const fields: ParameterField[] = [
    ...baseField(output),
    choice('rateSource', 'Rate from', false, [
      { value: '', label: 'The rate entered here' },
      { value: 'providerRate', label: "The provider's PP rate (AG)" },
      { value: 'lookup', label: 'The rate lookup' },
    ]),
  ]
  if (source === '') {
    fields.push(rate('rate', 'Rate (%)', true))
  } else if (source === 'lookup') {
    fields.push(lookupSubtype(), text('manualSubtype', 'Subtype that needs a manual value (optional)', 'The subtype label with no rate, for example "Other / manual AD override".'))
  }
  fields.push(rate('singleInvestmentRate', 'Rate on the single investment (%) (optional)', false, 'Added to the result: single investment × this rate.'))
  if (output === 'AH') {
    fields.push(text('shareProvider', 'Provider that takes a share of AD instead (optional)', 'A provider abbreviation, for example ODY.'))
    if ((values['shareProvider'] ?? '').trim() !== '') {
      const shareSource = values['providerShareSource'] ?? ''
      fields.push(
        choice('providerShareSource', 'Share of AD from', false, [
          { value: '', label: 'The share entered here' },
          { value: 'providerRate', label: "The provider's PP rate (AG)" },
        ]),
      )
      if (shareSource === '') {
        fields.push(rate('providerShare', 'Share of AD (%)', true))
      }
    }
  }
  return fields
}

function factorFields(output: OutputCode): ParameterField[] {
  return [
    ...baseField(output),
    number('factor', 'Factor', true),
    rate('rate', 'Rate (%)', true),
    choice('term', 'Term', false, [
      { value: '', label: 'Not multiplied by the term' },
      { value: 'Z', label: 'Z, effective policy term' },
    ]),
    ...(output === 'AD' ? [choice('capOutput', 'Cap (optional)', false, [NONE, { value: 'AA', label: 'The lower of the result and AA' }])] : []),
    rate('annualCap', 'Cap at a share of the annual premium (%) (optional)', false),
    rate('multiplier', 'Multiplier (%) (optional)', false, 'Applied after the cap: 50 halves the result.'),
  ]
}

function passThroughFields(output: OutputCode): ParameterField[] {
  if (output === 'AH') {
    return [
      choice('source', 'Equals', true, [
        { value: 'AA', label: 'AA' },
        { value: 'AD', label: 'AD' },
      ]),
    ]
  }
  if (output !== 'Z') {
    return []
  }
  return [
    number('termMultiplier', 'Term multiplied by (optional)', false, 'For a term counted in months: 12.'),
    number('termCap', 'Term capped at (optional)', false),
    choice('capSource', 'Also capped at (optional)', false, [NONE, { value: 'BF', label: 'BF, years to the retirement age' }]),
    number('defaultTerm', 'Term when none is stated (optional)', false),
    number('retirementAge', 'BF: retirement age (optional)', false, 'BF is calculated only when the age and its floor are both given.'),
    number('yearsToAgeFloor', 'BF: lowest years to age (optional)', false),
  ]
}

/** The parameters a formula type reads for an output, given the choices made so far; a choice can add or remove fields. */
export function parameterFields(output: OutputCode, type: FormulaType, values: ParameterValues): ParameterField[] {
  switch (type) {
    case 'PercentageOfPremium':
      return percentageFields(output, values)
    case 'PremiumFactorRate':
      return factorFields(output)
    case 'TermThreshold':
      return [rate('rate', 'Rate (%)', true), number('termThreshold', 'Term threshold (years)', true), rate('termFactor', 'Share from the threshold (%)', true, 'From the threshold the term is replaced by this share.')]
    case 'Banded':
      return [
        choice('bandBase', 'Band found by', true, [
          { value: 'premium', label: 'The premium' },
          { value: 'singleInvestment', label: 'The single investment' },
          { value: 'premiumPlusSingleInvestment', label: 'Premium plus single investment' },
          { value: 'annualPremium', label: 'The annual premium' },
        ]),
        choice('rateOn', "The band's rate applies to", true, [
          { value: 'excess', label: "The excess over the band's start" },
          { value: 'whole', label: 'The whole amount' },
        ]),
        lookupSubtype(),
      ]
    case 'PassThrough':
      return passThroughFields(output)
    default:
      // The fee alone is entered by hand for one provider's business; AD and AH are entered for every provider.
      return output === 'AC' ? [text('provider', 'Required for this provider only (optional)', 'A provider abbreviation; empty means every provider.')] : []
  }
}

/** The value a pass-through takes where the output leaves no choice. */
function fixedSource(output: OutputCode, type: FormulaType): string | null {
  if (type !== 'PassThrough') {
    return null
  }
  return output === 'Z' ? 'term' : output === 'AA' ? 'AC' : output === 'AD' ? 'AA' : null
}

/** The field errors of an assignment's parameters by parameter name; empty when it is complete for its formula type. */
export function checkParameters(output: OutputCode, type: FormulaType, values: ParameterValues): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const field of parameterFields(output, type, values)) {
    const value = (values[field.name] ?? '').trim()
    if (value === '') {
      if (field.required) {
        errors[field.name] = `${field.label} is required.`
      }
      continue
    }
    if (field.kind === 'number' && !isDecimalWithin(value, PARAMETER_MAX, SCALE)) {
      errors[field.name] = `${field.label} must be a number from 0 with at most ${String(SCALE)} decimal places.`
    } else if (field.kind === 'rate') {
      const fraction = fractionOf(value)
      if (fraction === null || !isDecimalWithin(fraction, PARAMETER_MAX, SCALE)) {
        errors[field.name] = `${field.label} must be a percentage from 0 with at most ${String(SCALE - 2)} decimal places.`
      }
    } else if (field.kind === 'text' && value.length > TEXT_MAX) {
      errors[field.name] = `${field.label} must be at most ${String(TEXT_MAX)} characters.`
    }
  }
  return errors
}

/** The request's `parameters` (numbers) and `textParameters` of an assignment: only what its formula type reads. */
export function toParameters(output: OutputCode, type: FormulaType, values: ParameterValues): { parameters: Record<string, number>; textParameters: Record<string, string> } {
  const parameters: Record<string, number> = {}
  const textParameters: Record<string, string> = {}
  const source = fixedSource(output, type)
  if (source !== null) {
    textParameters['source'] = source
  }
  for (const field of parameterFields(output, type, values)) {
    const value = (values[field.name] ?? '').trim()
    if (value === '') {
      continue
    }
    if (field.kind === 'number') {
      parameters[field.name] = Number(value)
    } else if (field.kind === 'rate') {
      parameters[field.name] = Number(fractionOf(value) ?? value)
    } else {
      textParameters[field.name] = value
    }
  }
  return { parameters, textParameters }
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}

/** The form's values for an assignment as the API returned it: a rate as a percentage, everything else as it is. */
export function valuesOf(output: OutputCode, type: FormulaType, parameters: unknown, textParameters: unknown): ParameterValues {
  const numbers = record(parameters)
  const texts = record(textParameters)
  const values: ParameterValues = {}
  for (const [name, value] of Object.entries(texts)) {
    if (typeof value === 'string') {
      values[name] = value
    }
  }
  // The fields depend on the choices, which are text parameters: read them first, then the numbers the fields name.
  for (const field of parameterFields(output, type, values)) {
    const value = numbers[field.name]
    if (typeof value === 'number') {
      values[field.name] = field.kind === 'rate' ? (percentOf(plain(value)) ?? plain(value)) : plain(value)
    }
  }
  return values
}

/** The parameters an assignment holds that its formula type does not read: it is incomplete until they are removed. */
export function unreadParameters(output: OutputCode, type: FormulaType, parameters: unknown, textParameters: unknown): string[] {
  const values = valuesOf(output, type, parameters, textParameters)
  const read = new Set(parameterFields(output, type, values).map((field) => field.name))
  if (fixedSource(output, type) !== null) {
    read.add('source')
  }
  return [...Object.keys(record(parameters)), ...Object.keys(record(textParameters))].filter((name) => !read.has(name)).sort()
}

/**
 * The parameters an assignment holds with no value (`unsetParameters`): the move from the earlier product type rules leaves one for
 * each parameter the rule read and the product type lacked. The assignment is incomplete, and is not calculated, until it is saved
 * with a value for each or without it.
 */
export function unsetParameters(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((name): name is string => typeof name === 'string').sort() : []
}

function isOutput(value: unknown): value is OutputCode {
  return OUTPUTS.some((item) => item.code === value)
}

function isFormulaType(value: unknown): value is FormulaType {
  return ALL.some((item) => item === value)
}

/** Whether an assignment as the API returned it is complete: its formula type may calculate its output and reads exactly its parameters. */
export function isComplete(outputCode: unknown, formulaType: unknown, parameters: unknown, textParameters: unknown, unset?: unknown): boolean {
  if (unsetParameters(unset).length > 0) {
    return false
  }
  if (!isOutput(outputCode) || !isFormulaType(formulaType) || !typesFor(outputCode).includes(formulaType)) {
    return false
  }
  const values = valuesOf(outputCode, formulaType, parameters, textParameters)
  const source = fixedSource(outputCode, formulaType)
  if (source !== null && record(textParameters)['source'] !== source) {
    return false
  }
  return Object.keys(checkParameters(outputCode, formulaType, values)).length === 0 && unreadParameters(outputCode, formulaType, parameters, textParameters).length === 0
}

function optionLabel(field: ParameterField, value: string): string {
  return field.options?.find((option) => option.value === value)?.label ?? value
}

/** An assignment's parameters in words, for the list: "Factor 11.43 · Rate (%) 3.25 · Term: Z, effective policy term". */
export function describeParameters(outputCode: unknown, formulaType: unknown, parameters: unknown, textParameters: unknown, unset?: unknown): string {
  if (!isOutput(outputCode) || !isFormulaType(formulaType)) {
    return '–'
  }
  const withoutValue = unsetParameters(unset)
  const values = valuesOf(outputCode, formulaType, parameters, textParameters)
  const parts: string[] = []
  const source = fixedSource(outputCode, formulaType)
  if (source !== null) {
    parts.push(outputCode === 'Z' ? 'The stated term' : `${outputCode} equals ${source}`)
  }
  for (const field of parameterFields(outputCode, formulaType, values)) {
    const value = (values[field.name] ?? '').trim()
    if (value === '') {
      continue
    }
    const label = field.label.replace(' (optional)', '')
    parts.push(field.kind === 'choice' ? `${label}: ${optionLabel(field, value)}` : `${label} ${value}`)
  }
  if (formulaType === 'ManualValue' && parts.length === 0) {
    parts.push('Entered on the calculator')
  }
  if (withoutValue.length > 0) {
    parts.push(`No value: ${withoutValue.join(', ')}`)
  }
  return parts.length === 0 ? '–' : parts.join(' · ')
}

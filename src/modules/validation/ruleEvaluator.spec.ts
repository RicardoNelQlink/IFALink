import { describe, expect, it } from 'vitest'
import { appliesIn, evaluateRules, ruleSatisfied } from './ruleEvaluator'
import type { ScreenValidationRule } from './screenRules'

const TODAY = '2026-11-12'

function rule(fieldCode: string, ruleType: string, parameters: Record<string, unknown>, severity = 'Blocking'): ScreenValidationRule {
  return { id: `${fieldCode}-${ruleType}`, fieldCode, ruleType, severity, message: `${fieldCode} ${ruleType}`, requiresConfirmation: false, appliesOnDraft: true, parameters }
}

describe('ruleEvaluator', () => {
  it('Mandatory_BlankValue_Fails', () => {
    expect(ruleSatisfied(rule('a', 'Mandatory', {}), { a: '  ' }, TODAY)).toBe(false)
    expect(ruleSatisfied(rule('a', 'Mandatory', {}), { a: 'x' }, TODAY)).toBe(true)
  })

  it('DataType_EachType_ChecksTheValue', () => {
    const check = (dataType: string, value: string, maxLength?: number) => ruleSatisfied(rule('a', 'DataType', { dataType, ...(maxLength === undefined ? {} : { maxLength }) }), { a: value }, TODAY)
    expect(check('WholeNumber', '12')).toBe(true)
    expect(check('WholeNumber', '1.5')).toBe(false)
    expect(check('Number', '-1.5')).toBe(true)
    expect(check('Number', '1,5')).toBe(false)
    expect(check('Money', '10.50')).toBe(true)
    expect(check('Money', '10.505')).toBe(false)
    expect(check('Date', '2026-02-30')).toBe(false)
    expect(check('Date', '2026-02-28')).toBe(true)
    expect(check('Boolean', 'TRUE')).toBe(true)
    expect(check('Text', 'abcd', 3)).toBe(false)
  })

  it('NonMandatoryRules_EmptyField_AreNotApplied', () => {
    expect(ruleSatisfied(rule('a', 'DataType', { dataType: 'WholeNumber' }), {}, TODAY)).toBe(true)
    expect(ruleSatisfied(rule('a', 'Range', { valueType: 'Number', min: 1 }), { a: '' }, TODAY)).toBe(true)
  })

  it('Format_NamedFormatsAndPatterns_AreChecked', () => {
    const named = (namedFormat: string, value: string) => ruleSatisfied(rule('a', 'Format', { namedFormat }), { a: value }, TODAY)
    expect(named('Email', 'ada@example.test')).toBe(true)
    expect(named('Email', 'ada@example')).toBe(false)
    expect(named('PostalCode', '0157')).toBe(true)
    expect(named('PostalCode', '157')).toBe(false)
    expect(named('PhoneNumber', '082 123 4567')).toBe(true)
    expect(named('PhoneNumber', '+27 82 123 4567')).toBe(true)
    expect(named('PhoneNumber', '12345')).toBe(false)
    expect(named('SaIdNumber', '8001015009087')).toBe(true)
    expect(named('SaIdNumber', '8001015009088')).toBe(false)
  })

  it('Format_PatternRule_IsSkippedInTheBrowserAndLeftToTheApi', () => {
    const pattern = rule('a', 'Format', { pattern: '(a+)+$' })

    expect(ruleSatisfied(pattern, { a: `${'a'.repeat(40)}!` }, TODAY)).toBe(true)
    expect(evaluateRules([pattern], { a: 'anything' }, 'Draft', TODAY)).toEqual([])
  })

  it('Range_NumberAndDateBounds_HonourInclusiveAndToday', () => {
    const number = rule('a', 'Range', { valueType: 'Number', min: 0, minInclusive: false, max: 100 })
    expect(ruleSatisfied(number, { a: '0' }, TODAY)).toBe(false)
    expect(ruleSatisfied(number, { a: '100' }, TODAY)).toBe(true)
    expect(ruleSatisfied(number, { a: 'abc' }, TODAY)).toBe(false)
    const date = rule('a', 'Range', { valueType: 'Date', max: 'today' })
    expect(ruleSatisfied(date, { a: '2026-11-12' }, TODAY)).toBe(true)
    expect(ruleSatisfied(date, { a: '2026-11-13' }, TODAY)).toBe(false)
  })

  it('CrossField_ComparisonAndRequiredIf_AreChecked', () => {
    const order = rule('from', 'CrossField', { operator: 'LessThanOrEqual', otherField: 'to', valueType: 'Date' })
    expect(ruleSatisfied(order, { from: '2026-01-02', to: '2026-01-01' }, TODAY)).toBe(false)
    expect(ruleSatisfied(order, { from: '2026-01-01', to: '2026-01-01' }, TODAY)).toBe(true)
    expect(ruleSatisfied(order, { from: '2026-01-01' }, TODAY)).toBe(true)
    const required = rule('reason', 'CrossField', { operator: 'RequiredIf', otherField: 'category', equals: 'Other' })
    expect(ruleSatisfied(required, { category: 'other' }, TODAY)).toBe(false)
    expect(ruleSatisfied(required, { category: 'other', reason: 'x' }, TODAY)).toBe(true)
    expect(ruleSatisfied(required, { category: 'Fee' }, TODAY)).toBe(true)
  })

  it('Evaluate_DraftMode_RunsDataTypeFormatAndRangeOnly', () => {
    const rules = [{ ...rule('a', 'Mandatory', {}), appliesOnDraft: false }, rule('b', 'DataType', { dataType: 'WholeNumber' }, 'Warning')]

    expect(appliesIn(rules[0] ?? rule('a', 'Mandatory', {}), 'Draft')).toBe(false)
    expect(evaluateRules(rules, { b: 'x' }, 'Draft', TODAY)).toEqual([expect.objectContaining({ fieldCode: 'b', severity: 'Warning' })])
    expect(evaluateRules(rules, { b: 'x' }, 'Submission', TODAY)).toHaveLength(2)
  })
})

import { moneyText } from '../../../format/money'
import type { FieldErrors } from '../../../api/client'
import { formatDay } from '../format'
import { fractionOf, isDecimalWithin, isIsoDate, percentOf, plain, rand } from './decimals'
import { describeParameters, formulaTypeLabel, isComplete } from './formulaTypes'

/**
 * The reference tables of a rate set version (E16 section 5; ADR-0055) as the API serves them under
 * `/api/commissions/rate-sets/{id}/tables/{table}`: what each table lists, the fields of its form, and the rules the API
 * applies to them, which the form evaluates for immediate feedback (the API re-evaluates everything and its refusals are
 * shown against the field they name). The values the rules read are the API's own limits (CommissionReferenceValidation).
 * A formula assignment has a form of its own (`FormulaAssignmentForm.vue`): its fields depend on its formula type.
 */
export type FieldKind = 'text' | 'fraction' | 'percent' | 'lookupRate' | 'money' | 'date' | 'boolean' | 'select'

export interface FieldOption {
  value: string
  label: string
}

export interface FieldDef {
  /** The property of the request and response. */
  key: string
  label: string
  kind: FieldKind
  required?: boolean
  maxLength?: number
  hint?: string
  /** Fixed when the entry is created; a change means deactivating the entry and adding another. */
  fixed?: boolean
  options?: readonly FieldOption[]
}

/** What a cell may need besides its own entry: the version's product types, by identifier. */
export interface TableContext {
  productTypes: ReadonlyMap<string, { code: string; name: string | null }>
}

export const NO_CONTEXT: TableContext = { productTypes: new Map() }

export interface ColumnDef {
  key: string
  label: string
  /** The text of the cell; the values are shown as the API returned them. */
  show: (entry: ReferenceEntry, context: TableContext) => string
}

/** A filter above the list: the rows whose property equals the chosen value; the choices are the values the rows hold. */
export interface FilterDef {
  key: string
  label: string
}

/** An entry as the API returns it: its properties by name, with the identifier, active flag and row version every entry has. */
export type ReferenceEntry = { id: string; isActive: boolean; version: number } & Record<string, unknown>

/** What the form holds: one value per field as text (a tick box as a boolean). */
export interface EntryDraft {
  values: Record<string, string | boolean>
}

export interface TableDef {
  /** The API's table segment. */
  key: string
  label: string
  /** For headings and the names of buttons: "product type". */
  singular: string
  fields: readonly FieldDef[]
  columns: readonly ColumnDef[]
  /** The entry's name in a button: "Edit LC". */
  nameOf: (entry: ReferenceEntry, context: TableContext) => string
  /** The table's entries are edited by a form of their own. */
  form?: 'formula-assignment'
  /** The list is read whole and filtered here (the rate lookup, frame 60c). */
  filters?: readonly FilterDef[]
  /** A sentence under the list that says what the table holds. */
  note?: string
}

const FRACTION_MAX = '1'
const PERCENT_MAX = '100'
const MONEY_MAX = '9999999999999999.99'
const RATE_SCALE = 6
const MONEY_SCALE = 2
const NOT_EXPECTED = 'NOT EXPECTED'

export const PRODUCT_TYPE_TABLE = 'product-type'
export const FORMULA_ASSIGNMENT_TABLE = 'formula-assignment'
export const RATE_LOOKUP_TABLE = 'rate-lookup-entry'

/** The output a PP rate is held under: its rate is a percentage as the PP_Rate table holds it; every other rate is a fraction. */
const PROVIDER_RATE_OUTPUT = 'AG'

const LOOKUP_OUTPUTS: readonly FieldOption[] = [
  { value: 'AG', label: 'AG (PP rate)' },
  { value: 'AD', label: 'AD (estimated broker commission)' },
  { value: 'AH', label: 'AH (estimated IFAnet revenue)' },
  { value: 'AA', label: 'AA (internal term and other calc)' },
  { value: 'AC', label: 'AC (Ovation initial fee)' },
  { value: 'AB', label: 'AB (Ovation annual fee, reference only)' },
]

function text(entry: ReferenceEntry, key: string): string {
  const value = entry[key]
  return typeof value === 'string' && value !== '' ? value : '–'
}

function blankable(entry: ReferenceEntry, key: string): string {
  const value = entry[key]
  return typeof value === 'string' ? value : ''
}

function day(entry: ReferenceEntry, key: string): string {
  const value = entry[key]
  return typeof value === 'string' ? formatDay(value) : 'Open'
}

function yesNo(entry: ReferenceEntry, key: string): string {
  return entry[key] === true ? 'Yes' : 'No'
}

/** A lookup rate as a percentage: an AG row holds one; any other row holds a fraction, moved by text. */
export function lookupRatePercent(entry: ReferenceEntry | null): string {
  const value = entry?.['rate']
  if (typeof value !== 'number') {
    return ''
  }
  return entry?.['outputCode'] === PROVIDER_RATE_OUTPUT ? plain(value) : (percentOf(plain(value)) ?? plain(value))
}

function number(entry: ReferenceEntry, key: string): string {
  return typeof entry[key] === 'number' ? plain(entry[key]) : ''
}

function productType(entry: ReferenceEntry, context: TableContext): string {
  const id = entry['productTypeId']
  const type = typeof id === 'string' ? context.productTypes.get(id) : undefined
  if (type === undefined) {
    return '–'
  }
  return type.name === null || type.name === '' ? type.code : `${type.code} (${type.name})`
}

export const TABLES: readonly TableDef[] = [
  {
    key: FORMULA_ASSIGNMENT_TABLE,
    label: 'Formula assignments',
    singular: 'formula assignment',
    form: 'formula-assignment',
    note: 'One assignment per product type and output (Z, AC, AA, AD, AH): a formula type from the fixed library and its parameters. Changing the formula of a product type is data in the draft; a new formula type comes only with a release. Every change records the user, the time and the previous and new values.',
    nameOf: (entry, context) => `${productType(entry, context)}, ${text(entry, 'outputCode')}`,
    fields: [],
    columns: [
      { key: 'productType', label: 'Product type', show: productType },
      { key: 'outputCode', label: 'Output', show: (entry) => text(entry, 'outputCode') },
      { key: 'formulaType', label: 'Formula type', show: (entry) => formulaTypeLabel(text(entry, 'formulaType')) },
      { key: 'parameters', label: 'Parameters', show: (entry) => describeParameters(entry['outputCode'], entry['formulaType'], entry['parameters'], entry['textParameters'], entry['unsetParameters']) },
      { key: 'complete', label: 'Parameters complete', show: (entry) => (isComplete(entry['outputCode'], entry['formulaType'], entry['parameters'], entry['textParameters'], entry['unsetParameters']) ? 'Complete' : 'Incomplete') },
    ],
  },
  {
    key: RATE_LOOKUP_TABLE,
    label: 'Rate lookup',
    singular: 'rate lookup entry',
    filters: [
      { key: 'outputCode', label: 'Output' },
      { key: 'providerAbbreviation', label: 'Provider' },
      { key: 'productTypeCode', label: 'Product type' },
    ],
    note: 'One table for every provider: keyed by output, provider, product type and subtype, with an optional band (amount or term), holding a rate or an amount. A new provider, subtype or band is a row, not a new table. Ranges run from the start date to the day before the end date; on a shared boundary the later row wins, overlapping rows are refused with the rows named, and unmatched history is kept and never matched.',
    nameOf: (entry) => [text(entry, 'outputCode'), blankable(entry, 'providerAbbreviation'), blankable(entry, 'productTypeCode'), blankable(entry, 'subtype'), `from ${day(entry, 'effectiveFrom')}`].filter((part) => part !== '').join(' '),
    fields: [
      { key: 'outputCode', label: 'Output', kind: 'select', required: true, options: [{ value: '', label: 'Choose an output' }, ...LOOKUP_OUTPUTS], hint: 'AG rows are the PP rates; AD and AH rows are the rates a formula looks up.' },
      { key: 'providerAbbreviation', label: 'Provider abbreviation', kind: 'text', maxLength: 20, hint: 'Empty matches any provider. Required for a PP rate (AG) unless the row is unmatched history.' },
      { key: 'productTypeCode', label: 'Product type code', kind: 'text', maxLength: 20, hint: 'Empty matches any product type. A PP rate (AG) takes none.' },
      { key: 'subtype', label: 'Subtype', kind: 'text', maxLength: 40, hint: 'Empty matches any subtype. The label the calculator offers, or an entry type.' },
      { key: 'rate', label: 'Rate (%)', kind: 'lookupRate', hint: 'A percentage: 3.25 is 3.25%. A rate or an amount is required.' },
      { key: 'amount', label: 'Amount (rand)', kind: 'money', hint: 'A fixed amount, for a banded fee.' },
      { key: 'effectiveFrom', label: 'Effective from', kind: 'date', hint: 'Leave empty for open. The range is from this date up to, not including, the effective-to date.' },
      { key: 'effectiveTo', label: 'Effective to', kind: 'date', hint: 'Leave empty for open.' },
      { key: 'bandBasis', label: 'Band', kind: 'select', options: [{ value: '', label: 'No band' }, { value: 'Amount', label: 'A band of an amount (rand)' }, { value: 'Term', label: 'A band of the term (years)' }] },
      { key: 'bandFrom', label: 'Band from', kind: 'money', hint: 'The band holds values above this. Leave empty for an open start.' },
      { key: 'bandTo', label: 'Band to', kind: 'money', hint: 'The band holds values up to and including this. Leave empty for an open end.' },
      { key: 'label', label: 'Label', kind: 'text', maxLength: 100, hint: 'Information only: what the row is, for example the provider name.' },
      { key: 'rateException', label: 'Rate exception', kind: 'text', maxLength: 100, hint: 'Information only; never applied.' },
      { key: 'comment', label: 'Comment', kind: 'text', maxLength: 500 },
      { key: 'isUnmatchedHistory', label: 'Unmatched history (kept and shown, never matched)', kind: 'boolean' },
    ],
    columns: [
      { key: 'outputCode', label: 'Output', show: (entry) => text(entry, 'outputCode') },
      { key: 'providerAbbreviation', label: 'Provider', show: (entry) => blankable(entry, 'providerAbbreviation') },
      { key: 'productTypeCode', label: 'Product type', show: (entry) => blankable(entry, 'productTypeCode') },
      { key: 'subtype', label: 'Subtype', show: (entry) => blankable(entry, 'subtype') },
      { key: 'bandFrom', label: 'Band from', show: (entry) => number(entry, 'bandFrom') },
      { key: 'bandTo', label: 'Band to', show: (entry) => number(entry, 'bandTo') },
      { key: 'rate', label: 'Rate %', show: (entry) => lookupRatePercent(entry) },
      { key: 'amount', label: 'Amount', show: (entry) => (typeof entry['amount'] === 'number' ? rand(entry['amount']) : '') },
      { key: 'effectiveFrom', label: 'From', show: (entry) => day(entry, 'effectiveFrom') },
      { key: 'effectiveTo', label: 'To (excl.)', show: (entry) => day(entry, 'effectiveTo') },
      { key: 'label', label: 'Label', show: (entry) => blankable(entry, 'label') },
      { key: 'isUnmatchedHistory', label: 'Unmatched history', show: (entry) => yesNo(entry, 'isUnmatchedHistory') },
    ],
  },
  {
    key: PRODUCT_TYPE_TABLE,
    label: 'Product types',
    singular: 'product type',
    note: 'A product type is its code and name. Its formulas are its formula assignments: a version is not published while an active product type lacks one for Z, AA, AD or AH.',
    nameOf: (entry) => text(entry, 'code'),
    fields: [
      { key: 'code', label: 'Code', kind: 'text', required: true, maxLength: 20, fixed: true, hint: 'Fixed once the product type is added.' },
      { key: 'name', label: 'Name', kind: 'text', maxLength: 150 },
    ],
    columns: [
      { key: 'code', label: 'Code', show: (entry) => text(entry, 'code') },
      { key: 'name', label: 'Name', show: (entry) => text(entry, 'name') },
    ],
  },
  {
    key: 'entry-type',
    label: 'Entry types',
    singular: 'entry type',
    nameOf: (entry) => text(entry, 'code'),
    fields: [
      { key: 'code', label: 'Code', kind: 'text', required: true, maxLength: 40, fixed: true, hint: 'Fixed once the entry type is added.' },
      { key: 'name', label: 'Name', kind: 'text', maxLength: 40, hint: 'Defaults to the code.' },
      { key: 'zeroesAdAndAh', label: 'Zeroes AD and AH', kind: 'boolean', hint: 'An entry type ending "NOT EXPECTED", in any capitalisation, always zeroes AD and AH (E16-R05).' },
      { key: 'isDefault', label: 'Default entry type', kind: 'boolean', hint: 'Only one active entry type of a version is the default.' },
    ],
    columns: [
      { key: 'code', label: 'Code', show: (entry) => text(entry, 'code') },
      { key: 'name', label: 'Name', show: (entry) => text(entry, 'name') },
      { key: 'zeroesAdAndAh', label: 'Zeroes AD and AH', show: (entry) => yesNo(entry, 'zeroesAdAndAh') },
      { key: 'isDefault', label: 'Default', show: (entry) => yesNo(entry, 'isDefault') },
    ],
  },
  {
    key: 'bc-commission-rate',
    label: 'BC commission rate',
    singular: 'BC commission rate',
    nameOf: (entry) => plain(entry['rate']),
    fields: [{ key: 'rate', label: 'Rate', kind: 'fraction', required: true, hint: 'A fraction from 0 to 1: 0.0325 is 3.25%.' }],
    columns: [{ key: 'rate', label: 'Rate', show: (entry) => plain(entry['rate']) }],
  },
]

export function tableDef(key: string): TableDef | undefined {
  return TABLES.find((table) => table.key === key)
}

function valueText(entry: ReferenceEntry | null, key: string): string {
  const value = entry?.[key]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

/** The form's starting values: the entry's own, or empty for a new one. */
export function draftOf(def: TableDef, entry: ReferenceEntry | null): EntryDraft {
  const values: Record<string, string | boolean> = {}
  for (const field of def.fields) {
    values[field.key] = field.kind === 'boolean' ? entry?.[field.key] === true : field.kind === 'lookupRate' ? lookupRatePercent(entry) : valueText(entry, field.key)
  }
  return { values }
}

/** A copy that shares nothing with the original, so that editing one never changes the other. */
export function cloneDraft(draft: EntryDraft): EntryDraft {
  return { values: { ...draft.values } }
}

export function sameDraft(a: EntryDraft, b: EntryDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function field(draft: EntryDraft, key: string): string {
  const value = draft.values[key]
  return typeof value === 'string' ? value.trim() : ''
}

function isProviderRate(draft: EntryDraft): boolean {
  return field(draft, 'outputCode') === PROVIDER_RATE_OUTPUT
}

/** A lookup rate is typed as a percentage: up to 100 with six decimal places on an AG row; elsewhere a fraction of at most six places once divided by 100. */
function lookupRateError(label: string, draft: EntryDraft, value: string): string | null {
  if (isProviderRate(draft)) {
    return isDecimalWithin(value, PERCENT_MAX, RATE_SCALE) ? null : `${label} must be a percentage from 0 to 100 with at most ${String(RATE_SCALE)} decimal places.`
  }
  const fraction = fractionOf(value)
  return fraction !== null && isDecimalWithin(fraction, FRACTION_MAX, RATE_SCALE) ? null : `${label} must be a percentage from 0 to 100 with at most ${String(RATE_SCALE - 2)} decimal places.`
}

function rateError(label: string, kind: FieldKind, value: string): string | null {
  const rules: Record<string, { max: string; scale: number; message: string }> = {
    fraction: { max: FRACTION_MAX, scale: RATE_SCALE, message: `${label} must be a fraction from 0 to 1 with at most ${String(RATE_SCALE)} decimal places (0.0325 is 3.25%).` },
    percent: { max: PERCENT_MAX, scale: RATE_SCALE, message: `${label} must be a percentage from 0 to 100 with at most ${String(RATE_SCALE)} decimal places.` },
    money: { max: MONEY_MAX, scale: MONEY_SCALE, message: `${label} must be an amount from 0 with at most ${String(MONEY_SCALE)} decimal places.` },
  }
  const rule = rules[kind]
  // An amount may be typed as the screens show it, "R 1 284.50" (audit step 5).
  const typed = kind === 'money' ? (moneyText(value) ?? '') : value
  return rule === undefined || isDecimalWithin(typed, rule.max, rule.scale) ? null : rule.message
}

function fieldError(def: FieldDef, draft: EntryDraft, creating: boolean): string | null {
  const value = field(draft, def.key)
  if (def.kind === 'boolean') {
    return null
  }
  if (value === '') {
    return def.required === true && (creating || def.fixed !== true) ? `${def.label} is required.` : null
  }
  if (def.kind === 'select') {
    return null
  }
  if (def.kind === 'text') {
    return def.maxLength !== undefined && value.length > def.maxLength ? `${def.label} must be at most ${String(def.maxLength)} characters.` : null
  }
  if (def.kind === 'date') {
    return isIsoDate(value) ? null : `${def.label} must be a date as yyyy-mm-dd.`
  }
  return def.kind === 'lookupRate' ? lookupRateError(def.label, draft, value) : rateError(def.label, def.kind, value)
}

/** The rules of a rate lookup entry that involve more than one field (ADR-0055 decision 3; E16-R13). */
function lookupErrors(draft: EntryDraft, errors: FieldErrors): void {
  const set = (key: string, message: string): void => {
    errors[key] ??= [message]
  }
  if (field(draft, 'rate') === '' && field(draft, 'amount') === '') {
    set('rate', 'A rate or an amount is required.')
  }
  const banded = field(draft, 'bandBasis') !== ''
  if (isProviderRate(draft)) {
    if (draft.values['isUnmatchedHistory'] !== true && field(draft, 'providerAbbreviation') === '') {
      set('providerAbbreviation', 'Provider abbreviation is required.')
    }
    // A PP rate is found by provider and date alone (E16-R13).
    const refused = 'A PP rate (AG) entry takes no product type, no subtype and no band.'
    if (field(draft, 'productTypeCode') !== '') {
      set('productTypeCode', refused)
    } else if (field(draft, 'subtype') !== '') {
      set('subtype', refused)
    } else if (banded) {
      set('bandBasis', refused)
    }
  }
  const from = field(draft, 'effectiveFrom')
  const to = field(draft, 'effectiveTo')
  if (errors['effectiveTo'] === undefined && errors['effectiveFrom'] === undefined && from !== '' && to !== '' && to <= from) {
    set('effectiveTo', 'Effective-to must be after effective-from: the range is [from, to).')
  }
  const bandFrom = field(draft, 'bandFrom')
  const bandTo = field(draft, 'bandTo')
  if (!banded && (bandFrom !== '' || bandTo !== '')) {
    set('bandBasis', 'A band needs its basis: Amount or Term.')
  }
  if (errors['bandFrom'] === undefined && errors['bandTo'] === undefined && bandFrom !== '' && bandTo !== '' && Number(bandFrom) >= Number(bandTo)) {
    set('bandTo', 'Band-to must be above band-from: the band is (from, to].')
  }
}

/** The API's rules for the table's fields; an empty result means the form may be sent. */
export function validateDraft(def: TableDef, draft: EntryDraft, creating: boolean): FieldErrors {
  const errors: FieldErrors = {}
  for (const item of def.fields) {
    const message = fieldError(item, draft, creating)
    if (message !== null) {
      errors[item.key] = [message]
    }
  }
  if (def.key === RATE_LOOKUP_TABLE) {
    lookupErrors(draft, errors)
  }
  if (def.key === 'entry-type' && draft.values['zeroesAdAndAh'] !== true) {
    const ends = (value: string): boolean => value.toUpperCase().endsWith(NOT_EXPECTED)
    if (ends(field(draft, 'code')) || ends(field(draft, 'name'))) {
      errors['zeroesAdAndAh'] = [`An entry type ending "${NOT_EXPECTED}", in any capitalisation, always zeroes AD and AH (E16-R05).`]
    }
  }
  return errors
}

function sent(def: FieldDef, draft: EntryDraft): unknown {
  const value = draft.values[def.key]
  if (def.kind === 'boolean') {
    return value === true
  }
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (trimmed === '') {
    return null
  }
  if (def.kind === 'lookupRate') {
    // Typed as a percentage; sent as the API holds it: a percentage on an AG row, a fraction elsewhere.
    return Number(isProviderRate(draft) ? trimmed : (fractionOf(trimmed) ?? trimmed))
  }
  if (def.kind === 'money') {
    return Number(moneyText(trimmed) ?? trimmed)
  }
  return def.kind === 'fraction' || def.kind === 'percent' ? Number(trimmed) : trimmed
}

/** The request body for a create, or for an update when the entry is given (it carries the row version read with it). */
export function toBody(def: TableDef, draft: EntryDraft, entry: ReferenceEntry | null): Record<string, unknown> {
  const body: Record<string, unknown> = {}
  for (const item of def.fields) {
    body[item.key] = sent(item, draft)
  }
  if (entry !== null) {
    body['version'] = entry.version
  }
  return body
}

/** The values a filter offers: those the rows hold under its key, in order, with the rows that hold none last as "(none)". */
export function filterChoices(rows: readonly ReferenceEntry[], key: string): FieldOption[] {
  const values = new Set<string>()
  for (const row of rows) {
    const value = row[key]
    values.add(typeof value === 'string' ? value : '')
  }
  const named = [...values].filter((value) => value !== '').sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  return [{ value: ALL_ROWS, label: 'All' }, ...named.map((value) => ({ value, label: value })), ...(values.has('') ? [{ value: '', label: '(none)' }] : [])]
}

/** The filter value that keeps every row. */
export const ALL_ROWS = '*'

export function filterRows(rows: readonly ReferenceEntry[], chosen: Readonly<Record<string, string>>): ReferenceEntry[] {
  return rows.filter((row) =>
    Object.entries(chosen).every(([key, value]) => {
      const held = row[key]
      return value === ALL_ROWS || (typeof held === 'string' ? held : '') === value
    }),
  )
}

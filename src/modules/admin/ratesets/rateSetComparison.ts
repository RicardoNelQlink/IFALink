import { useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'
import { formatDay } from '../format'
import { plain, rand } from './decimals'
import { describeParameters, formulaTypeLabel, outputLabel } from './formulaTypes'
import type { RateSetVersion } from './rateSets'
import { FORMULA_ASSIGNMENT_TABLE, lookupRatePercent, RATE_LOOKUP_TABLE, tableDef, TABLES, type ReferenceEntry } from './referenceTables'

/**
 * A rate set version compared against another (E16 section 8, "view diff against current"; IFALink-kd46) as
 * `GET /api/commissions/rate-sets/{id}/compare` serves it: for each reference table, the entries only the version holds
 * (added), those only the version compared against holds (removed), and those in both with other values (changed). An entry
 * is matched across the versions by the fields that identify it in its table (`key`); `values` holds every field the screens
 * edit and the active flag, numbers as JSON numbers as the reference table endpoints send them.
 */
export interface RateSetEntryValues {
  id: string
  key: Record<string, unknown>
  values: Record<string, unknown>
}

export interface RateSetEntryChange {
  key: Record<string, unknown>
  before: RateSetEntryValues
  after: RateSetEntryValues
  changedFields: string[]
}

export interface RateSetTableDifference {
  table: string
  added: RateSetEntryValues[]
  removed: RateSetEntryValues[]
  changed: RateSetEntryChange[]
}

export interface RateSetComparison {
  version: RateSetVersion
  against: RateSetVersion
  tables: RateSetTableDifference[]
}

const ROUTE = '/api/commissions/rate-sets'

/** Compares the version against `against`, or against the current published version when that is null. */
export function loadComparison(id: string, against: string | null, signal?: AbortSignal): Promise<RateSetComparison> {
  const path = apiPath(ROUTE, id, 'compare')
  return useApi().get<RateSetComparison>(against === null ? path : `${path}?${new URLSearchParams({ against }).toString()}`, signal === undefined ? undefined : { signal })
}

/** The number of entries added, removed and changed in a table. */
export function differenceCount(table: RateSetTableDifference): number {
  return table.added.length + table.removed.length + table.changed.length
}

export function hasDifferences(comparison: RateSetComparison): boolean {
  return comparison.tables.some((table) => differenceCount(table) > 0)
}

/** The table's name as the rate set screen's tabs name it. */
export function tableLabel(table: string): string {
  return tableDef(table)?.label ?? table
}

/** The tables in the order of the rate set screen's tabs, any the screen does not know last. */
export function inScreenOrder(tables: readonly RateSetTableDifference[]): RateSetTableDifference[] {
  const order = (key: string): number => {
    const index = TABLES.findIndex((table) => table.key === key)
    return index < 0 ? TABLES.length : index
  }
  return [...tables].sort((a, b) => order(a.table) - order(b.table))
}

const LABELS: Readonly<Record<string, string>> = {
  isActive: 'Active',
  productTypeCode: 'Product type',
  outputCode: 'Output',
  formulaType: 'Formula type',
  parameters: 'Parameters',
}

/** A field's label: the one the table's form or list gives it. */
export function fieldLabel(table: string, field: string): string {
  const def = tableDef(table)
  if (table === RATE_LOOKUP_TABLE && field === 'rate') {
    return 'Rate (%)'
  }
  return def?.fields.find((item) => item.key === field)?.label ?? def?.columns.find((item) => item.key === field)?.label ?? LABELS[field] ?? field
}

/** A formula assignment's parameters as one object (numbers, text and those held with no value), split as the screens read them. */
function describeAssignment(values: Record<string, unknown>): string {
  const all = values['parameters']
  const numbers: Record<string, number> = {}
  const text: Record<string, string> = {}
  const unset: string[] = []
  if (typeof all === 'object' && all !== null) {
    for (const [name, value] of Object.entries(all)) {
      if (typeof value === 'number') {
        numbers[name] = value
      } else if (typeof value === 'string') {
        text[name] = value
      } else if (value === null) {
        unset.push(name)
      }
    }
  }
  return describeParameters(values['outputCode'], values['formulaType'], numbers, text, unset)
}

const DATES = new Set(['effectiveFrom', 'effectiveTo'])
const MONEY = new Set(['amount'])
const NUMBERS = new Set(['bandFrom', 'bandTo'])

/** A field's value in words and figures, as the table's list shows it; the figures exactly as the API sent them. */
export function fieldValue(table: string, field: string, values: Record<string, unknown>): string {
  const value = values[field]
  if (field === 'parameters' && table === FORMULA_ASSIGNMENT_TABLE) {
    return describeAssignment(values)
  }
  if (field === 'formulaType') {
    return typeof value === 'string' ? formulaTypeLabel(value) : '–'
  }
  if (field === 'outputCode' && typeof value === 'string') {
    return table === FORMULA_ASSIGNMENT_TABLE ? outputLabel(value) : value
  }
  if (field === 'rate' && table === RATE_LOOKUP_TABLE) {
    return lookupRatePercent(values as ReferenceEntry) || '–'
  }
  if (DATES.has(field)) {
    return typeof value === 'string' ? formatDay(value) : 'Open'
  }
  if (MONEY.has(field)) {
    return typeof value === 'number' ? rand(value) : '–'
  }
  if (NUMBERS.has(field) || typeof value === 'number') {
    return plain(value)
  }
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No'
  }
  return typeof value === 'string' && value !== '' ? value : '–'
}

/** The entry's name: the fields that identify it in its table, as the list names an entry. */
export function entryName(table: string, entry: RateSetEntryValues): string {
  const values = entry.values
  switch (table) {
    case FORMULA_ASSIGNMENT_TABLE:
      return `${fieldValue(table, 'productTypeCode', values)}, ${typeof values['outputCode'] === 'string' ? values['outputCode'] : '–'}`
    case RATE_LOOKUP_TABLE:
      return tableDef(table)?.nameOf({ ...values, id: entry.id, isActive: values['isActive'] === true, version: 0 }, { productTypes: new Map() }) ?? entry.id
    case 'bc-commission-rate':
      return 'BC commission rate'
    default:
      return fieldValue(table, 'code', values)
  }
}

/** The fields an added or removed entry is shown with: every field it holds but those its name already gives. */
export function shownFields(table: string, entry: RateSetEntryValues): string[] {
  return Object.keys(entry.values).filter((field) => !(field in entry.key) || table === 'bc-commission-rate')
}

import type { ReportingReconciliation } from './tenantReportingApi'

/** The reporting tables in words; a table not listed here is shown by its name in words. */
const TABLE_LABELS: Readonly<Record<string, string>> = {
  case_fact: 'Cases',
  task_fact: 'Tasks',
  policy_fact: 'Policies',
  payment_fact: 'Payment updates',
  broker_fact: 'Brokers',
}

/** Words written as the business writes them, not as the column name does. */
const WORDS: Readonly<Record<string, string>> = {
  ifanet: 'IFAnet',
  ar: 'AR',
  ma: 'MA',
  bc: 'BC',
  ntu: 'NTU',
  id: 'ID',
}

/** A snake_case name in words, as they fall mid-sentence: `final_ifanet_revenue_paid` is "final IFAnet revenue paid". */
export function columnWords(name: string): string {
  const text = name
    .split('_')
    .filter((word) => word !== '')
    .map((word) => WORDS[word] ?? word)
    .join(' ')
  return text === '' ? name : text
}

/** A snake_case name in words, starting a sentence: `monthly_premium` is "Monthly premium". */
export function inWords(name: string): string {
  const text = columnWords(name)
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** A reporting table's name in words. */
export function tableLabel(table: string): string {
  return TABLE_LABELS[table] ?? inWords(table.replace(/_fact$/, ''))
}

export interface ReconciliationRow {
  key: string
  kind: 'count' | 'total'
  label: string
  /** For a count row: the rows missing, not up to date or without a source row, where there are any. */
  detail: string | null
  source: number
  reporting: number
  difference: number
  differs: boolean
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('en-ZA')} ${count === 1 ? one : many}`
}

function countDetail(missing: number, mismatched: number, orphaned: number): string | null {
  const parts = [
    missing > 0 ? plural(missing, 'row missing', 'rows missing') : null,
    mismatched > 0 ? plural(mismatched, 'row not up to date', 'rows not up to date') : null,
    orphaned > 0 ? plural(orphaned, 'row without a source row', 'rows without a source row') : null,
  ].filter((part): part is string => part !== null)
  return parts.length === 0 ? null : parts.join('; ')
}

/**
 * The rows of a reconciliation as frame 61l shows them: for each table, in the API's order, its row count, then each money
 * column's total. A count differs when any row is missing, not up to date or without a source row, even where the two
 * counts are equal.
 */
export function reconciliationRows(reconciliation: ReportingReconciliation): ReconciliationRow[] {
  return reconciliation.tables.flatMap((table) => {
    const label = tableLabel(table.table)
    const detail = countDetail(table.missing, table.mismatched, table.orphaned)
    const countRow: ReconciliationRow = {
      key: `${table.table}:rows`,
      kind: 'count',
      label: `${label} (rows)`,
      detail,
      source: table.sourceRows,
      reporting: table.reportingRows,
      difference: table.sourceRows - table.reportingRows,
      differs: detail !== null || table.sourceRows !== table.reportingRows,
    }
    const totalRows = table.totals.map<ReconciliationRow>((total) => ({
      key: `${table.table}:${total.column}`,
      kind: 'total',
      label: `${label}: ${columnWords(total.column)} (total)`,
      detail: null,
      source: total.source,
      reporting: total.reporting,
      difference: total.difference,
      differs: total.difference !== 0,
    }))
    return [countRow, ...totalRows]
  })
}

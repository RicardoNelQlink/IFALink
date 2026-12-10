import { describe, expect, it } from 'vitest'
import { columnWords, inWords, reconciliationRows, tableLabel } from './reportingLabels'
import { sampleReconciliation } from './reportingFixtures'

describe('reportingLabels', () => {
  it('Names_InWords_KeepTheBusinessCapitals', () => {
    expect(columnWords('final_ifanet_revenue_paid')).toBe('final IFAnet revenue paid')
    expect(columnWords('submitted_actual_revenue_ar')).toBe('submitted actual revenue AR')
    expect(inWords('monthly_premium')).toBe('Monthly premium')
  })

  it('Tables_KnownAndUnknown_AreNamedInWords', () => {
    expect(tableLabel('policy_fact')).toBe('Policies')
    expect(tableLabel('increase_fact')).toBe('Increase')
    expect(tableLabel('other_table')).toBe('Other table')
  })

  it('Rows_ForEachTable_GiveTheCountThenEachTotal_WithTheDifferences', () => {
    const rows = reconciliationRows(sampleReconciliation())

    expect(rows.map((row) => row.label)).toEqual([
      'Policies (rows)',
      'Policies: annual premium (total)',
      'Policies: final IFAnet revenue paid (total)',
      'Cases (rows)',
    ])
    expect(rows[0]).toMatchObject({ kind: 'count', source: 3412, reporting: 3409, difference: 3, differs: true, detail: '3 rows missing' })
    expect(rows[1]).toMatchObject({ kind: 'total', difference: 2150, differs: true })
    expect(rows[2]?.differs).toBe(false)
    expect(rows[3]).toMatchObject({ differs: false, detail: null })
  })

  it('Rows_EqualCountsWithRowsNotUpToDate_StillDiffer', () => {
    const rows = reconciliationRows(
      sampleReconciliation({
        tables: [{ table: 'case_fact', sourceRows: 10, reportingRows: 10, missing: 1, mismatched: 1, orphaned: 1, totals: [], differs: true }],
      }),
    )

    expect(rows[0]).toMatchObject({ difference: 0, differs: true, detail: '1 row missing; 1 row not up to date; 1 row without a source row' })
  })
})

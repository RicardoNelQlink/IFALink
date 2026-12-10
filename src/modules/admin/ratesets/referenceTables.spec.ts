import { describe, expect, it } from 'vitest'
import { ALL_ROWS, NO_CONTEXT, TABLES, cloneDraft, draftOf, filterChoices, filterRows, sameDraft, tableDef, toBody, validateDraft, type ReferenceEntry, type TableContext } from './referenceTables'

function def(key: string) {
  const found = tableDef(key)
  if (found === undefined) {
    throw new Error(`No table ${key}`)
  }
  return found
}

const PRODUCT_TYPE: ReferenceEntry = { id: 'p1', isActive: true, version: 4, code: 'LC', name: 'Life cover' }

const CONTEXT: TableContext = { productTypes: new Map([['p1', { code: 'LC', name: 'Life cover' }], ['p2', { code: 'RI', name: null }]]) }

const ASSIGNMENT: ReferenceEntry = {
  id: 'a1',
  isActive: true,
  version: 2,
  productTypeId: 'p1',
  outputCode: 'AD',
  formulaType: 'PremiumFactorRate',
  parameters: { factor: 11.43, rate: 0.0325 },
  textParameters: { term: 'Z' },
}

function lookup(values: Record<string, string | boolean>) {
  const table = def('rate-lookup-entry')
  const draft = draftOf(table, null)
  draft.values = { ...draft.values, ...values }
  return { table, draft }
}

describe('referenceTables', () => {
  it('Tables_AreTheFiveOfADR0055_FormulaAssignmentsFirst', () => {
    expect(TABLES.map((table) => table.key)).toEqual(['formula-assignment', 'rate-lookup-entry', 'product-type', 'entry-type', 'bc-commission-rate'])
    expect(tableDef('pp-rate')).toBeUndefined()
    expect(tableDef('ovation-tier')).toBeUndefined()
  })

  it('ToBody_ProductTypeUpdate_SendsItsCodeNameAndTheVersionRead', () => {
    const table = def('product-type')

    expect(toBody(table, draftOf(table, PRODUCT_TYPE), PRODUCT_TYPE)).toEqual({ code: 'LC', name: 'Life cover', version: 4 })
    expect(validateDraft(table, draftOf(table, null), true)['code']).toEqual(['Code is required.'])
  })

  it('FormulaAssignmentColumns_NameTheProductType_TheFormulaTypeInWords_AndWhetherItIsComplete', () => {
    const table = def('formula-assignment')
    const cell = (key: string, entry: ReferenceEntry): string | undefined => table.columns.find((column) => column.key === key)?.show(entry, CONTEXT)

    expect(cell('productType', ASSIGNMENT)).toBe('LC (Life cover)')
    expect(cell('productType', { ...ASSIGNMENT, productTypeId: 'p2' })).toBe('RI')
    expect(cell('productType', ASSIGNMENT) !== undefined && table.columns[0]?.show(ASSIGNMENT, NO_CONTEXT)).toBe('–')
    expect(cell('formulaType', ASSIGNMENT)).toBe('Premium × factor × rate')
    expect(cell('parameters', ASSIGNMENT)).toBe('Factor 11.43 · Rate (%) 3.25 · Term: Z, effective policy term')
    expect(cell('complete', ASSIGNMENT)).toBe('Complete')
    expect(cell('complete', { ...ASSIGNMENT, parameters: { rate: 0.0325 } })).toBe('Incomplete')
    expect(table.nameOf(ASSIGNMENT, CONTEXT)).toBe('LC (Life cover), AD')
  })

  it('RateLookup_ARateIsTypedAsAPercentage_SentAsAFractionExceptOnAnAgRow', () => {
    const subtype = lookup({ outputCode: 'AD', productTypeCode: 'Sanlam', subtype: 'Standard', rate: '3.25' })
    const provider = lookup({ outputCode: 'AG', providerAbbreviation: 'HOL', rate: '33.33', effectiveTo: '2002-07-01' })

    expect(validateDraft(subtype.table, subtype.draft, true)).toEqual({})
    expect(toBody(subtype.table, subtype.draft, null)).toMatchObject({ outputCode: 'AD', providerAbbreviation: null, productTypeCode: 'Sanlam', subtype: 'Standard', rate: 0.0325, amount: null, bandBasis: null, isUnmatchedHistory: false })
    expect(toBody(provider.table, provider.draft, null)).toMatchObject({ outputCode: 'AG', providerAbbreviation: 'HOL', rate: 33.33, effectiveFrom: null, effectiveTo: '2002-07-01' })
    // Read back, both show the percentage that was typed.
    expect(draftOf(subtype.table, { id: 'r1', isActive: true, version: 1, outputCode: 'AD', rate: 0.0325 }).values['rate']).toBe('3.25')
    expect(draftOf(provider.table, { id: 'r2', isActive: true, version: 1, outputCode: 'AG', rate: 33.33 }).values['rate']).toBe('33.33')
    const rateCell = subtype.table.columns.find((column) => column.key === 'rate')
    expect(rateCell?.show({ id: 'r1', isActive: true, version: 1, outputCode: 'AH', rate: 0.011375 }, NO_CONTEXT)).toBe('1.1375')
    expect(rateCell?.show({ id: 'r2', isActive: true, version: 1, outputCode: 'AG', rate: 1.1375 }, NO_CONTEXT)).toBe('1.1375')
  })

  it('ValidateDraft_RateLookupRangeAndRate_FollowTheApiRules', () => {
    const { table, draft } = lookup({ outputCode: 'AG', providerAbbreviation: 'SANL', rate: '3.25', effectiveFrom: '2026-07-01', effectiveTo: '2026-07-01' })

    expect(validateDraft(table, draft, true)['effectiveTo']).toEqual(['Effective-to must be after effective-from: the range is [from, to).'])
    draft.values = { ...draft.values, effectiveTo: '2026-08-01', rate: '100.000001' }
    expect(validateDraft(table, draft, true)['rate']?.[0]).toContain('percentage from 0 to 100 with at most 6 decimal places')
    draft.values = { ...draft.values, rate: '100' }
    expect(validateDraft(table, draft, true)).toEqual({})
    // Elsewhere the rate is a fraction of at most six places: a percentage of at most four, up to 100.
    draft.values = { ...draft.values, outputCode: 'AH', rate: '1.13755' }
    expect(validateDraft(table, draft, true)['rate']?.[0]).toContain('at most 4 decimal places')
    draft.values = { ...draft.values, rate: '100.01' }
    expect(validateDraft(table, draft, true)['rate']).toBeDefined()
    draft.values = { ...draft.values, rate: '', amount: '' }
    expect(validateDraft(table, draft, true)['rate']).toEqual(['A rate or an amount is required.'])
    expect(validateDraft(table, lookup({}).draft, true)['outputCode']).toEqual(['Output is required.'])
  })

  it('ValidateDraft_AnAgRow_NeedsAProviderUnlessUnmatchedHistory_AndTakesNoProductTypeSubtypeOrBand', () => {
    const { table, draft } = lookup({ outputCode: 'AG', rate: '2', isUnmatchedHistory: true })

    expect(validateDraft(table, draft, true)).toEqual({})
    draft.values = { ...draft.values, isUnmatchedHistory: false }
    expect(validateDraft(table, draft, true)['providerAbbreviation']).toEqual(['Provider abbreviation is required.'])
    draft.values = { ...draft.values, providerAbbreviation: 'HOL', productTypeCode: 'RI' }
    expect(validateDraft(table, draft, true)['productTypeCode']).toEqual(['A PP rate (AG) entry takes no product type, no subtype and no band.'])
    draft.values = { ...draft.values, productTypeCode: '', subtype: 'Legacy' }
    expect(validateDraft(table, draft, true)['subtype']).toEqual(['A PP rate (AG) entry takes no product type, no subtype and no band.'])
    draft.values = { ...draft.values, subtype: '', bandBasis: 'Amount' }
    expect(validateDraft(table, draft, true)['bandBasis']).toEqual(['A PP rate (AG) entry takes no product type, no subtype and no band.'])
  })

  it('ValidateDraft_ABand_NeedsItsBasis_AndItsStartBelowItsEnd_AndAnOpenTopBandNeedsNoEnd', () => {
    const { table, draft } = lookup({ outputCode: 'AB', rate: '0.5', amount: '3637.50', bandFrom: '500000' })

    expect(validateDraft(table, draft, true)['bandBasis']).toEqual(['A band needs its basis: Amount or Term.'])
    draft.values = { ...draft.values, bandBasis: 'Amount' }
    expect(validateDraft(table, draft, true)).toEqual({})
    expect(toBody(table, draft, null)).toMatchObject({ rate: 0.005, amount: 3637.5, bandBasis: 'Amount', bandFrom: 500000, bandTo: null })
    draft.values = { ...draft.values, bandTo: '500000' }
    expect(validateDraft(table, draft, true)['bandTo']).toEqual(['Band-to must be above band-from: the band is (from, to].'])
  })

  it('ScreenAudit5_ABandAmount_MayBeTypedAsTheScreensShowIt', () => {
    const { table, draft } = lookup({ outputCode: 'AB', rate: '0.5', amount: 'R 3 637.50', bandBasis: 'Amount', bandFrom: 'R 500 000' })

    expect(validateDraft(table, draft, true)).toEqual({})
    expect(toBody(table, draft, null)).toMatchObject({ amount: 3637.5, bandFrom: 500000 })
  })

  it('Filters_OfferTheValuesTheRowsHold_AndKeepTheRowsThatMatchEveryChoice', () => {
    const rows: ReferenceEntry[] = [
      { id: '1', isActive: true, version: 1, outputCode: 'AG', providerAbbreviation: 'HOL', productTypeCode: null },
      { id: '2', isActive: true, version: 1, outputCode: 'AD', providerAbbreviation: null, productTypeCode: 'Sanlam' },
      { id: '3', isActive: true, version: 1, outputCode: 'AH', providerAbbreviation: null, productTypeCode: 'Sanlam' },
    ]

    expect(filterChoices(rows, 'providerAbbreviation')).toEqual([{ value: ALL_ROWS, label: 'All' }, { value: 'HOL', label: 'HOL' }, { value: '', label: '(none)' }])
    expect(filterChoices(rows, 'outputCode').map((choice) => choice.value)).toEqual([ALL_ROWS, 'AD', 'AG', 'AH'])
    expect(filterRows(rows, { outputCode: ALL_ROWS, providerAbbreviation: ALL_ROWS }).map((row) => row.id)).toEqual(['1', '2', '3'])
    expect(filterRows(rows, { outputCode: ALL_ROWS, productTypeCode: 'Sanlam' }).map((row) => row.id)).toEqual(['2', '3'])
    expect(filterRows(rows, { outputCode: 'AH', productTypeCode: 'Sanlam' }).map((row) => row.id)).toEqual(['3'])
    expect(filterRows(rows, { providerAbbreviation: '' }).map((row) => row.id)).toEqual(['2', '3'])
  })

  it('ValidateDraft_EntryTypeNotExpected_MustZeroAdAndAh', () => {
    const table = def('entry-type')
    const draft = draftOf(table, null)
    draft.values = { ...draft.values, code: 'Lapse not expected', zeroesAdAndAh: false }

    expect(validateDraft(table, draft, true)['zeroesAdAndAh']?.[0]).toContain('always zeroes AD and AH (E16-R05)')
  })

  it('SameDraft_AfterAnEditOnAClone_ReportsTheChangeAndLeavesTheOriginal', () => {
    const original = draftOf(def('bc-commission-rate'), { id: 'b', isActive: true, version: 1, rate: 0.1 })
    const copy = cloneDraft(original)
    expect(sameDraft(original, copy)).toBe(true)

    copy.values['rate'] = '0.2'

    expect(sameDraft(original, copy)).toBe(false)
    expect(original.values['rate']).toBe('0.1')
  })
})

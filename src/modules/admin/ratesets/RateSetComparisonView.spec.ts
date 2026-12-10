import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../../test/api'
import { openAt, unmountAll } from '../config/fixtures'
import RateSetComparisonView from './RateSetComparisonView.vue'
import type { RateSetComparison, RateSetTableDifference } from './rateSetComparison'
import type { RateSetVersion } from './rateSets'

const DRAFT_ID = '00000000-0000-4000-8000-000000001003'
const CURRENT_ID = '00000000-0000-4000-8000-000000001002'
const OLDER_ID = '00000000-0000-4000-8000-000000001001'
const PERMISSIONS = ['commission.reference.manage']

const DRAFT: RateSetVersion = { id: DRAFT_ID, versionNo: 3, status: 'Draft', effectiveFrom: null, createdByUserId: null, createdByName: null, publishedByUserId: null, publishedByName: null, publishedAt: null, createdAt: '2026-06-01T08:00:00Z', version: 7 }
const CURRENT: RateSetVersion = { ...DRAFT, id: CURRENT_ID, versionNo: 2, status: 'Published', effectiveFrom: '2026-07-01', publishedAt: '2026-06-20T08:00:00Z' }

function none(table: string): RateSetTableDifference {
  return { table, added: [], removed: [], changed: [] }
}

const HOL_KEY = { outputCode: 'AG', providerAbbreviation: 'HOL', productTypeCode: null, subtype: null, label: 'Hollard Life', effectiveFrom: '2002-07-01', bandFrom: null }
const HOL = { outputCode: 'AG', providerAbbreviation: 'HOL', productTypeCode: null, subtype: null, rate: 33, amount: null, effectiveFrom: '2002-07-01', effectiveTo: null, bandBasis: null, bandFrom: null, bandTo: null, label: 'Hollard Life', rateException: null, comment: null, isUnmatchedHistory: false, isActive: true }

/** The API's tables in its own order (product types first), which the screen shows in the order of its tabs. */
const DIFFERENCES: RateSetComparison = {
  version: DRAFT,
  against: CURRENT,
  tables: [
    { ...none('product-type'), added: [{ id: 'p2', key: { code: 'CS' }, values: { code: 'CS', name: 'CS replacement', isActive: true } }] },
    {
      ...none('formula-assignment'),
      changed: [
        {
          key: { productTypeCode: 'ICR', outputCode: 'AA' },
          before: { id: 'f1', key: { productTypeCode: 'ICR', outputCode: 'AA' }, values: { productTypeCode: 'ICR', outputCode: 'AA', formulaType: 'PercentageOfPremium', parameters: { rate: 0.03 }, isActive: true } },
          after: { id: 'f2', key: { productTypeCode: 'ICR', outputCode: 'AA' }, values: { productTypeCode: 'ICR', outputCode: 'AA', formulaType: 'PercentageOfPremium', parameters: { rate: 0.035 }, isActive: true } },
          changedFields: ['parameters'],
        },
      ],
    },
    {
      ...none('rate-lookup-entry'),
      changed: [
        {
          key: HOL_KEY,
          before: { id: 'r1', key: HOL_KEY, values: HOL },
          after: { id: 'r2', key: HOL_KEY, values: { ...HOL, effectiveTo: '2030-01-01' } },
          changedFields: ['effectiveTo'],
        },
      ],
      added: [{ id: 'r3', key: { ...HOL_KEY, effectiveFrom: '2030-01-01' }, values: { ...HOL, effectiveFrom: '2030-01-01', rate: 40 } }],
      removed: [{ id: 'r4', key: { ...HOL_KEY, providerAbbreviation: 'OVA', label: 'Ovation', effectiveFrom: '2003-05-30' }, values: { ...HOL, providerAbbreviation: 'OVA', label: 'Ovation', effectiveFrom: '2003-05-30', rate: 65 } }],
    },
    none('entry-type'),
    {
      ...none('bc-commission-rate'),
      changed: [{ key: {}, before: { id: 'b1', key: {}, values: { rate: 0.3, isActive: true } }, after: { id: 'b2', key: {}, values: { rate: 0.32, isActive: true } }, changedFields: ['rate'] }],
    },
  ],
}

describe('RateSetComparisonView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('IFALink_ke4_ADraft_ComparedWithTheCurrentVersion_ShowsPerTableTheEntriesChangedAddedAndRemoved', async () => {
    const fake = installFakeApi(() => DIFFERENCES)

    const { wrapper } = await openAt(RateSetComparisonView, `/admin/rate-sets/${DRAFT_ID}/compare`, PERMISSIONS)

    expect(fake.get).toHaveBeenCalledWith(`/api/commissions/rate-sets/${DRAFT_ID}/compare`, expect.anything())
    expect(wrapper.text()).toContain('Version 3 compared with version 2')
    expect(wrapper.text()).toContain('Version 3, not published yet')
    expect(wrapper.text()).toContain('Version 2, effective from 01 Jul 2026')
    const headings = wrapper.findAll('h2').map((heading) => heading.text())
    expect(headings).toEqual([
      'Formula assignments 1 changed',
      'Rate lookup 1 added, 1 removed, 1 changed',
      'Product types 1 added',
      'Entry types No differences',
      'BC commission rate 1 changed',
    ])

    const formulas = wrapper.get('[aria-labelledby="compare-formula-assignment"]')
    expect(formulas.text()).toContain('ICR, AA')
    expect(formulas.text()).toContain('Rate (%) 3')
    expect(formulas.text()).toContain('Rate (%) 3.5')

    const lookup = wrapper.get('[aria-labelledby="compare-rate-lookup-entry"]')
    const changedRow = lookup.get('tbody tr').findAll('th, td').map((cell) => cell.text())
    expect(changedRow).toEqual(['Effective to', 'Open', '01 Jan 2030'])
    expect(lookup.text()).toContain('AG HOL from 01 Jan 2030')
    expect(lookup.text()).toContain('Rate (%): 40')
    expect(lookup.text()).toContain('AG OVA from 30 May 2003')

    const bc = wrapper.get('[aria-labelledby="compare-bc-commission-rate"]')
    expect(bc.get('tbody tr').findAll('th, td').map((cell) => cell.text())).toEqual(['Rate', '0.3', '0.32'])
  })

  it('IFALink_ke4_AnotherVersionNamedInTheQuery_IsTheOneComparedAgainst', async () => {
    const fake = installFakeApi(() => DIFFERENCES)

    await openAt(RateSetComparisonView, `/admin/rate-sets/${DRAFT_ID}/compare?against=${OLDER_ID}`, PERMISSIONS)

    expect(fake.get).toHaveBeenCalledWith(`/api/commissions/rate-sets/${DRAFT_ID}/compare?against=${OLDER_ID}`, expect.anything())
  })

  it('IFALink_ke4_TwoVersionsHoldingTheSameEntries_ShowTheEmptyState', async () => {
    installFakeApi(() => ({ ...DIFFERENCES, tables: DIFFERENCES.tables.map((table) => none(table.table)) }))

    const { wrapper } = await openAt(RateSetComparisonView, `/admin/rate-sets/${DRAFT_ID}/compare`, PERMISSIONS)

    expect(wrapper.text()).toContain('Version 3 holds the same entries as version 2: there are no differences.')
    expect(wrapper.findAll('h2')).toHaveLength(0)
  })

  it('IFALink_ke4_NoPublishedVersionToCompareAgainst_IsSaidInWords', async () => {
    installFakeApi(() => {
      throw problem(409, 'rateset.no-published-version', 'There is no published rate set version to copy.')
    })

    const { wrapper } = await openAt(RateSetComparisonView, `/admin/rate-sets/${DRAFT_ID}/compare`, PERMISSIONS)

    expect(wrapper.get('[role="alert"]').text()).toContain('There is no published rate set version to compare against.')
  })

  it('IFALink_ke4_AVersionNotFound_IsSaidInWords', async () => {
    installFakeApi(() => {
      throw problem(404, 'rateset.not-found', 'The rate set version was not found.')
    })

    const { wrapper } = await openAt(RateSetComparisonView, `/admin/rate-sets/${DRAFT_ID}/compare`, PERMISSIONS)

    expect(wrapper.text()).toContain('One of the rate set versions does not exist.')
  })
})

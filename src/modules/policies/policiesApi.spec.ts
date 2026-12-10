import { describe, expect, it } from 'vitest'
import { creationOriginLabel, formatRand } from './policiesApi'

describe('formatRand', () => {
  it('FormatRand_Amount_UsesSpaceThousandsAndFullStopDecimals', () => {
    expect(formatRand(1234.56)).toBe('R 1 234.56')
    expect(formatRand(1234567)).toBe('R 1 234 567.00')
    expect(formatRand(0)).toBe('R 0.00')
  })

  it('FormatRand_Negative_PutsTheSignBeforeTheSymbol', () => {
    expect(formatRand(-50.5)).toBe('-R 50.50')
  })

  it('FormatRand_None_ShowsADash', () => {
    expect(formatRand(null)).toBe('–')
  })
})

describe('creationOriginLabel', () => {
  it('UXReview_TheCreationOrigin_IsShownInBusinessWords_NotItsStoredValue', () => {
    expect(creationOriginLabel('NewBusinessCase')).toBe('New Business case')
    expect(creationOriginLabel('ServicingCase')).toBe('Servicing case')
    expect(creationOriginLabel('Administrator')).toBe('Created directly by the System Administrator')
    expect(creationOriginLabel('Import')).toBe('Historical import')
    expect(creationOriginLabel('SomethingNew')).toBe('SomethingNew')
    expect(creationOriginLabel(null)).toBe('–')
  })
})

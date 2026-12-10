import { describe, expect, it } from 'vitest'
import { cssPercent, percentFromFraction, percentFromValue } from './percent'

describe('percentFromFraction', () => {
  it('UX01_AFraction_IsShownAsItsPercentage_Exactly', () => {
    expect(percentFromFraction(0.125)).toBe('12.5%')
    expect(percentFromFraction(0.011375)).toBe('1.1375%')
    expect(percentFromFraction(0.0325)).toBe('3.25%')
    expect(percentFromFraction(1)).toBe('100%')
    expect(percentFromFraction(0)).toBe('0%')
    expect(percentFromFraction(-0.05)).toBe('-5%')
  })

  it('UX01_FixedDecimals_RoundHalfAwayFromZero_AndPad', () => {
    expect(percentFromFraction(0.5, { decimals: 2 })).toBe('50.00%')
    expect(percentFromFraction(0.123455, { decimals: 2 })).toBe('12.35%')
    expect(percentFromFraction(0.01005, { decimals: 2 })).toBe('1.01%')
    expect(percentFromFraction(-0.123455, { decimals: 2 })).toBe('-12.35%')
  })

  it('UX01_MaxDecimals_RoundAndDropTrailingZeros', () => {
    expect(percentFromFraction(0.0325, { maxDecimals: 4 })).toBe('3.25%')
    expect(percentFromFraction(0.0123456, { maxDecimals: 4 })).toBe('1.2346%')
    expect(percentFromFraction(0.1, { maxDecimals: 4 })).toBe('10%')
  })

  it('UX01_NoValue_IsNull_ForTheScreenToShowItsOwnDash', () => {
    expect(percentFromFraction(null)).toBeNull()
    expect(percentFromFraction(undefined)).toBeNull()
    expect(percentFromFraction(Number.NaN)).toBeNull()
  })
})

describe('percentFromValue', () => {
  it('UX01_APercentage_IsShownAsItIs_OrRounded', () => {
    expect(percentFromValue(12.5)).toBe('12.5%')
    expect(percentFromValue(-12.5)).toBe('-12.5%')
    expect(percentFromValue(100)).toBe('100%')
    expect(percentFromValue('7.25')).toBe('7.25%')
    expect(percentFromValue(33.35, { decimals: 1 })).toBe('33.4%')
    expect(percentFromValue(-0.04, { decimals: 1 })).toBe('0.0%')
    expect(percentFromValue(12, { decimals: 2 })).toBe('12.00%')
    expect(percentFromValue(null)).toBeNull()
    expect(percentFromValue('')).toBeNull()
  })
})

describe('cssPercent', () => {
  it('UX01_ARatio_IsAWholeCssPercentage', () => {
    expect(cssPercent(0.5)).toBe('50%')
    expect(cssPercent(1 / 3)).toBe('33%')
  })
})

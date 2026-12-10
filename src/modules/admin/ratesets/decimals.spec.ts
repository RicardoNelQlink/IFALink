import { describe, expect, it } from 'vitest'
import { fractionOf, isDecimalWithin, isIsoDate, percentOf, plain, rand } from './decimals'

describe('decimals', () => {
  it('IsDecimalWithin_FractionLimits_AcceptsZeroToOneWithSixPlaces', () => {
    expect(isDecimalWithin('0', '1', 6)).toBe(true)
    expect(isDecimalWithin('0.011375', '1', 6)).toBe(true)
    expect(isDecimalWithin('1', '1', 6)).toBe(true)
    expect(isDecimalWithin('1.000000', '1', 6)).toBe(true)
    expect(isDecimalWithin('1.000001', '1', 6)).toBe(false)
    expect(isDecimalWithin('0.0000001', '1', 6)).toBe(false)
    expect(isDecimalWithin('-0.1', '1', 6)).toBe(false)
    expect(isDecimalWithin('abc', '1', 6)).toBe(false)
    expect(isDecimalWithin('', '1', 6)).toBe(false)
  })

  it('IsDecimalWithin_MoneyAtTheColumnLimit_IsExactWithoutFloatingPoint', () => {
    expect(isDecimalWithin('9999999999999999.99', '9999999999999999.99', 2)).toBe(true)
    expect(isDecimalWithin('9999999999999999.991', '9999999999999999.99', 2)).toBe(false)
    expect(isDecimalWithin('10000000000000000', '9999999999999999.99', 2)).toBe(false)
    expect(isDecimalWithin('12.5', '9999999999999999.99', 2)).toBe(true)
    expect(isDecimalWithin('12.505', '9999999999999999.99', 2)).toBe(false)
  })

  it('Plain_Number_IsShownAsReturnedAndAnExponentIsExpanded', () => {
    expect(plain(0.011375)).toBe('0.011375')
    expect(plain(12.5)).toBe('12.5')
    expect(plain(0.0000001)).toBe('0')
    expect(plain(null)).toBe('–')
  })

  it('Rand_Amount_PadsTheCentsByText', () => {
    expect(rand(12.5)).toBe('R 12.50')
    expect(rand(1000)).toBe('R 1000.00')
    expect(rand(null)).toBe('–')
  })

  it('IsIsoDate_RealAndImpossibleDates', () => {
    expect(isIsoDate('2026-12-01')).toBe(true)
    expect(isIsoDate('2027-02-29')).toBe(false)
    expect(isIsoDate('01/12/2026')).toBe(false)
  })

  it('PercentOfAndFractionOf_MoveThePointByText_Exactly', () => {
    expect(percentOf('0.0325')).toBe('3.25')
    expect(percentOf('0.011375')).toBe('1.1375')
    expect(percentOf('1')).toBe('100')
    expect(percentOf('0')).toBe('0')
    expect(percentOf('0.000001')).toBe('0.0001')
    expect(fractionOf('3.25')).toBe('0.0325')
    expect(fractionOf('1.1375')).toBe('0.011375')
    expect(fractionOf('100')).toBe('1')
    expect(fractionOf('250')).toBe('2.5')
    expect(fractionOf('0')).toBe('0')
    expect(fractionOf('three')).toBeNull()
    expect(percentOf('-1')).toBeNull()
  })

  it('IFALink_kc12_EveryRateAndParameterTheApiAccepts_ReadsBackAsTheSameDecimal_FromAJsonNumber', () => {
    // The API's limits (CommissionReferenceValidation): a fraction from 0 to 1, a percentage to 100 and a parameter to
    // 999.999999, each with six decimal places; at most nine significant digits, well within a double's fifteen.
    for (const text of ['0.000001', '0.011375', '0.123456', '0.999999', '16.66666', '33.33333', '99.999999', '100', '999.999999', '123.456789']) {
      expect(plain(JSON.parse(text))).toBe(text)
    }
    // Only the scale is not carried: 0.30 reads 0.3, the same decimal.
    expect(plain(JSON.parse('0.30'))).toBe('0.3')
  })

  it('IFALink_kc12_AnAmountInRandAndCents_ReadsBackExactly_UpToFifteenSignificantDigits', () => {
    for (const text of ['0.01', '1750.00', '1234567.89', '9999999999999.99']) {
      expect(rand(JSON.parse(text))).toBe(`R ${text}`)
    }
  })
})

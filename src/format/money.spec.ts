import { describe, expect, it } from 'vitest'
import { moneyText, moneyValue } from './money'

describe('money', () => {
  it.each([
    ['1284.50', '1284.50'],
    ['1284.5', '1284.5'],
    ['1284', '1284'],
    ['R 1 284.50', '1284.50'],
    ['R1284.50', '1284.50'],
    ['r 1 284', '1284'],
    ['  1 284.50  ', '1284.50'],
    ['1 284.50', '1284.50'],
    ['R 1 284.50', '1284.50'],
    ['0', '0'],
  ])('ScreenAudit5_TheAmount_%s_IsRead_As_%s', (input, expected) => {
    expect(moneyText(input)).toBe(expected)
  })

  it.each([[''], ['R'], ['1,284.50'], ['1284,50'], ['1284.505'], ['-5'], ['12a'], ['R R 5'], ['.5'], ['5.']])('ScreenAudit5_TheText_%s_IsNotAnAmount', (input) => {
    expect(moneyText(input)).toBeNull()
  })

  it('ScreenAudit5_TheValue_IsTheDecimalOfTheText', () => {
    expect(moneyValue('R 1 284.50')).toBe(1284.5)
    expect(moneyValue('1,284')).toBeNull()
  })
})

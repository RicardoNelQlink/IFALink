import { describe, expect, it } from 'vitest'
import { formatCount } from './count'

describe('formatCount', () => {
  it('UI_ThousandsSeparator_IsASpace', () => {
    expect(formatCount(1114)).toBe('1 114')
    expect(formatCount(1234567)).toBe('1 234 567')
  })

  it('UI_SmallCounts_AreWrittenAsTheyAre', () => {
    expect(formatCount(0)).toBe('0')
    expect(formatCount(999)).toBe('999')
  })
})

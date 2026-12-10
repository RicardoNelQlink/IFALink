import { describe, expect, it } from 'vitest'
import { datePartMatches, hasValidChecksum, identityProblem, isMaskedIdentity, needsWarning } from './identityNumber'

const VALID = '8001015009087'

describe('identityNumber', () => {
  it('E08_AC08_SouthAfricanId_ValidChecksumAndMatchingDate_Passes', () => {
    expect(hasValidChecksum(VALID)).toBe(true)
    expect(identityProblem('SouthAfricanId', VALID, '1980-01-01', 'Identity number')).toBeNull()
  })

  it('E08_AC08_SouthAfricanId_WrongChecksum_Blocks', () => {
    expect(identityProblem('SouthAfricanId', '8001015009088', '1980-01-01', 'Identity number')).toContain('not a valid South African ID')
  })

  it.each(['800101500908', '80010150090871', '80010150090AB'])('E08_AC08_SouthAfricanId_NotThirteenDigits_Blocks_%s', (value) => {
    expect(identityProblem('SouthAfricanId', value, '', 'Identity number')).not.toBeNull()
  })

  it('E08_AC08_SouthAfricanId_DatePartDiffersFromDateOfBirth_Blocks', () => {
    expect(datePartMatches(VALID, '1980-01-02')).toBe(false)
    expect(identityProblem('SouthAfricanId', VALID, '1980-01-02', 'Identity number')).toContain('does not match the date of birth')
  })

  it('E08_AC08_SouthAfricanId_WithoutDateOfBirth_OnlyChecksumIsChecked', () => {
    expect(identityProblem('SouthAfricanId', VALID, '', 'Identity number')).toBeNull()
  })

  it('E08_AC08_Passport_PassesWithAWarningToConfirm', () => {
    expect(identityProblem('Passport', 'A1234567', '1980-01-01', 'Identity number')).toBeNull()
    expect(needsWarning('Passport', 'A1234567')).toBe(true)
    expect(needsWarning('SouthAfricanId', VALID)).toBe(false)
  })

  it('E08_AC08_ForeignNumber_WithSymbols_Blocks', () => {
    expect(identityProblem('ForeignId', 'A-1', '', 'Identity number')).not.toBeNull()
  })

  it('E09_R11_AMaskedNumber_IsNotJudged_AndNeedsNoWarning', () => {
    expect(isMaskedIdentity('*********5087')).toBe(true)
    expect(isMaskedIdentity(VALID)).toBe(false)
    expect(identityProblem('SouthAfricanId', '*********5087', '1980-01-02', 'Identity number')).toBeNull()
    expect(identityProblem('', '*********5087', '', 'Identity number')).toBeNull()
    expect(needsWarning('Passport', '****4567')).toBe(false)
  })
})

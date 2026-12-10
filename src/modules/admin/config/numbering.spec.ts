import { describe, expect, it } from 'vitest'
import { bodyOf, draftOf, fixedFormatOf, hasFixedFormat, isEditable } from './numbering'
import { MEMBERSHIP_RULE, NUMBERING_RULE, POLICY_RULE } from './fixtures'

describe('numbering body', () => {
  it('BodyOf_OrdinaryRule_SendsPrefixPaddingNextValueAndVersion', () => {
    const draft = { ...draftOf(NUMBERING_RULE), prefix: ' BX ', padding: '5', nextValue: '20' }

    expect(bodyOf(NUMBERING_RULE, draft)).toEqual({ version: 3, prefix: 'BX', padding: 5, nextValue: 20 })
  })

  it('BodyOf_EmptyPrefix_SendsNull', () => {
    expect(bodyOf(NUMBERING_RULE, { ...draftOf(NUMBERING_RULE), prefix: '' })).toMatchObject({ prefix: null })
  })

  it('BodyOf_MembershipRule_SendsOnlyTheStartingValue', () => {
    expect(bodyOf(MEMBERSHIP_RULE, { ...draftOf(MEMBERSHIP_RULE), startingValue: '250' })).toEqual({ version: 2, startingValue: 250 })
  })

  it('BodyOf_PolicyRule_SendsItsFixedFormatWithTheNextValue', () => {
    expect(bodyOf(POLICY_RULE, { ...draftOf(POLICY_RULE), prefix: 'POL', padding: '2', nextValue: '500' })).toEqual({ version: 5, prefix: null, padding: 6, nextValue: 500 })
  })

  it('BodyOf_LockedOrdinaryRule_SendsTheNewPaddingWithThePrefixAndNextValueAsTheyAre', () => {
    const locked = { ...NUMBERING_RULE, isLocked: true }

    expect(bodyOf(locked, { ...draftOf(locked), padding: '6' })).toEqual({ version: 3, prefix: 'BR', padding: 6, nextValue: 12 })
  })

  it('BodyOf_NotANumber_SendsNullSoTheApiNamesTheField', () => {
    expect(bodyOf(NUMBERING_RULE, { ...draftOf(NUMBERING_RULE), padding: 'x' })).toMatchObject({ padding: null })
  })
})

describe('numbering format', () => {
  it('FixedFormat_PolicyAndMembership_AreFixed_OtherRulesAreNot', () => {
    expect([POLICY_RULE, MEMBERSHIP_RULE, NUMBERING_RULE].map(hasFixedFormat)).toEqual([true, true, false])
  })

  it('FixedFormatOf_DescribesTheFormatTheRuleHolds', () => {
    expect(fixedFormatOf(POLICY_RULE)).toBe('6 digits, zero-padded, with no prefix')
    expect(fixedFormatOf(MEMBERSHIP_RULE)).toBe('MEM followed by at least 4 digits')
  })

  it('IsEditable_LockedRule_OnlyWhenItsFormatIsConfigurable', () => {
    expect(isEditable({ ...NUMBERING_RULE, isLocked: true })).toBe(true)
    expect(isEditable({ ...POLICY_RULE, isLocked: true })).toBe(false)
    expect(isEditable({ ...MEMBERSHIP_RULE, isLocked: true })).toBe(false)
    expect(isEditable(POLICY_RULE)).toBe(true)
  })
})

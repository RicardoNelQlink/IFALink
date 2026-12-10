import { describe, expect, it } from 'vitest'
import { FORMULA_TYPES, OUTPUTS, checkParameters, describeParameters, isComplete, parameterFields, toParameters, typesFor, unreadParameters, unsetParameters, valuesOf } from './formulaTypes'

function names(output: 'Z' | 'AC' | 'AA' | 'AD' | 'AH', type: Parameters<typeof parameterFields>[1], values: Record<string, string> = {}): string[] {
  return parameterFields(output, type, values).map((field) => field.name)
}

describe('formulaTypes', () => {
  it('TypesFor_EachOutput_OffersTheFormulaTypesTheApiAccepts', () => {
    expect(typesFor('Z')).toEqual(['PassThrough'])
    expect(typesFor('AA')).toEqual(['PercentageOfPremium', 'PremiumFactorRate', 'PassThrough'])
    expect(typesFor('AC')).toEqual(['Banded', 'ManualValue'])
    expect(typesFor('AD')).toHaveLength(6)
    expect(typesFor('AH')).toHaveLength(6)
    expect(FORMULA_TYPES.map((item) => item.label)).toEqual(['Percentage of premium', 'Premium × factor × rate', 'Term-based with threshold', 'Banded or tiered', 'Pass-through', 'Manual value'])
    expect(OUTPUTS.map((item) => item.code)).toEqual(['Z', 'AC', 'AA', 'AD', 'AH'])
  })

  it('ParameterFields_PercentageOfPremium_FollowTheChoicesMade', () => {
    expect(names('AD', 'PercentageOfPremium')).toEqual(['rateSource', 'rate', 'singleInvestmentRate'])
    expect(names('AD', 'PercentageOfPremium', { rateSource: 'lookup' })).toEqual(['rateSource', 'lookupSubtype', 'manualSubtype', 'singleInvestmentRate'])
    expect(names('AD', 'PercentageOfPremium', { rateSource: 'providerRate' })).toEqual(['rateSource', 'singleInvestmentRate'])
    // Only AH can take AD as its base, and only AH has a provider that takes a share of AD.
    expect(names('AH', 'PercentageOfPremium')).toEqual(['base', 'rateSource', 'rate', 'singleInvestmentRate', 'shareProvider'])
    expect(names('AH', 'PercentageOfPremium', { shareProvider: 'ODY' })).toContain('providerShare')
    expect(names('AH', 'PercentageOfPremium', { shareProvider: 'MetLife', providerShareSource: 'providerRate' })).not.toContain('providerShare')
  })

  it('ParameterFields_TheCapAtAaIsOfferedForAdOnly_AndZTakesTheTermOptions', () => {
    expect(names('AD', 'PremiumFactorRate')).toEqual(['factor', 'rate', 'term', 'capOutput', 'annualCap', 'multiplier'])
    expect(names('AA', 'PremiumFactorRate')).toEqual(['factor', 'rate', 'term', 'annualCap', 'multiplier'])
    expect(names('Z', 'PassThrough')).toEqual(['termMultiplier', 'termCap', 'capSource', 'defaultTerm', 'retirementAge', 'yearsToAgeFloor'])
    expect(names('AD', 'PassThrough')).toEqual([])
    expect(names('AH', 'PassThrough')).toEqual(['source'])
    expect(names('AD', 'TermThreshold')).toEqual(['rate', 'termThreshold', 'termFactor'])
    expect(names('AC', 'Banded')).toEqual(['bandBase', 'rateOn', 'lookupSubtype'])
    expect(names('AC', 'ManualValue')).toEqual(['provider'])
  })

  it('CheckParameters_ARequiredParameterMissingOrNotANumber_IsNamed_AndACompleteOneIsNot', () => {
    expect(checkParameters('AD', 'PremiumFactorRate', { rate: '3.25' })).toEqual({ factor: 'Factor is required.' })
    expect(checkParameters('AD', 'PremiumFactorRate', { factor: '11.43', rate: 'three' })['rate']).toContain('percentage from 0')
    expect(checkParameters('AD', 'PremiumFactorRate', { factor: '1000', rate: '3.25' })['factor']).toContain('number from 0 with at most 6 decimal places')
    // A rate is a percentage with at most four decimal places: six once it is sent as a fraction.
    expect(checkParameters('AD', 'PercentageOfPremium', { rate: '1.13755' })['rate']).toContain('at most 4 decimal places')
    expect(checkParameters('AD', 'PercentageOfPremium', { rate: '1.1375' })).toEqual({})
    expect(checkParameters('AC', 'Banded', {})).toEqual({ bandBase: 'Band found by is required.', rateOn: "The band's rate applies to is required." })
    expect(checkParameters('AH', 'PercentageOfPremium', { rate: '1', shareProvider: 'ODY' })).toEqual({ providerShare: 'Share of AD (%) is required.' })
    expect(checkParameters('AD', 'ManualValue', {})).toEqual({})
  })

  it('ToParameters_SendsRatesAsFractions_TextAsText_AndThePassThroughSourceTheOutputFixes', () => {
    expect(toParameters('AD', 'PremiumFactorRate', { factor: '11.43', rate: '3.25', term: 'Z', capOutput: 'AA', multiplier: '50' })).toEqual({
      parameters: { factor: 11.43, rate: 0.0325, multiplier: 0.5 },
      textParameters: { term: 'Z', capOutput: 'AA' },
    })
    expect(toParameters('Z', 'PassThrough', { capSource: 'BF', defaultTerm: '27', retirementAge: '75', yearsToAgeFloor: '10' })).toEqual({
      parameters: { defaultTerm: 27, retirementAge: 75, yearsToAgeFloor: 10 },
      textParameters: { source: 'term', capSource: 'BF' },
    })
    expect(toParameters('AA', 'PassThrough', {})).toEqual({ parameters: {}, textParameters: { source: 'AC' } })
    expect(toParameters('AD', 'PassThrough', {})).toEqual({ parameters: {}, textParameters: { source: 'AA' } })
    // What another choice would read is not sent: a rate typed before the lookup was chosen.
    expect(toParameters('AD', 'PercentageOfPremium', { rateSource: 'lookup', rate: '3', lookupSubtype: 'sanlamAdSubtype', manualSubtype: 'Other / manual AD override' })).toEqual({
      parameters: {},
      textParameters: { rateSource: 'lookup', lookupSubtype: 'sanlamAdSubtype', manualSubtype: 'Other / manual AD override' },
    })
  })

  it('ValuesOf_AnAssignmentTheApiReturned_ShowsRatesAsPercentages_AndRoundTrips', () => {
    const values = valuesOf('AH', 'PercentageOfPremium', { rate: 0.01, singleInvestmentRate: 0.01, providerShare: 0.4 }, { shareProvider: 'ODY' })

    expect(values).toEqual({ shareProvider: 'ODY', rate: '1', singleInvestmentRate: '1', providerShare: '40' })
    expect(toParameters('AH', 'PercentageOfPremium', values)).toEqual({ parameters: { rate: 0.01, singleInvestmentRate: 0.01, providerShare: 0.4 }, textParameters: { shareProvider: 'ODY' } })
    expect(valuesOf('AH', 'PremiumFactorRate', { factor: 12, rate: 0.011375 }, { term: 'Z' })).toEqual({ term: 'Z', factor: '12', rate: '1.1375' })
  })

  it('IsComplete_FollowsTheApisCheck_MissingUnreadAndDisallowedAreIncomplete', () => {
    expect(isComplete('AD', 'PremiumFactorRate', { factor: 11.43, rate: 0.0325 }, { term: 'Z', capOutput: 'AA' })).toBe(true)
    expect(isComplete('AD', 'PremiumFactorRate', { rate: 0.0325 }, { term: 'Z' })).toBe(false)
    expect(isComplete('AD', 'PercentageOfPremium', { rate: 0.01, multiplyer: 2 }, {})).toBe(false)
    expect(unreadParameters('AD', 'PercentageOfPremium', { rate: 0.01, multiplyer: 2 }, {})).toEqual(['multiplyer'])
    expect(isComplete('Z', 'ManualValue', {}, {})).toBe(false)
    expect(isComplete('Z', 'PassThrough', { retirementAge: 75, yearsToAgeFloor: 10 }, { source: 'term' })).toBe(true)
    expect(isComplete('Z', 'PassThrough', {}, {})).toBe(false)
    expect(isComplete('AH', 'ManualValue', {}, {})).toBe(true)
    expect(isComplete('AB', 'ManualValue', {}, {})).toBe(false)
    // A manual value names a provider for the fee alone: on AD and AH the parameter is not read.
    expect(names('AD', 'ManualValue')).toEqual([])
    expect(isComplete('AC', 'ManualValue', {}, { provider: 'OVA' })).toBe(true)
    expect(isComplete('AH', 'ManualValue', {}, { provider: 'OVA' })).toBe(false)
  })

  it('IsComplete_AnAssignmentHoldingAParameterWithNoValue_IsIncomplete_AndTheListNamesIt', () => {
    const numbers = { factor: 11.43, rate: 0.0325 }
    const texts = { term: 'Z', capOutput: 'AA' }

    expect(isComplete('AD', 'PremiumFactorRate', numbers, texts, [])).toBe(true)
    expect(isComplete('AD', 'PremiumFactorRate', numbers, texts, ['multiplier'])).toBe(false)
    expect(isComplete('AH', 'PercentageOfPremium', {}, { rateSource: 'lookup', lookupSubtype: 'entryType' }, ['changeDate', 'ahRate'])).toBe(false)
    expect(unsetParameters(['multiplier', 7, 'annualCap'])).toEqual(['annualCap', 'multiplier'])
    expect(unsetParameters(undefined)).toEqual([])
    expect(describeParameters('AD', 'PremiumFactorRate', numbers, texts, ['multiplier'])).toBe('Factor 11.43 · Rate (%) 3.25 · Term: Z, effective policy term · Cap: The lower of the result and AA · No value: multiplier')
  })

  it('DescribeParameters_SaysAnAssignmentInWords', () => {
    expect(describeParameters('AD', 'PremiumFactorRate', { factor: 11.43, rate: 0.0325 }, { term: 'Z', capOutput: 'AA' })).toBe('Factor 11.43 · Rate (%) 3.25 · Term: Z, effective policy term · Cap: The lower of the result and AA')
    expect(describeParameters('AD', 'PassThrough', {}, { source: 'AA' })).toBe('AD equals AA')
    expect(describeParameters('AH', 'ManualValue', {}, {})).toBe('Entered on the calculator')
    expect(describeParameters('AH', 'PercentageOfPremium', {}, { base: 'AD', rateSource: 'providerRate' })).toBe("Rate applies to: AD (estimated broker commission) · Rate from: The provider's PP rate (AG)")
    expect(describeParameters('AG', 'Unknown', {}, {})).toBe('–')
  })
})

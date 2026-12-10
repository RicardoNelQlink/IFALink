import { describe, expect, it } from 'vitest'
import { calculatorForm, calculatorInputFromForm, formatPpRate, HISTORICAL_OUTPUTS, historicalRows, type CalculatorFormState } from './commissionCalculatorApi'
import { commissionCalculator } from './fixtures'

function form(overrides: Partial<CalculatorFormState> = {}): CalculatorFormState {
  return { ...calculatorForm(commissionCalculator().inputs), ...overrides }
}

describe('commissionCalculatorApi', () => {
  it('E16_R14_ABlankForm_SendsNothingButTheVersion', () => {
    const { input, errors } = calculatorInputFromForm(form(), 3)

    expect(errors).toEqual({})
    expect(input).toEqual({
      sanlamAdSubtype: null,
      sanlamAhSubtype: null,
      cadizAhSubtype: null,
      actualRevenuePaid: null,
      finalRevenuePaid: null,
      submittedActualRevenue: null,
      lapseRevenue: null,
      manualAcOverride: null,
      manualAdOverride: null,
      manualAhOverride: null,
      overrideReason: null,
      version: 3,
    })
  })

  it('E16_R14_AmountsFromZeroInRandAndCents_AreSent_AndAnythingElseIsMarked', () => {
    const { input, errors } = calculatorInputFromForm(form({ actualRevenuePaid: '0', finalRevenuePaid: '1 250.50', submittedActualRevenue: '-1', lapseRevenue: '12.345' }), null)

    expect(input.actualRevenuePaid).toBe(0)
    expect(input.finalRevenuePaid).toBe(1250.5)
    expect(Object.keys(errors).sort()).toEqual(['lapseRevenue', 'submittedActualRevenue'])
  })

  it('E16_R06_AManualOverride_NeedsAReason_AndTheReasonIsSentOnlyWithAnOverride', () => {
    expect(calculatorInputFromForm(form({ manualAdOverride: '500' }), null).errors['overrideReason']).toEqual(['A reason is required with a manual override.'])

    const withReason = calculatorInputFromForm(form({ manualAdOverride: '500', overrideReason: '  Agreed with the provider ' }), null)
    expect(withReason.errors).toEqual({})
    expect(withReason.input.manualAdOverride).toBe(500)
    expect(withReason.input.overrideReason).toBe('Agreed with the provider')

    expect(calculatorInputFromForm(form({ overrideReason: 'No override' }), null).input.overrideReason).toBeNull()
  })

  it('E16_R06_AReasonLongerThan1000Characters_IsMarked', () => {
    const { errors } = calculatorInputFromForm(form({ manualAhOverride: '30', overrideReason: 'x'.repeat(1001) }), null)

    expect(errors['overrideReason']).toEqual(['The reason must be at most 1000 characters.'])
  })

  it('ADR0059_HistoricalRows_FollowThePanelOrder_AndACodeTheScreenDoesNotKnowIsShownLast', () => {
    const rows = historicalRows({ AP: 1.5, BE: 51, AA: 10, Q9: 7, AG: 0.2 })

    expect(rows.map((row) => row.code)).toEqual(['BE', 'AG', 'AA', 'AP', 'Q9'])
    expect(rows.map((row) => row.kind)).toEqual(['whole', 'rate', 'money', 'percent', 'other'])
    expect(rows[4]?.label).toBe('Q9')
  })

  it('ADR0059_HistoricalOutputs_CoverEveryCodeTheImportAccepts', () => {
    // The codes of HistoricalOutputCodes.All in the API (BE, BF, Z, AG and the rounded codes).
    expect(HISTORICAL_OUTPUTS.map((row) => row.code).sort()).toEqual(
      ['AA', 'AB', 'AC', 'AD', 'AG', 'AH', 'AI', 'AJ', 'AL', 'AM', 'AN', 'AO', 'AP', 'AX', 'BE', 'BF', 'Z'],
    )
  })
})

describe('formatPpRate', () => {
  it('UX01_ThePpRate_IsAFractionFromTheApi_ShownAsAPercentage', () => {
    expect(formatPpRate(0.125)).toBe('12.5%')
    expect(formatPpRate(0.011375)).toBe('1.1375%')
    expect(formatPpRate(0.0325)).toBe('3.25%')
    expect(formatPpRate(0)).toBe('0%')
  })
})

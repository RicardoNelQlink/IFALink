import { describe, expect, it } from 'vitest'
import { emptyFields, fieldsOf, formatPolicyId } from './policiesApi'
import { fieldsFromForm, formStateOf, percentText, sectionsOf } from './policyForm'
import { policyView, SANLAM_AND_FMI } from './fixtures'

describe('policyForm', () => {
  it('E03_AC08_TheThreePremiums_AreSentAsEntered_WithNoConversion', () => {
    const state = { ...formStateOf(emptyFields()), monthlyPremium: '1284.50', annualPremium: '15414.00', singleInvestmentAmount: '20000' }

    const { fields, errors } = fieldsFromForm(state, emptyFields(), [])

    expect(errors).toEqual({})
    expect([fields.monthlyPremium, fields.annualPremium, fields.singleInvestmentAmount]).toEqual([1284.5, 15414, 20000])
  })

  it('E03_R07_APremiumThatIsNotAnAmount_IsMarkedBeforeSending', () => {
    const state = { ...formStateOf(emptyFields()), monthlyPremium: '12.345', annualPremium: '-1' }

    const { errors } = fieldsFromForm(state, emptyFields(), [])

    expect(Object.keys(errors).sort()).toEqual(['annualPremium', 'monthlyPremium'])
  })

  it('E03_AC21_Escalation_IsSentOnlyForAProviderWithTheSection', () => {
    const state = { ...formStateOf(emptyFields()), escalationPct: '5' }

    expect(fieldsFromForm(state, emptyFields(), [...SANLAM_AND_FMI]).fields.escalationPct).toBe(0.05)
    expect(fieldsFromForm(state, emptyFields(), []).fields.escalationPct).toBeNull()
  })

  it('E03_R04_PercentagesAreEnteredAsPercentages_AndSentAsFractions', () => {
    expect(percentText(0.0325)).toBe('3.25')
    const state = { ...formStateOf(emptyFields()), commissionPctTakenByBroker: '3.25' }

    expect(fieldsFromForm(state, emptyFields(), []).fields.commissionPctTakenByBroker).toBe(0.0325)
  })

  it('E03_R04_ASavedPolicy_RoundTripsThroughTheForm_KeepingTheFieldsTheFormDoesNotShow', () => {
    const view = policyView({ sumAssured: 500000, commissionSubtypeSanlamAd: 'Standard', isSubmitted: true, groupSchemeId: 'gs1' })
    const base = fieldsOf(view)

    const { fields, errors } = fieldsFromForm(formStateOf(base), base, view.captureFields)

    expect(errors).toEqual({})
    expect(fields).toEqual(base)
  })

  it('E03_R13_AnNtuReason_IsSentOnlyWithNotTakenUp', () => {
    const state = { ...formStateOf(emptyFields()), status: 'Accepted', ntuReasonCategory: 'Other', ntuReasonText: 'Left over' }

    const { fields } = fieldsFromForm(state, emptyFields(), [])

    expect([fields.ntuReasonCategory, fields.ntuReasonText]).toEqual([null, null])
  })

  it('E03_R19_TheCaptureFields_AreGroupedUnderTheirSectionHeadings', () => {
    expect(sectionsOf([...SANLAM_AND_FMI]).map((section) => section.heading)).toEqual(['Sanlam and FMI'])
  })

  it.each(['0', '100', '15 yrs', '-5', '2.5'])('E03_AC13_APolicyTermOf_%s_IsRefusedBeforeSending', (term) => {
    const state = { ...formStateOf(emptyFields()), policyTermYears: term }

    const { fields, errors } = fieldsFromForm(state, emptyFields(), [])

    expect(errors['policyTermYears']).toEqual(['Policy term must be a whole number of years from 1 to 99.'])
    expect(fields.policyTermYears).toBeNull()
  })

  it.each([['1', 1], ['99', 99], ['15', 15]])('E03_AC13_APolicyTermOf_%s_IsAccepted', (term, years) => {
    const state = { ...formStateOf(emptyFields()), policyTermYears: term }

    const { fields, errors } = fieldsFromForm(state, emptyFields(), [])

    expect(errors).toEqual({})
    expect(fields.policyTermYears).toBe(years)
  })

  it('E02_AC16_APolicyIdNumber_IsShownZeroPaddedToSixDigits', () => {
    expect(formatPolicyId(123)).toBe('000123')
    expect(formatPolicyId(1234567)).toBe('1234567')
  })
})

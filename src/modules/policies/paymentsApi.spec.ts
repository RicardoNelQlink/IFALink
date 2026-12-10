import { describe, expect, it } from 'vitest'
import { emptyPaymentForm, paymentInputFromForm, todayText } from './paymentsApi'

const TODAY = '2026-11-01'

function form(overrides: Partial<ReturnType<typeof emptyPaymentForm>> = {}, status: string | null = 'Accepted') {
  return { ...emptyPaymentForm(status), ...overrides }
}

describe('paymentInputFromForm', () => {
  it('E03_AC23_AnEmptyForm_IsValid_AndSendsNothing', () => {
    const { input, errors } = paymentInputFromForm(form(), 'Accepted', TODAY)

    expect(errors).toEqual({})
    expect(input).toEqual({
      paymentAmount: null,
      paymentDate: null,
      paymentStatus: null,
      policyStatus: null,
      ntuReasonCategory: null,
      ntuReasonText: null,
      comment: null,
      lapseAmount: null,
      lapseDate: null,
    })
  })

  it.each(['0', '0.00', '-5', '12.345', 'abc'])('E03_AC23_PaymentAmount_%s_IsRefused', (amount) => {
    expect(paymentInputFromForm(form({ paymentAmount: amount }), 'Accepted', TODAY).errors['paymentAmount']).toBeDefined()
  })

  it('E03_AC23_AValidAmountAndDate_AreSent', () => {
    const { input, errors } = paymentInputFromForm(form({ paymentAmount: '1284.50', paymentDate: TODAY, paymentStatus: 'Query', comment: ' Chased ' }), 'Accepted', TODAY)

    expect(errors).toEqual({})
    expect(input).toMatchObject({ paymentAmount: 1284.5, paymentDate: TODAY, paymentStatus: 'Query', comment: 'Chased' })
  })

  it('ScreenAudit5_AnAmountWrittenAsTheScreensShowIt_IsSentAsTheDecimal', () => {
    const { input, errors } = paymentInputFromForm(form({ paymentAmount: 'R 1 284.50', policyStatus: 'Lapse', lapseAmount: 'R 15 414', lapseDate: TODAY }), 'Accepted', TODAY)

    expect(errors).toEqual({})
    expect(input).toMatchObject({ paymentAmount: 1284.5, lapseAmount: 15414 })
    expect(paymentInputFromForm(form({ paymentAmount: '1,284.50' }), 'Accepted', TODAY).errors['paymentAmount']).toEqual(['Payment amount must be an amount in rand greater than 0, with at most two decimal places, such as R 1 284.50.'])
  })

  it('E03_AC14_APaymentDateAfterToday_IsRefused', () => {
    expect(paymentInputFromForm(form({ paymentDate: '2026-11-02' }), 'Accepted', TODAY).errors['paymentDate']).toBeDefined()
    expect(paymentInputFromForm(form({ paymentDate: 'tomorrow' }), 'Accepted', TODAY).errors['paymentDate']).toBeDefined()
  })

  it('E03_AC09_LapseNeedsBothLapseFields_AndSendsThem', () => {
    const missing = paymentInputFromForm(form({ policyStatus: 'Lapse' }), 'Accepted', TODAY)
    expect(Object.keys(missing.errors).sort()).toEqual(['lapseAmount', 'lapseDate'])

    const { input, errors } = paymentInputFromForm(form({ policyStatus: 'Lapse', lapseAmount: '40', lapseDate: '2026-10-30' }), 'Accepted', TODAY)
    expect(errors).toEqual({})
    expect(input).toMatchObject({ policyStatus: 'Lapse', lapseAmount: 40, lapseDate: '2026-10-30' })
  })

  it('E03_AC14_LapseFieldsAreNotSentWhileTheStatusIsNotLapse', () => {
    const { input, errors } = paymentInputFromForm(form({ lapseAmount: '40', lapseDate: '2026-10-30' }), 'Accepted', TODAY)

    expect(errors).toEqual({})
    expect(input.lapseAmount).toBeNull()
    expect(input.lapseDate).toBeNull()
  })

  it('E03_AC09_APolicyAlreadyInLapse_KeepsItsStatusButStillNeedsTheLapseFields', () => {
    const { input, errors } = paymentInputFromForm(form({ policyStatus: 'Lapse' }, 'Lapse'), 'Lapse', TODAY)

    expect(Object.keys(errors).sort()).toEqual(['lapseAmount', 'lapseDate'])
    expect(input.policyStatus).toBeNull()
  })

  it('E03_AC10_NotTakenUp_NeedsAReasonCategory_AndTextForOther', () => {
    expect(paymentInputFromForm(form({ policyStatus: 'NotTakenUp' }, 'Outstanding'), 'Outstanding', TODAY).errors['ntuReasonCategory']).toBeDefined()
    expect(paymentInputFromForm(form({ policyStatus: 'NotTakenUp', ntuReasonCategory: 'Other' }, 'Outstanding'), 'Outstanding', TODAY).errors['ntuReasonText']).toBeDefined()

    const { input, errors } = paymentInputFromForm(form({ policyStatus: 'NotTakenUp', ntuReasonCategory: 'Other', ntuReasonText: ' Changed mind ' }, 'Outstanding'), 'Outstanding', TODAY)
    expect(errors).toEqual({})
    expect(input).toMatchObject({ policyStatus: 'NotTakenUp', ntuReasonCategory: 'Other', ntuReasonText: 'Changed mind' })
  })

  it('E03_AC19_ASelectedStatus_IsSentOnlyWhenItDiffersFromTheCurrentOne', () => {
    expect(paymentInputFromForm(form({ policyStatus: 'Cancelled' }), 'Accepted', TODAY).input.policyStatus).toBe('Cancelled')
    expect(paymentInputFromForm(form({ policyStatus: 'Accepted' }), 'Accepted', TODAY).input.policyStatus).toBeNull()
  })

  it('TodayText_IsTheTenantsDateAsYyyyMmDd', () => {
    expect(todayText(new Date('2026-01-04T22:30:00Z'))).toBe('2026-01-05')
    expect(todayText(new Date('2026-01-04T21:30:00Z'))).toBe('2026-01-04')
  })
})

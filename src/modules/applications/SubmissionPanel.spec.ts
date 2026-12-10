import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ApiError } from '../../api/client'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { installFakeApi, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import SubmissionPanel from './SubmissionPanel.vue'
import type { ApplicationCaptureView, CaptureField, SubmissionStep } from './applicationApi'
import { applicationView, baseFields, CASE_ID, increaseView, submissionStep } from './fixtures'

const SUBMISSION = `/api/cases/${CASE_ID}/submission`
const mounted: VueWrapper[] = []

function withValues(fields: CaptureField[], values: Record<string, CaptureField['value']>): CaptureField[] {
  return fields.map((item) => (item.code in values ? { ...item, value: values[item.code] ?? null } : item))
}

function submittedView(step: Partial<SubmissionStep> = {}, values: Record<string, CaptureField['value']> = {}): ApplicationCaptureView {
  return applicationView({
    version: 6,
    submission: submissionStep({ version: 2, ...step }),
    fields: withValues(baseFields(), { dateOfCommencement: '2027-02-01', ...values }),
  })
}

function refusal(status: number, code: string, title: string, problemBody: Record<string, unknown> = {}, fieldErrors: Record<string, string[]> = {}): ApiError {
  return new ApiError({ status, code, title, correlationId: 'corr-0001', fieldErrors, problem: { code, ...problemBody } })
}

function open(view: ApplicationCaptureView, canEdit = true): VueWrapper {
  seedSession(sampleMe({ permissions: ['content.view', 'case.update'] }))
  const wrapper = mount(SubmissionPanel, { props: { caseId: CASE_ID, view, canEdit }, attachTo: document.body })
  mounted.push(wrapper)
  return wrapper
}

function control(wrapper: VueWrapper, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for')
  return wrapper.get(`#${id ?? 'missing'}`)
}

async function fill(wrapper: VueWrapper, label: string, value: string): Promise<void> {
  await control(wrapper, label).setValue(value)
}

async function record(wrapper: VueWrapper): Promise<void> {
  await wrapper.get('form[aria-label="Submission to the provider"]').trigger('submit')
  await flushPromises()
}

function sent(fake: FakeApi): unknown[] {
  return fake.put.mock.calls.filter((call) => call[0] === SUBMISSION).map((call) => call[1])
}

describe('SubmissionPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('Frame41_Outcome_OffersAcceptedAndNotTakenUp_WithItsHelpText', () => {
    installFakeApi(() => ({}))
    const wrapper = open(submittedView())

    const outcome = wrapper.get('[data-testid="submission-outcome"]')
    expect(outcome.get('legend').text()).toBe('Outcome')
    const radios = outcome.findAll('input[type="radio"]')
    expect(radios.map((item) => (item.element as HTMLInputElement).value)).toEqual(['Accepted', 'NotTakenUp'])
    expect((radios[0]?.element as HTMLInputElement).checked).toBe(true)
    expect(outcome.text()).toContain('Outcome Accepted needs the policy number and date accepted; Not Taken Up needs an NTU category and no policy number.')
    expect(outcome.find('select').exists()).toBe(false)
  })

  it('Frame41b_Outcome_NotTakenUp_AsksForTheCategory_AndTheReasonForOther_ThenClosesAsNtu', async () => {
    installFakeApi(() => ({}))
    const wrapper = open(submittedView())

    await wrapper.get('input[type="radio"][value="NotTakenUp"]').setValue(true)
    const close = () => wrapper.findAll('button').find((item) => item.text() === 'Close as NTU')
    expect(close()?.attributes('disabled')).toBeDefined()

    await fill(wrapper, 'NTU category', 'Other')
    expect(close()?.attributes('disabled')).toBeDefined()
    await fill(wrapper, 'Reason for NTU Other', 'Client chose another provider')
    expect(close()?.attributes('disabled')).toBeUndefined()

    await close()?.trigger('click')
    expect(wrapper.emitted('closeAsNtu')).toEqual([['Other', 'Client chose another provider']])
  })

  it('Frame41b_Outcome_NotTakenUp_WithACategoryOtherThanOther_SendsNoReason', async () => {
    installFakeApi(() => ({}))
    const wrapper = open(submittedView())

    await wrapper.get('input[type="radio"][value="NotTakenUp"]').setValue(true)
    await fill(wrapper, 'NTU category', 'Declined')
    expect(wrapper.findAll('label').some((item) => item.text().startsWith('Reason for NTU Other'))).toBe(false)
    await wrapper.findAll('button').find((item) => item.text() === 'Close as NTU')?.trigger('click')

    expect(wrapper.emitted('closeAsNtu')).toEqual([['Declined', null]])
  })

  it('Frame41_Outcome_IsNotOfferedWithoutTheRightToEdit', () => {
    installFakeApi(() => ({}))
    const wrapper = open(submittedView(), false)

    expect(wrapper.find('[data-testid="submission-outcome"]').exists()).toBe(false)
  })

  it('E06_R14_TheMa_RecordsTheDateSentAndTheChecklistOfDocumentsSent', async () => {
    const view = submittedView()
    const recorded = submittedView({ status: 'Submitted', submittedAt: '2027-01-10T08:00:00Z', checklist: ['Signed application form', 'Copy of ID'], version: 3 }, { dateSubmitted: '2027-01-10' })
    const fake = installFakeApi(() => recorded)
    const wrapper = open(view)

    await fill(wrapper, 'Date submitted', '2027-01-10')
    // A date sent moves the step to Submitted.
    expect((control(wrapper, 'Submission status').element as HTMLSelectElement).value).toBe('Submitted')
    await fill(wrapper, 'Documents sent', 'Signed application form\n  Copy of ID \n\n')
    await record(wrapper)

    expect(sent(fake)).toEqual([{
      status: 'Submitted',
      checklist: ['Signed application form', 'Copy of ID'],
      providerReference: null,
      dateSubmitted: '2027-01-10',
      dateAccepted: null,
      dateOfCommencement: '2027-02-01',
      policyNumber: null,
      version: 6,
      submissionVersion: 2,
    }])
    expect(wrapper.emitted('recorded')?.[0]).toEqual([recorded])
    expect(wrapper.text()).toContain('The submission is recorded.')
  })

  it('E06_R15_TheProvidersResponse_TheReferenceDateAcceptedAndPolicyNumber_AreRecorded_AndTheCaseCanThenBeCompleted', async () => {
    const view = submittedView({ status: 'Submitted', submittedAt: '2027-01-10T08:00:00Z', checklist: ['Quote'] }, { dateSubmitted: '2027-01-10' })
    const fake = installFakeApi(() => view)
    const wrapper = open(view)
    expect(wrapper.text()).toContain('The case can be completed once the policy number and date accepted are recorded.')

    await fill(wrapper, 'Provider reference', 'HOL-CASE-55102')
    await fill(wrapper, 'Date accepted', '2027-01-20')
    expect((control(wrapper, 'Submission status').element as HTMLSelectElement).value).toBe('Acknowledged')
    await fill(wrapper, 'Policy number', 'HL7788123')
    await record(wrapper)

    expect(sent(fake)[0]).toMatchObject({ status: 'Acknowledged', providerReference: 'HOL-CASE-55102', dateAccepted: '2027-01-20', policyNumber: 'HL7788123', checklist: ['Quote'] })

    await wrapper.setProps({ view: submittedView({ status: 'Acknowledged', version: 3 }, { dateSubmitted: '2027-01-10', dateAccepted: '2027-01-20', policyNumber: 'HL7788123' }) })
    expect(wrapper.text()).toContain('Complete the case to set the policy Accepted.')
  })

  it('E06_R14_TheStatus_MovesForwardOnly', () => {
    installFakeApi(() => undefined)
    const wrapper = open(submittedView({ status: 'Submitted' }, { dateSubmitted: '2027-01-10' }))

    const options = control(wrapper, 'Submission status').findAll('option').map((item) => item.attributes('value'))
    expect(options).toEqual(['Submitted', 'Acknowledged'])
  })

  it('E03_R08_APolicyNumberAnotherPolicyHolds_IsConfirmedWithAReason_AndSentAgain', async () => {
    let first = true
    const fake = installFakeApi((_path, body) => {
      if (first) {
        first = false
        throw refusal(409, 'policy.duplicate-warning', 'Confirm the duplicate warning with a reason to save.', {
          warning: { rule: 'r', message: 'Another active policy has this number.', candidateFingerprint: 'fp-1', candidates: [] },
        })
      }
      expect(body).toMatchObject({ duplicateConfirmation: { reason: 'Number confirmed with the provider.', candidateFingerprint: 'fp-1' } })
      return submittedView()
    })
    const wrapper = open(submittedView({ status: 'Acknowledged' }, { dateSubmitted: '2027-01-10', dateAccepted: '2027-01-20' }))

    await fill(wrapper, 'Policy number', 'SP123')
    await record(wrapper)
    expect(document.body.textContent).toContain('Another active policy has this number.')
    const reason = document.body.querySelector<HTMLTextAreaElement | HTMLInputElement>('dialog textarea, dialog input')
    if (reason === null) {
      throw new Error('No reason input')
    }
    reason.value = 'Number confirmed with the provider.'
    reason.dispatchEvent(new Event('input'))
    await flushPromises()
    Array.from(document.body.querySelectorAll('button')).find((item) => item.textContent.trim() === 'Save anyway')?.click()
    await flushPromises()

    expect(sent(fake)).toHaveLength(2)
    expect(wrapper.text()).toContain('The submission is recorded.')
  })

  it('E06_R14_TheApisFieldErrors_AreShownAgainstTheirFields', async () => {
    installFakeApi(() => {
      throw refusal(400, 'validation.failed', 'The request is not valid.', {}, { dateAccepted: ['Date accepted cannot be before date submitted.'] })
    })
    const wrapper = open(submittedView({ status: 'Submitted' }, { dateSubmitted: '2027-01-10' }))

    await fill(wrapper, 'Date accepted', '2027-01-05')
    await record(wrapper)

    expect(wrapper.text()).toContain('Date accepted cannot be before date submitted.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-dateAccepted"]').text()).toBe('Date accepted cannot be before date submitted.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('E06_R14_AChecklistNamingADocumentTwice_IsRefusedBeforeSending', async () => {
    const fake = installFakeApi(() => submittedView())
    const wrapper = open(submittedView())

    await fill(wrapper, 'Documents sent', 'Quote\nquote')
    await record(wrapper)

    expect(sent(fake)).toHaveLength(0)
    expect(wrapper.text()).toContain('"quote" is listed more than once.')
    expect(wrapper.get('.error-summary a[href="#field-checklist"]').text()).toContain('"quote" is listed more than once.')
  })

  it('E06_R12_OnAnIncreaseCase_ThePolicysDatesAndNumber_AreShownButNotSent', async () => {
    const view = increaseView({ id: 'i1', version: 9, capturedAt: '2027-02-20T09:00:00Z' }, { version: 4, submission: submissionStep({ version: 2 }) })
    const fake = installFakeApi(() => view)
    const wrapper = open(view)

    expect(wrapper.findAll('label').some((item) => item.text().startsWith('Date submitted'))).toBe(false)
    expect(wrapper.text()).toContain('SAN123')
    await control(wrapper, 'Submission status').setValue('Submitted')
    await fill(wrapper, 'Documents sent', 'Increase request')
    await record(wrapper)

    expect(sent(fake)).toEqual([{ status: 'Submitted', checklist: ['Increase request'], providerReference: null, version: 4, submissionVersion: 2 }])
  })

  it('WithoutCaseUpdateOrOnAClosedCase_ThePanelIsReadOnly', () => {
    installFakeApi(() => undefined)
    const wrapper = open(submittedView({ status: 'Submitted', checklist: ['Quote'] }, { dateSubmitted: '2027-01-10' }), false)

    expect(wrapper.find('button[type="submit"]').exists()).toBe(false)
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
    expect((control(wrapper, 'Documents sent').element as HTMLTextAreaElement).value).toBe('Quote')
  })

  it('IFALink_kd7_SubmissionPanel_UnsavedChange_IsReportedUntilTheRecordedViewArrives', async () => {
    const view = submittedView()
    const recorded = submittedView({ status: 'Submitted', submittedAt: '2027-01-10T08:00:00Z', version: 3 }, { dateSubmitted: '2027-01-10' })
    installFakeApi(() => recorded)
    const wrapper = open(view)
    expect(hasUnsavedChanges()).toBe(false)

    await fill(wrapper, 'Date submitted', '2027-01-10')
    expect(hasUnsavedChanges()).toBe(true)
    await record(wrapper)
    await wrapper.setProps({ view: recorded })
    expect(hasUnsavedChanges()).toBe(false)

    await fill(wrapper, 'Provider reference', 'HC-1')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd7_SubmissionPanel_WithoutTheRightToEdit_NeverReportsUnsavedChanges', () => {
    open(submittedView(), false)

    expect(hasUnsavedChanges()).toBe(false)
  })
})

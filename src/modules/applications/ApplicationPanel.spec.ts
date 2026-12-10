import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import type { ScreenValidationRule } from '../validation/screenRules'
import ApplicationPanel from './ApplicationPanel.vue'
import type { ApplicationCaptureView, CaptureField, ExtractionView } from './applicationApi'
import { applicationView, baseFields, CASE_ID, extractionView, increaseView, submissionStep, summaryOf, withProviderSection } from './fixtures'

const mounted: VueWrapper[] = []
const APPLICATION = `/api/cases/${CASE_ID}/application`

interface World {
  view: ApplicationCaptureView
  extraction: ExtractionView | null
  rules?: ScreenValidationRule[]
  onPut?: (body: Record<string, unknown>) => unknown
  onPost?: (path: string, body: unknown) => unknown
}

function install(world: World): FakeApi {
  return installFakeApi((path, body) => {
    if (path.startsWith('/api/lookups/')) {
      return { items: [], nextCursor: null }
    }
    if (path.startsWith('/api/validation-rules')) {
      return { screenCode: 'NB-STD', items: world.rules ?? [] }
    }
    if (body === undefined) {
      if (path === `${APPLICATION}/extraction`) {
        return { caseId: CASE_ID, extraction: world.extraction }
      }
      if (path === APPLICATION) {
        return world.view
      }
      throw problem(404, 'case.not-found', 'The case was not found.')
    }
    if (path === APPLICATION) {
      return world.onPut === undefined ? { ...world.view, version: world.view.version + 1 } : world.onPut(body as Record<string, unknown>)
    }
    return world.onPost?.(path, body) ?? world.view
  })
}

async function open(permissions: string[] = ['content.view', 'case.update']) {
  seedSession(sampleMe({ permissions }))
  const wrapper = mount(ApplicationPanel, { props: { caseId: CASE_ID }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function control(wrapper: VueWrapper, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for')
  return wrapper.get(`#${id ?? 'missing'}`)
}

function button(wrapper: VueWrapper | Document, text: string): HTMLButtonElement {
  const root: ParentNode = wrapper instanceof Document ? document.body : (wrapper.element as Element)
  const found = Array.from(root.querySelectorAll('button')).find((item) => item.textContent.trim() === text)
  if (found === undefined) {
    throw new Error(`No button "${text}"`)
  }
  return found
}

async function click(wrapper: VueWrapper | Document, text: string): Promise<void> {
  button(wrapper, text).click()
  await flushPromises()
}

async function typeInto(element: Element | null | undefined, value: string): Promise<void> {
  if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) {
    throw new Error('No input to type into')
  }
  element.value = value
  element.dispatchEvent(new Event('input'))
  await flushPromises()
}

function dialogInputs(): HTMLInputElement[] {
  return Array.from(document.body.querySelectorAll<HTMLInputElement>('dialog input, dialog textarea'))
}

function refusal(status: number, code: string, title: string, problemBody: Record<string, unknown> = {}, fieldErrors: Record<string, string[]> = {}): ApiError {
  return new ApiError({ status, code, title, correlationId: 'corr-0001', fieldErrors, problem: { code, ...problemBody } })
}

function flagged(): CaptureField[] {
  return baseFields().map((item) => {
    if (item.code === 'policyNumber') {
      return { ...item, extractionStatus: 'NotFound', extractionMessage: 'No value was found for this field.' }
    }
    if (item.code === 'dateOfCommencement') {
      return { ...item, extractionStatus: 'Invalid', extractionMessage: 'The date is not valid.', extractedValue: '31/02/2026' }
    }
    if (item.code === 'policyTermYears') {
      return { ...item, value: 20, source: 'Extracted', extractionStatus: 'Extracted' }
    }
    return item
  })
}

describe('ApplicationPanel', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.useRealTimers()
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E06_R09_TheFields_AreShownInTheApisOrder_WithTheirRequirement', async () => {
    install({ view: applicationView(), extraction: null })
    const wrapper = await open()

    const labels = wrapper.findAll('.capture-field').map((item) => item.attributes('data-field'))
    expect(labels).toEqual(baseFields().map((item) => item.code))
    expect(wrapper.text()).toContain('Policy 000065')
    expect(control(wrapper, 'Monthly premium').element).toBeInstanceOf(HTMLInputElement)
    expect(wrapper.get('[data-field="monthlyPremium"] .form-field__required').text()).toContain('required')
    expect(wrapper.get('[data-field="dateSubmitted"]').text()).toContain('Required when Submitted is Yes.')
    expect(wrapper.get('[data-field="comments"]').text()).toContain('Optional')
    expect(wrapper.get('[data-field="policyId"]').text()).toContain('000065')
    expect(wrapper.find('[data-field="policyId"] input').exists()).toBe(false)
  })

  it('E06_R09_TheProviderSection_IsShownOnlyWhenTheApiSendsIt_AfterTheLumpSum', async () => {
    install({ view: applicationView({ fields: withProviderSection(baseFields()) }), extraction: null })
    const wrapper = await open()

    expect(wrapper.findAll('legend').map((item) => item.text())).toContain('Sanlam and FMI')
    const codes = wrapper.findAll('.capture-field').map((item) => item.attributes('data-field'))
    expect(codes.indexOf('escalationPct')).toBe(codes.indexOf('sumAssured') + 1)
    expect((control(wrapper, 'Escalation %').element as HTMLInputElement).value).toBe('5')
  })

  it('E06_R09_WithoutTheSection_NoSanlamHeadingIsShown', async () => {
    install({ view: applicationView(), extraction: null })
    const wrapper = await open()

    expect(wrapper.findAll('legend').map((item) => item.text())).not.toContain('Sanlam and FMI')
    expect(wrapper.text()).not.toContain('Escalation')
  })

  it('E06_R06_FieldsNotFoundOrInvalid_AreFlaggedWithTheReason', async () => {
    install({ view: applicationView({ fields: flagged(), extraction: summaryOf(extractionView()) }), extraction: extractionView() })
    const wrapper = await open()

    expect(wrapper.get('[data-field="policyNumber"]').text()).toContain('Needs attention: not found on the form. No value was found for this field.')
    const invalid = wrapper.get('[data-field="dateOfCommencement"]').text()
    expect(invalid).toContain('Needs attention: The date is not valid.')
    expect(invalid).toContain('31/02/2026')
    expect(wrapper.get('[data-field="policyTermYears"]').text()).toContain('Read from the form')
    expect(wrapper.get('[data-field="policyTermYears"]').classes()).not.toContain('capture-field--flagged')
    expect(wrapper.get('[data-field="policyNumber"]').classes()).toContain('capture-field--flagged')
  })

  it('E06_R06_AFieldTheTemplateDoesNotMap_IsFlaggedManual', async () => {
    const fields = baseFields().map((item) => (item.code === 'comments' ? ({ ...item, extractionStatus: 'Manual' as const }) : item))
    install({ view: applicationView({ fields }), extraction: null })
    const wrapper = await open()

    expect(wrapper.get('[data-field="comments"]').text()).toContain('this field is not on the form. Capture it manually.')
  })

  it('E06_R10_SaveDraft_SendsEveryFieldWithTheVersion_PercentagesAsFractions', async () => {
    const fake = install({ view: applicationView({ fields: withProviderSection(baseFields()) }), extraction: null })
    const wrapper = await open()

    await control(wrapper, 'Monthly premium').setValue('1284.50')
    await control(wrapper, 'Policy term').setValue('20')
    await control(wrapper, '% Commission').setValue('4.5')
    await control(wrapper, 'Policy status').setValue('Accepted')
    await control(wrapper, 'Date of commencement').setValue('2026-12-01')
    await control(wrapper, 'Trust/Company').setValue('false')
    await click(wrapper, 'Save draft')

    const [path, body] = fake.put.mock.calls[0] ?? []
    expect(path).toBe(APPLICATION)
    expect(body).toMatchObject({
      monthlyPremium: 1284.5,
      policyTermYears: 20,
      commissionPctTakenByBroker: 0.045,
      escalationPct: 0.05,
      status: 'Accepted',
      dateOfCommencement: '2026-12-01',
      isTrustOrCompanyOwned: false,
      isSubmitted: false,
      brokerId: expect.any(String),
      branchId: null,
      comments: null,
      version: 3,
    })
    const sent = Object.keys(body as Record<string, unknown>)
    for (const code of baseFields().filter((item) => !item.isReadOnly).map((item) => item.code)) {
      expect(sent).toContain(code)
    }
    expect(sent).not.toContain('policyId')
    expect(wrapper.text()).toContain('The draft is saved.')
  })

  it('E06_R10_AnInvalidEntry_IsRefusedInTheBrowser_AndNothingIsSent', async () => {
    const fake = install({ view: applicationView(), extraction: null })
    const wrapper = await open()

    await control(wrapper, 'Policy term').setValue('twenty')
    await click(wrapper, 'Save draft')

    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.get('[data-field="policyTermYears"]').text()).toContain('must be a whole number')
    expect(wrapper.get('.error-summary a[href="#field-policyTermYears"]').text()).toContain('must be a whole number')
  })

  it('E06_R10_TheApisFieldErrors_ShowBesideTheirFields', async () => {
    install({
      view: applicationView(),
      extraction: null,
      onPut: () => {
        throw problem(400, 'validation.failed', 'The request is not valid.', { policyNumber: ['The policy number is not valid.'], status: ['Upgrade is not offered.'] })
      },
    })
    const wrapper = await open()

    await click(wrapper, 'Save draft')

    expect(wrapper.get('[data-field="policyNumber"]').text()).toContain('The policy number is not valid.')
    expect(wrapper.get('[data-field="status"]').text()).toContain('Upgrade is not offered.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-policyNumber"]').text()).toBe('The policy number is not valid.')
    expect(summary.get('a[href="#field-status"]').text()).toBe('Upgrade is not offered.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('E06_R10_AStaleVersion_OffersToReloadTheApplication', async () => {
    const world: World = {
      view: applicationView(),
      extraction: null,
      onPut: () => {
        throw refusal(409, 'concurrency.stale', 'The policy changed since it was read.')
      },
    }
    const fake = install(world)
    const wrapper = await open()

    await click(wrapper, 'Save draft')
    expect(wrapper.text()).toContain('The application changed since you opened it.')
    const reads = fake.get.mock.calls.length
    await click(wrapper, 'Reload application')
    expect(fake.get.mock.calls.length).toBeGreaterThan(reads)
    expect(wrapper.text()).not.toContain('The application changed since you opened it.')
  })

  it('E06_AC04_SubmitWithoutConfirming_IsRefused_AndAfterConfirmingTheSubmissionSucceeds', async () => {
    const extracted = extractionView()
    const world: World = { view: applicationView({ extraction: summaryOf(extracted) }), extraction: extracted }
    let confirmed = false
    world.onPost = (path) => {
      if (path === `${APPLICATION}/confirm`) {
        confirmed = true
        world.extraction = extractionView({ isConfirmed: true, confirmedAt: '2026-11-03T09:30:00Z', confirmedByName: 'Grace Example', confirmedByUserId: 'u1', version: 3 })
        return world.extraction
      }
      if (path === `${APPLICATION}/submit`) {
        if (!confirmed) {
          throw refusal(409, 'application.extraction-not-confirmed', 'Review and confirm the extracted information before submitting.')
        }
        return { ...world.view, version: 5, submission: submissionStep() }
      }
      return world.view
    }
    const fake = install(world)
    const wrapper = await open()

    expect(wrapper.text()).toContain('The application cannot be submitted until you do.')
    await click(wrapper, 'Submit application')
    expect(wrapper.text()).toContain('Review and confirm the extracted information before submitting.')
    expect(wrapper.text()).toContain('Use Confirm extracted values above.')
    expect(wrapper.text()).not.toContain('The application is submitted.')

    await click(wrapper, 'Confirm extracted values')
    const confirm = fake.post.mock.calls.find((call) => call[0] === `${APPLICATION}/confirm`)
    expect(confirm?.[1]).toEqual({ extractionId: extracted.id, version: 2 })
    expect(wrapper.text()).toContain('confirmed by Grace Example')

    await click(wrapper, 'Submit application')
    const submits = fake.post.mock.calls.filter((call) => call[0] === `${APPLICATION}/submit`)
    expect(submits).toHaveLength(2)
    expect(submits[1]?.[1]).toEqual({ version: 4, confirmations: [] })
    expect(wrapper.text()).toContain('The application is submitted.')
    expect(wrapper.text()).toContain('Submission step: Manual, Pending')
    expect(wrapper.text()).not.toContain('Save draft')
  })

  it('E06_R07_ConfirmedValues_ShowWhoConfirmedThemAndWhen', async () => {
    const done = extractionView({ isConfirmed: true, confirmedAt: '2026-11-03T09:30:00Z', confirmedByName: 'Grace Example', confirmedByUserId: 'u1' })
    install({ view: applicationView({ extraction: summaryOf(done) }), extraction: done })
    const wrapper = await open()

    expect(wrapper.text()).toContain('confirmed by Grace Example')
    expect(wrapper.text()).toContain('2026')
    expect(wrapper.text()).not.toContain('Confirm extracted values')
  })

  it('E04_R14_WarningsAreConfirmedWithAReasonEach_AndTheSubmissionIsSentAgain', async () => {
    let asked = false
    const world: World = { view: applicationView(), extraction: null }
    world.onPost = (path, body) => {
      if (path === `${APPLICATION}/submit`) {
        if (!asked) {
          asked = true
          throw refusal(409, 'validation.confirmation-required', 'Confirm each warning with a reason to submit.', {
            warnings: [
              { ruleId: 'NB-W1', fieldCode: 'monthlyPremium', message: 'The premium is unusually high.' },
              { ruleId: 'NB-W2', fieldCode: 'policyTermYears', message: 'The term is short.' },
            ],
          })
        }
        expect(body).toMatchObject({ confirmations: [{ ruleId: 'NB-W1', reason: 'Verified with the broker.' }, { ruleId: 'NB-W2', reason: 'Per the form.' }] })
        return { ...world.view, version: 6 }
      }
      return world.view
    }
    const fake = install(world)
    const wrapper = await open()

    await click(wrapper, 'Submit application')
    const dialog = document.body.querySelector('dialog')
    expect(dialog?.textContent).toContain('The premium is unusually high.')
    expect(dialog?.textContent).toContain('Monthly premium (R):')
    const confirmButton = button(document, 'Submit anyway')
    expect(confirmButton.disabled).toBe(true)

    const reasons = dialogInputs()
    await typeInto(reasons[0], 'Verified with the broker.')
    await typeInto(reasons[1], 'Per the form.')
    await click(document, 'Submit anyway')

    expect(fake.post.mock.calls.filter((call) => call[0] === `${APPLICATION}/submit`)).toHaveLength(2)
    expect(document.body.querySelector('dialog')).toBeNull()
    expect(wrapper.text()).toContain('The application is submitted.')
  })

  it('E06_R10_ASubmissionThatFailsTheBlockingRules_ShowsTheFieldErrors', async () => {
    const world: World = { view: applicationView({ missingForSubmission: ['branchId', 'monthlyPremium'] }), extraction: null }
    world.onPost = () => {
      throw problem(400, 'validation.failed', 'The request is not valid.', { branchId: ['Branch is required.'] })
    }
    install(world)
    const wrapper = await open()

    expect(wrapper.text()).toContain('Still needed to submit')
    expect(wrapper.text()).toContain('Branch')
    await click(wrapper, 'Submit application')
    expect(wrapper.get('[data-field="branchId"]').text()).toContain('Branch is required.')
  })

  it('E06_R11_Pend_AddsTheTask_ThenEscalateIsOffered', async () => {
    const pended = applicationView({ outstandingInformationTask: { id: 't1', taskNumber: 'T-0001', title: 'Outstanding information from broker', status: 'InProgress' } })
    const escalated = { ...pended, escalationTask: { id: 't2', taskNumber: 'T-0002', title: 'Escalation: outstanding information', status: 'InProgress' } }
    const world: World = { view: applicationView(), extraction: null }
    world.onPost = (path) => (path.endsWith('/pend') ? pended : path.endsWith('/escalate') ? escalated : world.view)
    const fake = install(world)
    const wrapper = await open()

    expect(button(wrapper, 'Escalate').disabled).toBe(true)
    await click(wrapper, 'Pend for outstanding information')
    await typeInto(dialogInputs()[0], 'Waiting for the ID copy.')
    await click(document, 'Pend case')

    expect(fake.post).toHaveBeenCalledWith(`${APPLICATION}/pend`, { note: 'Waiting for the ID copy.' })
    expect(wrapper.text()).toContain('The case is pended for outstanding information.')
    expect(wrapper.text()).toContain('Outstanding information from broker (T-0001)')
    expect(button(wrapper, 'Pend for outstanding information').disabled).toBe(true)
    expect(button(wrapper, 'Escalate').disabled).toBe(false)

    world.view = pended
    await click(wrapper, 'Escalate')
    document.body.querySelector<HTMLButtonElement>('dialog .button--primary')?.click()
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`${APPLICATION}/escalate`, {})
    expect(wrapper.text()).toContain('Escalation: outstanding information (T-0002)')
    expect(button(wrapper, 'Escalate').disabled).toBe(true)
  })

  it('E06_R11_APendRefusal_ShowsInTheDialog', async () => {
    const world: World = { view: applicationView(), extraction: null }
    world.onPost = () => {
      throw refusal(409, 'application.already-pended', 'The case is pended already.')
    }
    install(world)
    const wrapper = await open()

    await click(wrapper, 'Pend for outstanding information')
    await click(document, 'Pend case')
    expect(document.body.querySelector('dialog')?.textContent).toContain('The case is pended for outstanding information already.')
  })

  it('WithoutCaseUpdate_TheScreenIsReadOnly', async () => {
    install({ view: applicationView(), extraction: extractionView() })
    const wrapper = await open(['content.view'])

    expect(wrapper.text()).toContain('You can view this application but not change it.')
    expect(wrapper.findAll('button').filter((item) => item.text() !== '×')).toHaveLength(0)
    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
    expect(wrapper.get('fieldset').attributes('disabled')).toBeDefined()
  })

  it('ASubmittedApplication_IsReadOnly_AndOnlyItsSubmissionIsRecorded', async () => {
    install({ view: applicationView({ submission: submissionStep() }), extraction: null })
    const wrapper = await open()

    expect(wrapper.text()).toContain('Submission step: Manual, Pending')
    // The capture is read-only once submitted; the submission panel (E06-R14) is the one action left.
    expect(wrapper.findAll('button').filter((item) => item.text() !== '×').map((item) => item.text())).toEqual(['Record submission'])
    expect(wrapper.get('form[aria-label="Application capture"] fieldset').attributes('disabled')).toBeDefined()
  })

  it('E06_R05_UploadingTheForm_StartsThePolling_UntilTheExtractionIsRead', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const pending = extractionView({ status: 'Pending', extractedAt: null })
    const world: World = { view: applicationView(), extraction: null }
    world.onPost = (path) => {
      if (path === `${APPLICATION}/upload`) {
        world.extraction = pending
        world.view = applicationView({ extraction: summaryOf(pending) })
        return pending
      }
      return world.view
    }
    const fake = install(world)
    const wrapper = await open()

    const input = wrapper.get('input[type="file"]')
    const file = new File(['%PDF-1.7'], 'application.pdf', { type: 'application/pdf' })
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await click(wrapper, 'Upload form')

    const [, form] = fake.postForm.mock.calls[0] ?? []
    expect((form as FormData).get('file')).toBeInstanceOf(File)
    expect(wrapper.text()).toContain('The form is being read.')

    const done = extractionView({ isConfirmed: false })
    world.extraction = done
    world.view = applicationView({ fields: flagged(), extraction: summaryOf(done) })
    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    expect(wrapper.text()).not.toContain('The form is being read.')
    expect(wrapper.text()).toContain('Confirm extracted values')
    expect(wrapper.get('[data-field="policyNumber"]').text()).toContain('Needs attention')
    const reads = fake.get.mock.calls.length
    await vi.advanceTimersByTimeAsync(9000)
    expect(fake.get.mock.calls.length).toBe(reads)
  })

  it('E06_R05_APendingExtraction_IsPolledEveryThreeSeconds_AndGivenUpAfterAFewMinutes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const pending = extractionView({ status: 'Pending', extractedAt: null })
    const fake = install({ view: applicationView({ extraction: summaryOf(pending) }), extraction: pending })
    const wrapper = await open()

    const extractionReads = (): number => fake.get.mock.calls.filter((call) => call[0] === `${APPLICATION}/extraction`).length
    const initial = extractionReads()
    await vi.advanceTimersByTimeAsync(3000)
    expect(extractionReads()).toBe(initial + 1)
    await vi.advanceTimersByTimeAsync(3000)
    expect(extractionReads()).toBe(initial + 2)

    await vi.advanceTimersByTimeAsync(310_000)
    await flushPromises()
    expect(wrapper.text()).toContain('The read is taking longer than expected.')
    const stopped = extractionReads()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(extractionReads()).toBe(stopped)
  })

  it('E06_R05_LeavingTheScreen_StopsThePolling', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const pending = extractionView({ status: 'Pending', extractedAt: null })
    const fake = install({ view: applicationView({ extraction: summaryOf(pending) }), extraction: pending })
    const wrapper = await open()

    wrapper.unmount()
    mounted.splice(0)
    const reads = fake.get.mock.calls.length
    await vi.advanceTimersByTimeAsync(12_000)
    expect(fake.get.mock.calls.length).toBe(reads)
  })

  it('E06_R02_ATemplateThatDidNotMatch_SaysToCaptureManually', async () => {
    const unmatched = extractionView({ status: 'TemplateNotMatched', message: 'No template of this provider matches the form.' })
    install({ view: applicationView({ extraction: summaryOf(unmatched) }), extraction: unmatched })
    const wrapper = await open()

    expect(wrapper.text()).toContain('Template not matched')
    expect(wrapper.text()).toContain('No template of this provider matches the form.')
    expect(wrapper.text()).toContain('Capture the application manually below.')
    expect(wrapper.text()).not.toContain('Confirm extracted values')
  })

  it('FR04_2_AFormFromTheWizardThatDidNotMatch_CanBeReplacedByAnotherFile_WhichIsReadInItsPlace', async () => {
    const unmatched = extractionView({ status: 'TemplateNotMatched', message: 'No template of this provider matches the form.' })
    const pending = extractionView({ id: 'ex-2', status: 'Pending', extractedAt: null })
    const world: World = { view: applicationView({ extraction: summaryOf(unmatched) }), extraction: unmatched }
    world.onPost = (path) => {
      if (path === `${APPLICATION}/upload`) {
        world.extraction = pending
        world.view = applicationView({ extraction: summaryOf(pending) })
        return pending
      }
      return world.view
    }
    const fake = install(world)
    const wrapper = await open()

    expect(wrapper.text()).toContain('No template of this provider matches the form.')
    expect(wrapper.text()).toContain('Upload a new application form (PDF)')
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['%PDF-1.7'], 'other.pdf', { type: 'application/pdf' })], configurable: true })
    await input.trigger('change')
    await click(wrapper, 'Upload form')

    expect(fake.postForm).toHaveBeenCalledTimes(1)
    expect(((fake.postForm.mock.calls[0]?.[1] as FormData).get('file') as File).name).toBe('other.pdf')
    expect(wrapper.text()).toContain('The form is being read.')
    expect(wrapper.text()).not.toContain('No template of this provider matches the form.')
  })

  it('AFailedRead_SaysSoAndLeavesTheFormToCapture', async () => {
    const failed = extractionView({ status: 'Failed', message: 'The file could not be read.' })
    install({ view: applicationView({ extraction: summaryOf(failed) }), extraction: failed })
    const wrapper = await open()

    expect(wrapper.text()).toContain('Read failed')
    expect(wrapper.text()).toContain('The file could not be read.')
  })

  it('AFileThatIsNotAPdf_IsRefusedBeforeItIsSent', async () => {
    const fake = install({ view: applicationView(), extraction: null })
    const wrapper = await open()

    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['x'], 'form.docx')], configurable: true })
    await input.trigger('change')

    expect(wrapper.text()).toContain('The application form must be a PDF file.')
    expect(button(wrapper, 'Upload form').disabled).toBe(true)
    expect(fake.postForm).not.toHaveBeenCalled()
  })

  it('ADuplicateWarning_IsConfirmedWithAReason_AndTheSaveIsSentAgain', async () => {
    let first = true
    const world: World = {
      view: applicationView(),
      extraction: null,
      onPut: (body) => {
        if (first) {
          first = false
          throw refusal(409, 'policy.duplicate-warning', 'Confirm the duplicate warning with a reason to save.', {
            warning: { rule: 'r', message: 'Another active policy has this number.', candidateFingerprint: 'fp-1', candidates: [] },
          })
        }
        expect(body).toMatchObject({ duplicateConfirmation: { reason: 'Different client.', candidateFingerprint: 'fp-1' } })
        return { ...world.view, version: 4 }
      },
    }
    const fake = install(world)
    const wrapper = await open()

    await click(wrapper, 'Save draft')
    expect(document.body.textContent).toContain('Another active policy has this number.')
    await typeInto(dialogInputs()[0], 'Different client.')
    await click(document, 'Save anyway')

    expect(fake.put).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('The draft is saved.')
  })

  it('TheScreen_ShowsALoadingState_ThenTheData', async () => {
    let release: (value: unknown) => void = () => undefined
    installFakeApi((path) => {
      if (path === APPLICATION) {
        return new Promise((resolve) => {
          release = resolve
        })
      }
      return { items: [], nextCursor: null }
    })
    seedSession(sampleMe({ permissions: ['content.view', 'case.update'] }))
    const wrapper = mount(ApplicationPanel, { props: { caseId: CASE_ID }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()
    expect(wrapper.find('[role="status"][aria-busy="true"]').exists()).toBe(true)

    release(applicationView())
    await flushPromises()
    expect(wrapper.find('.capture-form').exists()).toBe(true)
  })

  it('TheScreen_ShowsARetryableError_WhenItCannotBeLoaded', async () => {
    let fail = true
    installFakeApi((path) => {
      if (path === APPLICATION) {
        if (fail) {
          throw problem(500, 'server.error', 'The application could not be loaded.')
        }
        return applicationView()
      }
      return { items: [], nextCursor: null }
    })
    seedSession(sampleMe({ permissions: ['content.view', 'case.update'] }))
    const wrapper = mount(ApplicationPanel, { props: { caseId: CASE_ID }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('The application could not be loaded.')
    fail = false
    await click(wrapper, 'Try again')
    expect(wrapper.find('.capture-form').exists()).toBe(true)
  })
})

describe('ApplicationPanel on an Increase case', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E06_AC07_TheScreen_IsPrefilledFromThePolicy_WithOnlyTheIncreaseFieldsEditable', async () => {
    install({ view: increaseView(), extraction: null })
    const wrapper = await open()

    expect(wrapper.text()).toContain('Increase on')
    expect(wrapper.text()).toContain('change any other detail through a Servicing case')
    expect((control(wrapper, 'Monthly premium').element as HTMLInputElement).value).toBe('500')
    expect((control(wrapper, 'Escalation %').element as HTMLInputElement).value).toBe('5')
    expect(control(wrapper, 'Increase commences').attributes('type')).toBe('date')
    const codes = wrapper.findAll('.capture-field').map((item) => item.attributes('data-field'))
    expect(codes.indexOf('increaseCommencementDate')).toBe(codes.indexOf('escalationPct') + 1)
    // E06-R12: every other field is read-only, shown as text or, for a master data choice, by its name.
    expect(wrapper.find('[data-field="policyOwnerSurname"] input').exists()).toBe(false)
    expect(wrapper.get('[data-field="policyOwnerSurname"]').text()).toContain('Smith')
    expect(wrapper.get('[data-field="status"]').text()).toContain('Accepted')
    expect(wrapper.find('[data-field="status"] select').exists()).toBe(false)
    for (const input of wrapper.findAll('[data-field="brokerId"] input')) {
      expect(input.attributes('disabled')).toBeDefined()
    }
    expect(button(wrapper, 'Submit increase')).toBeDefined()
  })

  it('E06_AC11_TheBrokerAndThePolicyOwner_AreReadOnly_WhileTheSixIncreaseFieldsAreEditable', async () => {
    install({ view: increaseView(), extraction: null })
    const wrapper = await open()

    for (const code of ['brokerId', 'policyOwnerSurname', 'policyOwnerInitials']) {
      for (const input of wrapper.findAll(`[data-field="${code}"] input, [data-field="${code}"] select`)) {
        expect(input.attributes('disabled'), code).toBeDefined()
      }
    }
    for (const label of ['Monthly premium', 'Annual premium', 'Single investment', 'Sum assured', 'Escalation %', 'Increase commences']) {
      expect(control(wrapper, label).attributes('disabled'), label).toBeUndefined()
    }
  })

  it('E06_R12_SaveDraft_SendsOnlyTheIncreaseFields_WithThePolicysAndTheDraftsVersions', async () => {
    const fake = install({ view: increaseView({ id: 'i1', version: 7 }), extraction: null })
    const wrapper = await open()

    await control(wrapper, 'Monthly premium').setValue('650')
    await control(wrapper, 'Increase commences').setValue('2027-03-01')
    await click(wrapper, 'Save draft')

    const body = fake.put.mock.calls[0]?.[1] as Record<string, unknown>
    expect(body).toMatchObject({ monthlyPremium: 650, sumAssured: 100000, escalationPct: 0.05, increaseCommencementDate: '2027-03-01', version: 3, increaseVersion: 7 })
    expect(Object.keys(body).sort()).toEqual(
      ['annualPremium', 'escalationPct', 'increaseCommencementDate', 'increaseVersion', 'monthlyPremium', 'singleInvestmentAmount', 'sumAssured', 'version'],
    )
    expect(wrapper.text()).toContain('The draft is saved.')
  })

  it('E06_AC07_ASubmission_ShowsThePolicyBeforeAndAfterTheIncrease', async () => {
    const before = { monthlyPremium: 500, annualPremium: null, singleInvestmentAmount: null, sumAssured: 100000, escalationPct: 0.05 }
    const after = { ...before, monthlyPremium: 650 }
    const world: World = {
      view: increaseView({ id: 'i1', version: 7, after, increaseCommencementDate: '2027-03-01' }),
      extraction: null,
      onPut: () => increaseView({ id: 'i1', version: 8, after, increaseCommencementDate: '2027-03-01' }, { version: 3 }),
    }
    world.onPost = (path) => {
      if (path === `${APPLICATION}/submit`) {
        return increaseView(
          { id: 'i1', version: 9, before, after, increaseCommencementDate: '2027-03-01', capturedAt: '2027-02-20T09:00:00Z' },
          { version: 4, submission: submissionStep({ createdAt: '2027-02-20T09:00:00Z' }) },
        )
      }
      return world.view
    }
    const fake = install(world)
    const wrapper = await open()

    await click(wrapper, 'Submit increase')

    const submit = fake.post.mock.calls.find((call) => call[0] === `${APPLICATION}/submit`)
    expect(submit?.[1]).toEqual({ version: 3, confirmations: [], increaseVersion: 8 })
    expect(wrapper.text()).toContain('The increase is submitted and the policy is updated.')
    const premium = wrapper.get('[data-figure="monthlyPremium"]').text()
    expect(premium).toContain('R 500.00')
    expect(premium).toContain('R 650.00')
    expect(premium).toContain('(changed)')
    expect(wrapper.get('[data-figure="sumAssured"]').text()).not.toContain('(changed)')
    expect(wrapper.get('[data-figure="escalationPct"]').text()).toContain('5%')
    expect(wrapper.text()).toContain('Increase commences:')
    expect(wrapper.text()).not.toContain('Save draft')
  })

  it('E06_R12_ANewBusinessCase_ShowsNoIncrease', async () => {
    install({ view: applicationView(), extraction: null })
    const wrapper = await open()

    expect(wrapper.text()).not.toContain('Increase on')
    expect(wrapper.find('[data-field="increaseCommencementDate"]').exists()).toBe(false)
    expect(button(wrapper, 'Submit application')).toBeDefined()
  })

  it('IFALink_kd7_ApplicationCapture_UnsavedChange_IsReportedUntilSavedOrUnmounted', async () => {
    install({ view: applicationView(), extraction: null })
    const wrapper = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await control(wrapper, 'Monthly premium').setValue('1284.50')
    expect(hasUnsavedChanges()).toBe(true)
    await control(wrapper, 'Monthly premium').setValue('')
    expect(hasUnsavedChanges()).toBe(false)

    await control(wrapper, 'Monthly premium').setValue('1284.50')
    expect(hasUnsavedChanges()).toBe(true)
    await click(wrapper, 'Save draft')
    expect(hasUnsavedChanges()).toBe(false)

    await control(wrapper, 'Policy term').setValue('20')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd7_ApplicationCapture_WithoutTheRightToUpdate_NeverReportsUnsavedChanges', async () => {
    install({ view: applicationView(), extraction: null })
    await open(['content.view'])

    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E04_R14_TheConfiguredRules_GiveImmediateFeedbackBesideTheField_AndTheApiStillEnforces', async () => {
    const rules: ScreenValidationRule[] = [
      { id: 'r1', fieldCode: 'policyTermYears', ruleType: 'Range', severity: 'Blocking', message: 'Policy term must be between 1 and 99 years.', requiresConfirmation: false, appliesOnDraft: true, parameters: { valueType: 'Number', min: 1, max: 99 } },
      { id: 'r2', fieldCode: 'monthlyPremium', ruleType: 'Range', severity: 'Warning', message: 'This premium is unusually high.', requiresConfirmation: true, appliesOnDraft: true, parameters: { valueType: 'Number', max: 50000 } },
    ]
    install({ view: applicationView(), extraction: null, rules })
    const wrapper = await open()

    await typeInto(control(wrapper, 'Policy term').element, '150')
    await typeInto(control(wrapper, 'Monthly premium').element, '90000')

    expect(wrapper.get('[data-field="policyTermYears"]').text()).toContain('Policy term must be between 1 and 99 years.')
    expect(wrapper.get('[data-field="monthlyPremium"]').text()).toContain('Warning: This premium is unusually high.')
    expect(wrapper.get('[data-field="monthlyPremium"]').text()).toContain('You will be asked to confirm it when you submit.')

    const describedBy = control(wrapper, 'Monthly premium').attributes('aria-describedby') ?? ''
    expect(describedBy.split(' ').some((id) => wrapper.get(`[id="${id}"]`).text().includes('Warning: This premium is unusually high.'))).toBe(true)

    await typeInto(control(wrapper, 'Policy term').element, '20')

    expect(wrapper.get('[data-field="policyTermYears"]').text()).not.toContain('Policy term must be between')
  })

  it('E04_R14_WithoutTheRules_TheScreenStillWorks', async () => {
    install({ view: applicationView(), extraction: null })
    const wrapper = await open()

    await typeInto(control(wrapper, 'Policy term').element, '150')

    expect(wrapper.get('[data-field="policyTermYears"]').text()).not.toContain('must be')
  })
})

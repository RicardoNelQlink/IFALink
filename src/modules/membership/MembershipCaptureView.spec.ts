import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import LookupSelect from '../../components/LookupSelect.vue'
import DocumentUploadDialog from '../documents/DocumentUploadDialog.vue'
import MembershipCaptureView from './MembershipCaptureView.vue'
import type { ExtractionView } from '../applications/applicationApi'
import type { MembershipApplicationView, MembershipFieldExtraction } from './membershipApi'

const CASE_ID = '00000000-0000-4000-8000-0000000000c1'
const BRANCH_ID = '00000000-0000-4000-8000-000000000b01'
const BROKERAGE_ID = '00000000-0000-4000-8000-0000000000d1'
const BIM_ID = '00000000-0000-4000-8000-0000000000b1'
const VALID_ID = '8001015009087'
const PERMISSIONS = ['content.view', 'membership.capture', 'document.upload', 'case.update']
const EXTRACTION_ID = '00000000-0000-4000-8000-0000000000e9'
const EXTRACTION_URL = `/api/cases/${CASE_ID}/application/extraction`
const mounted: VueWrapper[] = []

function application(overrides: Partial<MembershipApplicationView> = {}): MembershipApplicationView {
  return {
    exists: false,
    id: null,
    caseId: CASE_ID,
    status: 'Captured',
    version: null,
    branchId: BRANCH_ID,
    branchName: 'Example Branch',
    brokerageName: null,
    fspRegistrationNo: null,
    businessEntityType: null,
    businessEntityOther: null,
    telephone: null,
    fax: null,
    physicalAddress: null,
    physicalCode: null,
    postalAddress: null,
    postalCode: null,
    firstNames: null,
    surname: null,
    knownAs: null,
    title: null,
    titleOther: null,
    identityNumberType: null,
    identityNumber: null,
    dateOfBirth: null,
    highestQualification: null,
    dateOfEmployment: null,
    statusInFsp: null,
    cellPhone: null,
    directOfficeNumber: null,
    directFax: null,
    email: null,
    assistantEmail: null,
    assistantFullNames: null,
    assistantIdentityNumberType: null,
    assistantIdentityNumber: null,
    membershipNumber: null,
    decisionReason: null,
    decidedByUserId: null,
    decidedAt: null,
    correctionTaskId: null,
    isEditable: true,
    existingBrokerage: null,
    existingBroker: null,
    extraction: null,
    fieldExtractions: [],
    documents: [
      { code: 'FspCertificate', name: 'FSP registration certificate', documentTypeId: null, required: true, uploaded: true, fileName: 'document.pdf' },
      { code: 'BrokerIdCopy', name: 'Broker ID copy', documentTypeId: null, required: true, uploaded: true, fileName: 'document.pdf' },
    ],
    ...overrides,
  }
}

function complete(overrides: Partial<MembershipApplicationView> = {}): MembershipApplicationView {
  return application({
    exists: true,
    id: '00000000-0000-4000-8000-0000000000e1',
    version: 1,
    brokerageName: 'Example Brokers',
    fspRegistrationNo: 'FSP0001',
    businessEntityType: 'RegisteredCompany',
    firstNames: 'Ada',
    surname: 'Example',
    title: 'Ms',
    identityNumberType: 'SouthAfricanId',
    identityNumber: VALID_ID,
    dateOfBirth: '1980-01-01',
    statusInFsp: 'KeyIndividualPrincipal',
    cellPhone: '0820000000',
    email: 'ada.example@example.org',
    ...overrides,
  })
}


function extractionOf(overrides: Partial<ExtractionView> = {}): ExtractionView {
  return {
    id: EXTRACTION_ID,
    caseId: CASE_ID,
    documentId: null,
    status: 'Extracted',
    message: null,
    screenCode: 'MEMBERSHIP',
    pdfTemplateName: 'IFAnet membership application',
    uploadedByUserId: BIM_ID,
    uploadedByName: 'Ada Example',
    uploadedAt: '2026-11-02T08:00:00Z',
    extractedAt: '2026-11-02T08:01:00Z',
    fields: [],
    isConfirmed: false,
    confirmedAt: null,
    confirmedByUserId: null,
    confirmedByName: null,
    version: 2,
    ...overrides,
  }
}

function summaryOf(extraction: ExtractionView): NonNullable<MembershipApplicationView['extraction']> {
  return {
    id: extraction.id,
    status: extraction.status,
    message: extraction.message,
    isConfirmed: extraction.isConfirmed,
    confirmedAt: extraction.confirmedAt,
    confirmedByUserId: extraction.confirmedByUserId,
    version: extraction.version,
  }
}

function flag(code: string, status: MembershipFieldExtraction['status'], message: string | null, extractedValue: string | null = null): MembershipFieldExtraction {
  return { code, status, message, extractedValue, source: 'Manual' }
}

async function open(permissions: string[] = PERMISSIONS) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/cases/${CASE_ID}/membership`)
  const wrapper = mount(MembershipCaptureView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function candidates(path: string): unknown {
  return path.startsWith(`/api/cases/${CASE_ID}/membership/reviewer-candidates`)
    ? { items: [{ userId: BIM_ID, displayName: 'Bea Manager', role: 'SystemAdministrator' }], nextCursor: null, capturer: null }
    : undefined
}

async function chooseBim(wrapper: VueWrapper) {
  const section = '[aria-labelledby="section-bim"]'
  await wrapper.get(`${section} input[role="combobox"]`).trigger('click')
  await flushPromises()
  await wrapper.get(`${section} [role="option"]`).trigger('click')
  await flushPromises()
}

function api(read: () => MembershipApplicationView, extra: (path: string, body?: unknown) => unknown = () => undefined) {
  return installFakeApi((path, body) => {
    if (path.startsWith('/api/lookups/')) {
      return { items: [{ id: BRANCH_ID, code: 'B1', name: 'Example Branch' }], nextCursor: null }
    }
    if (path.endsWith('/tasks') || path.includes('/lookups/document-types')) {
      return path.endsWith('/tasks') ? [] : { items: [], nextCursor: null }
    }
    const handled = extra(path, body) ?? candidates(path)
    return handled === undefined ? read() : handled
  })
}

function field(wrapper: VueWrapper, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for') ?? ''
  return wrapper.get(`[id="${id}"]`)
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => {
    wrapper.unmount()
  })
})

describe('MembershipCaptureView', () => {
  it('Capture_Loading_ShowsTheLoadingState', async () => {
    seedSession(sampleMe({ permissions: PERMISSIONS }))
    installFakeApi(() => new Promise(() => undefined))
    const router = createAppRouter(createMemoryHistory())
    await router.push(`/cases/${CASE_ID}/membership`)
    const wrapper = mount(MembershipCaptureView, { global: { plugins: [router] } })
    mounted.push(wrapper)
    expect(wrapper.text()).toContain('Loading')
  })

  it('Capture_ReadFails_ShowsRetryableError', async () => {
    seedSession(sampleMe({ permissions: PERMISSIONS }))
    let failing = true
    const fake = installFakeApi(() => {
      if (failing) {
        throw problem(500, '', 'Boom')
      }
      return application()
    })
    const router = createAppRouter(createMemoryHistory())
    await router.push(`/cases/${CASE_ID}/membership`)
    const wrapper = mount(MembershipCaptureView, { global: { plugins: [router] } })
    mounted.push(wrapper)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Boom')
    failing = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Brokerage details')
    expect(fake.get.mock.calls.filter(([path]) => path === `/api/cases/${CASE_ID}/membership`)).toHaveLength(2)
  })

  it('Capture_CaseNotFound_ShowsTheNotFoundMessage', async () => {
    api(() => {
      throw problem(404, 'membership.not-found', 'The membership case was not found.')
    })
    const wrapper = await open()
    expect(wrapper.text()).toContain('Membership case not found')
  })

  it('E08_AC11_TheBranch_IsPrefilledFromTheApplication_AndSubmissionFailsWhenItIsCleared', async () => {
    const fake = api(() => complete())
    const wrapper = await open()
    expect(wrapper.text()).toContain('Example Branch')
    await wrapper.get('.chip button, [aria-label^="Remove"]').trigger('click')
    await flushPromises()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Branch is required.')
    expect(wrapper.get('.error-summary a[href="#field-branchId"]').text()).toBe('Branch is required.')
    expect(fake.put).not.toHaveBeenCalled()
  })

  it('Capture_FourSectionsAreShown_WithTheDocuments', async () => {
    api(() => application())
    const wrapper = await open()
    for (const heading of ['Brokerage details', 'FSP contact details', 'Financial Adviser personal details', 'Financial Adviser contact details', 'Supporting documents']) {
      expect(wrapper.text()).toContain(heading)
    }
    expect(wrapper.text()).toContain('FSP registration certificate (required)')
  })

  it('ScreenAudit7_Capture_TheActions_AreInTheHeaderAndAtTheBottom_CancelFirst_AndTheHeaderSubmitNamesTheForm', async () => {
    api(() => application())
    const wrapper = await open()

    const rows = wrapper.findAll('.capture-actions')
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.findAll('a, button').map((item) => item.text())).toEqual(['Cancel', 'Save draft', 'Submit to BIM'])
      expect(row.get('a').attributes('href')).toBe(`/cases/${CASE_ID}`)
    }
    expect(rows[0]?.get('button[type="submit"]').attributes('form')).toBe(wrapper.get('form').attributes('id'))
  })

  it('E08_R02_SaveDraft_SendsWhatWasCaptured_WithBlankTextAsNull', async () => {
    const fake = api(() => application())
    const wrapper = await open()
    await field(wrapper, 'Full brokerage name').setValue(' Example Brokers ')
    await button(wrapper, 'Save draft')?.trigger('click')
    await flushPromises()
    const [path, sent] = fake.put.mock.calls[0] ?? []
    expect(path).toBe(`/api/cases/${CASE_ID}/membership`)
    expect(sent).toMatchObject({ version: null, branchId: BRANCH_ID, brokerageName: 'Example Brokers', surname: null })
    expect(wrapper.text()).toContain('The draft is saved.')
  })

  it('IFALink_kd7_MembershipCapture_UnsavedChange_IsReportedUntilSavedOrUnmounted', async () => {
    api(() => application())
    const wrapper = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, 'Full brokerage name').setValue('Example Brokers')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, 'Full brokerage name').setValue('')
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, 'Full brokerage name').setValue('Example Brokers')
    await button(wrapper, 'Save draft')?.trigger('click')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, 'Surname').setValue('Example')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd7_MembershipCapture_WithoutTheRightToCapture_NeverReportsUnsavedChanges', async () => {
    api(() => complete())
    await open(['content.view'])

    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E08_AC08_SouthAfricanId_WithAWrongChecksum_BlocksSubmission', async () => {
    const fake = api(() => complete({ identityNumber: '8001015009088' }))
    const wrapper = await open()
    expect(wrapper.text()).toContain('not a valid South African ID')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fake.put).not.toHaveBeenCalled()
    expect(fake.post).not.toHaveBeenCalled()
  })

  it('E08_AC08_SouthAfricanId_WithADatePartThatDiffersFromTheDateOfBirth_BlocksSubmission', async () => {
    const fake = api(() => complete({ dateOfBirth: '1980-02-01' }))
    const wrapper = await open()
    expect(wrapper.text()).toContain('does not match the date of birth')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fake.put).not.toHaveBeenCalled()
  })

  it('E08_AC08_APassport_ShowsAWarning_AndSubmitsOnceConfirmedWithAReason', async () => {
    const saved = complete({ identityNumberType: 'Passport', identityNumber: 'A1234567', version: 2 })
    const fake = api(() => complete({ identityNumberType: 'Passport', identityNumber: 'A1234567' }), (path) => {
      if (path.endsWith('/submit')) {
        return { ...saved, status: 'SubmittedToBim', isEditable: false, version: 3 }
      }
      return undefined
    })
    fake.put.mockImplementation(() => Promise.resolve(saved))
    const wrapper = await open()
    expect(wrapper.text()).toContain('foreign ID or passport number')

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).not.toHaveBeenCalled()

    await chooseBim(wrapper)
    await wrapper.get('[role="group"] input[type="checkbox"]').setValue(true)
    await field(wrapper, 'Reason').setValue('Passport checked against the original')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/membership/submit`, {
      version: 2,
      warningConfirmations: [{ rule: 'membership.foreign-identity-number', reason: 'Passport checked against the original' }],
      assigneeUserId: BIM_ID,
    })
    expect(wrapper.text()).toContain('Submitted to BIM')
    expect(wrapper.text()).toContain('can no longer be edited')
  })

  it('E08_R07_Submit_WithoutChoosingTheBim_IsNotSent_AndAsksForOne', async () => {
    const fake = api(() => complete())
    const wrapper = await open()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Choose the Business Information Manager.')
    expect(fake.put).not.toHaveBeenCalled()
  })

  it('E08_R07_Submit_SendsTheChosenBim_AndShowsTheApisFieldError', async () => {
    const fake = api(() => complete())
    fake.put.mockImplementation(() => Promise.resolve(complete()))
    fake.post.mockImplementation(() => Promise.reject(problem(400, 'validation.failed', 'bad', { assigneeUserId: ['User was not found.'] })))
    const wrapper = await open()
    expect(wrapper.text()).toContain('Business Information Manager')
    await chooseBim(wrapper)
    expect(wrapper.text()).toContain('Bea Manager')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/membership/submit`, expect.objectContaining({ assigneeUserId: BIM_ID }))
    expect(wrapper.text()).toContain('User was not found.')
  })

  it('E08_R07_TheBimPicker_ListsTheSubmissionsReviewers_NotTheCaseCreationPicker', async () => {
    // Client ruling 4b offers a self-assigned case creator only themselves; the submission takes a System Administrator.
    const fake = api(() => complete())
    const wrapper = await open()
    await chooseBim(wrapper)
    const reads = fake.get.mock.calls.map((call) => call[0])
    expect(reads.some((path) => path.startsWith(`/api/cases/${CASE_ID}/membership/reviewer-candidates`))).toBe(true)
    expect(reads.some((path) => path.startsWith('/api/cases/assignee-candidates'))).toBe(false)
    expect(wrapper.text()).toContain('Bea Manager')
  })

  it('E08_AC03_ACorrectionRequested_Application_IsResubmitted_WithoutAPicker_AndWithoutAnAssignee', async () => {
    const requested = complete({ status: 'CorrectionRequested', correctionTaskId: '00000000-0000-4000-8000-0000000000f1' })
    const fake = api(() => requested)
    fake.put.mockImplementation(() => Promise.resolve(requested))
    fake.post.mockImplementation(() => Promise.resolve({ ...requested, status: 'SubmittedToBim', isEditable: false }))
    const wrapper = await open()
    expect(wrapper.text()).toContain('asked for a correction')
    expect(wrapper.text()).toContain('description of the correction task')
    expect(wrapper.find('[aria-labelledby="section-bim"]').exists()).toBe(false)
    expect(button(wrapper, 'Submit to BIM')).toBeUndefined()
    await button(wrapper, 'Resubmit to BIM')?.trigger('click')
    await flushPromises()
    const [path, sent] = fake.post.mock.calls[0] ?? []
    expect(path).toBe(`/api/cases/${CASE_ID}/membership/submit`)
    expect(sent).toEqual({ version: 1, warningConfirmations: [] })
    expect(sent).not.toHaveProperty('assigneeUserId')
    expect(wrapper.text()).toContain('Submitted to BIM')
  })

  it('E08_R03_Submission_WithoutTheRequiredDocuments_IsNotSent', async () => {
    const fake = api(() =>
      complete({ documents: [{ code: 'FspCertificate', name: 'FSP registration certificate', documentTypeId: null, required: true, uploaded: false, fileName: null }] }),
    )
    const wrapper = await open()
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Upload FSP registration certificate before submitting.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-documents"]').text()).toBe('Upload FSP registration certificate before submitting.')
    expect(document.activeElement).toBe(summary.element)
    expect(fake.put).not.toHaveBeenCalled()
  })

  it('E08_R03_UploadDocument_OpensTheDocumentDialog_ForUsersWithDocumentUpload', async () => {
    api(() => complete())
    const wrapper = await open()
    await button(wrapper, 'Upload document')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Choose a file of up to 25 MB')
  })

  it('E08_R03_UploadDocument_PreselectsTheTypeOfTheFirstMissingRequiredDocument', async () => {
    const TYPE_ID = '00000000-0000-4000-8000-000000000d01'
    api(() =>
      complete({
        documents: [
          { code: 'FspCertificate', name: 'FSP registration certificate', documentTypeId: '00000000-0000-4000-8000-000000000d02', required: true, uploaded: true, fileName: 'document.pdf' },
          { code: 'BrokerIdCopy', name: 'Broker ID copy', documentTypeId: TYPE_ID, required: true, uploaded: false, fileName: null },
        ],
      }),
    )
    const wrapper = await open()
    await button(wrapper, 'Upload document')?.trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(DocumentUploadDialog).findComponent(LookupSelect).props('modelValue')).toBe(TYPE_ID)
  })

  it('E08_R03_UploadDocument_NothingMissing_PreselectsNoType', async () => {
    api(() => complete())
    const wrapper = await open()
    await button(wrapper, 'Upload document')?.trigger('click')
    await flushPromises()
    expect(wrapper.findComponent(DocumentUploadDialog).findComponent(LookupSelect).props('modelValue')).toBe('')
  })

  it('E08_R01_WithoutMembershipCapture_TheFieldsAreReadOnly_AndThereAreNoActions', async () => {
    api(() => complete())
    const wrapper = await open(['content.view'])
    expect(button(wrapper, 'Save draft')).toBeUndefined()
    expect(button(wrapper, 'Submit to BIM')).toBeUndefined()
    expect(button(wrapper, 'Upload document')).toBeUndefined()
    expect(field(wrapper, 'Full brokerage name').attributes('disabled')).toBeDefined()
  })

  it('E09_R11_ADecidedApplication_WithMaskedIdentityNumbers_ShowsThemAsReturned_WithNoValidationMessage', async () => {
    api(() =>
      complete({ isEditable: false, status: 'Approved', identityNumber: '*********9087', assistantIdentityNumberType: 'SouthAfricanId', assistantIdentityNumber: '*********1234' }),
    )
    const wrapper = await open()
    expect((field(wrapper, 'Identity number').element as HTMLInputElement).value).toBe('*********9087')
    expect((field(wrapper, 'Assistant identity number').element as HTMLInputElement).value).toBe('*********1234')
    expect(wrapper.text()).not.toContain('not a valid South African ID')
    expect(wrapper.text()).not.toContain('does not match the date of birth')
  })

  it('Capture_IdentityNumberFields_OfferTheNumericKeypadOnlyForASouthAfricanId', async () => {
    api(() => complete({ identityNumberType: 'Passport', assistantIdentityNumberType: 'SouthAfricanId' }))
    const wrapper = await open()
    const own = (): HTMLInputElement => field(wrapper, 'Identity number').element as HTMLInputElement
    const assistant = (): HTMLInputElement => field(wrapper, 'Assistant identity number').element as HTMLInputElement

    expect(own().getAttribute('inputmode')).toBeNull()
    expect(assistant().getAttribute('inputmode')).toBe('numeric')
    expect(own().getAttribute('spellcheck')).toBe('false')

    await field(wrapper, 'Identity type').setValue('SouthAfricanId')
    await field(wrapper, 'Assistant identity type').setValue('Passport')

    expect(own().getAttribute('inputmode')).toBe('numeric')
    expect(assistant().getAttribute('inputmode')).toBeNull()
  })

  it('E09_R11_ACallerWithoutCapture_SeesAnInvalidNumberUnjudged_BecauseTheScreenIsReadOnly', async () => {
    api(() => complete({ identityNumber: '8001015009088' }))
    const wrapper = await open(['content.view'])
    expect(wrapper.text()).not.toContain('not a valid South African ID')
  })

  it('E09_R11_AMaskedNumber_InAnEditableForm_BlocksSaveAndSubmit_WithAMessage_AndNothingIsSent', async () => {
    const fake = api(() => complete({ identityNumber: '*********9087', assistantIdentityNumberType: 'SouthAfricanId', assistantIdentityNumber: '*********1234' }))
    const wrapper = await open()
    expect(wrapper.text()).toContain('This number is hidden. Enter the full identity number to change it, or leave the application unchanged.')
    expect(wrapper.text()).not.toContain('not a valid South African ID')
    await button(wrapper, 'Save draft')?.trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(fake.put).not.toHaveBeenCalled()
    expect(fake.post).not.toHaveBeenCalled()
  })

  it('E08_R06_AnExistingBrokerage_InScope_ShowsTheNoticeWithItsName', async () => {
    api(() => complete({ existingBrokerage: { exists: true, brokerageId: BROKERAGE_ID, code: 'BR01', name: 'Example Brokers' } }))
    const wrapper = await open()
    expect(wrapper.get('[role="status"].notice').text()).toContain('Example Brokers (BR01)')
  })

  it('E08_R06_AnExistingBrokerage_OutOfScope_ShowsOnlyThatItExists', async () => {
    api(() => complete({ existingBrokerage: { exists: true, brokerageId: null, code: null, name: null } }))
    const wrapper = await open()
    const text = wrapper.get('[role="status"].notice').text()
    expect(text).toBe('A brokerage with this FSP registration number is already registered.')
  })

  it('Capture_AStaleVersion_AsksToReload', async () => {
    const fake = api(() => complete())
    fake.put.mockImplementation(() => Promise.reject(problem(409, 'concurrency.stale', 'stale')))
    const wrapper = await open()
    await button(wrapper, 'Save draft')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Reload the page')
  })

  it('Capture_ServerFieldErrors_ShowOnTheirFields', async () => {
    const fake = api(() => complete())
    fake.put.mockImplementation(() => Promise.reject(problem(400, 'validation.failed', 'bad', { email: ['Email is not a valid email address.'] })))
    const wrapper = await open()
    await button(wrapper, 'Save draft')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Email is not a valid email address.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-email"]').text()).toBe('Email is not a valid email address.')
    expect(document.activeElement).toBe(summary.element)
  })
  it('E08_AC01_PrefilledValues_AreEditable_AndFieldsNotFoundOrInvalid_AreFlaggedWithTheirMessage', async () => {
    const read = extractionOf()
    const prefilled = complete({
      extraction: summaryOf(read),
      email: null,
      dateOfEmployment: null,
      fieldExtractions: [
        { ...flag('surname', 'Extracted', null, 'Example'), source: 'Extracted' },
        flag('email', 'NotFound', 'The field is empty on the form.'),
        flag('dateOfEmployment', 'Invalid', 'Not a date.', 'soon'),
      ],
    })
    const fake = api(() => prefilled, (path) => (path === EXTRACTION_URL ? { caseId: CASE_ID, extraction: read } : undefined))
    fake.put.mockImplementation((_path: string, sent: unknown) => Promise.resolve({ ...prefilled, ...(sent as object), version: 2 }))
    const wrapper = await open()
    expect((field(wrapper, 'Surname') as unknown as { element: HTMLInputElement }).element.value).toBe('Example')
    expect(wrapper.text()).toContain('Needs attention: not found on the form. The field is empty on the form.')
    expect(wrapper.text()).toContain('Needs attention: Not a date. Read from the form: soon. Correct it manually.')

    await field(wrapper, 'Surname').setValue('Changed')
    await field(wrapper, 'Email address').setValue('new@example.org')
    expect(wrapper.text()).not.toContain('not found on the form')
    await button(wrapper, 'Save draft')?.trigger('click')
    await flushPromises()
    expect(fake.put.mock.calls[0]?.[1]).toMatchObject({ surname: 'Changed', email: 'new@example.org' })
  })

  it('E08_R04_TheExtractionCard_ShowsTheFormBeingRead_AndTheValuesFillTheEmptyFieldsWhenTheReadFinishes', async () => {
    vi.useFakeTimers()
    try {
      const pending = extractionOf({ status: 'Pending', fields: [] })
      let finished = false
      const read = extractionOf()
      api(
        () => (finished ? complete({ extraction: summaryOf(read), email: 'read@example.org', fieldExtractions: [] }) : complete({ extraction: summaryOf(pending), email: null })),
        (path) => (path === EXTRACTION_URL ? { caseId: CASE_ID, extraction: finished ? read : pending } : undefined),
      )
      const wrapper = await open()
      expect(wrapper.text()).toContain('The form is being read.')
      await field(wrapper, 'Surname').setValue('Typed')

      finished = true
      await vi.advanceTimersByTimeAsync(3100)
      await flushPromises()

      expect(wrapper.text()).toContain('Extracted')
      expect((field(wrapper, 'Email address') as unknown as { element: HTMLInputElement }).element.value).toBe('read@example.org')
      expect((field(wrapper, 'Surname') as unknown as { element: HTMLInputElement }).element.value).toBe('Typed')
    } finally {
      vi.useRealTimers()
    }
  })

  it('E08_R04_ATemplateNotMatched_FormTellsTheUserToCaptureManually', async () => {
    const read = extractionOf({ status: 'TemplateNotMatched', message: 'No template matches this form.' })
    api(() => complete({ extraction: summaryOf(read) }), (path) => (path === EXTRACTION_URL ? { caseId: CASE_ID, extraction: read } : undefined))
    const wrapper = await open()
    expect(wrapper.text()).toContain('No template matches this form.')
    expect(wrapper.text()).toContain('Capture the application manually below.')
  })

  it('E08_R04_UploadingTheMembershipForm_PostsItToTheApplicationRoute_AndPrefillsFromTheRead', async () => {
    let uploaded = false
    const pending = extractionOf({ status: 'Pending' })
    const fake = installFakeApi((path, body) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [{ id: BRANCH_ID, code: 'B1', name: 'Example Branch' }], nextCursor: null }
      }
      if (path === EXTRACTION_URL) {
        return { caseId: CASE_ID, extraction: uploaded ? pending : null }
      }
      if (path.endsWith('/application/upload') && body !== undefined) {
        uploaded = true
        return pending
      }
      return uploaded ? complete({ extraction: summaryOf(pending), brokerageName: 'Read Brokers' }) : application()
    })
    const wrapper = await open()
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [new File(['%PDF-1.7'], 'membership.pdf', { type: 'application/pdf' })], configurable: true })
    await input.trigger('change')
    await button(wrapper, 'Upload form')?.trigger('click')
    await flushPromises()
    expect(fake.postForm).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/application/upload`, expect.any(FormData))
    expect(wrapper.text()).toContain('membership.pdf is uploaded and is being read.')
    expect((field(wrapper, 'Full brokerage name') as unknown as { element: HTMLInputElement }).element.value).toBe('Read Brokers')
  })

  it('E08_R04_ExtractedValues_MustBeConfirmedBeforeSubmitting_AndConfirmingRecordsIt', async () => {
    let read = extractionOf()
    const fake = api(
      () => complete({ extraction: summaryOf(read) }),
      (path, body) => {
        if (path === EXTRACTION_URL) {
          return { caseId: CASE_ID, extraction: read }
        }
        if (path.endsWith('/application/confirm') && body !== undefined) {
          read = extractionOf({ isConfirmed: true, confirmedAt: '2026-11-02T09:00:00Z', confirmedByName: 'Ada Example', version: 3 })
          return read
        }
        return undefined
      },
    )
    fake.put.mockImplementation(() => Promise.resolve(complete({ extraction: summaryOf(read) })))
    const wrapper = await open()
    await chooseBim(wrapper)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('confirm them before submitting')
    expect(fake.put).not.toHaveBeenCalled()

    await button(wrapper, 'Confirm extracted values')?.trigger('click')
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/application/confirm`, { extractionId: EXTRACTION_ID, version: 2 })
    expect(wrapper.text()).toContain('Extracted values confirmed by Ada Example')
  })

  it('E08_R04_TheApisRefusalOfAnUnconfirmedExtraction_IsShownToTheUser', async () => {
    const fake = api(() => complete({ extraction: summaryOf(extractionOf({ isConfirmed: true })) }), (path) =>
      path === EXTRACTION_URL ? { caseId: CASE_ID, extraction: extractionOf({ isConfirmed: true }) } : undefined,
    )
    fake.put.mockImplementation(() => Promise.resolve(complete({ extraction: summaryOf(extractionOf({ isConfirmed: true })) })))
    fake.post.mockImplementation(() => Promise.reject(problem(409, 'application.extraction-not-confirmed', 'Confirm first')))
    const wrapper = await open()
    await chooseBim(wrapper)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Review and confirm the extracted information before submitting.')
  })

  it('E08_R04_WithoutCaseUpdate_TheFormCannotBeUploadedOrConfirmed', async () => {
    const read = extractionOf()
    api(() => complete({ extraction: summaryOf(read) }), (path) => (path === EXTRACTION_URL ? { caseId: CASE_ID, extraction: read } : undefined))
    const wrapper = await open(['content.view', 'membership.capture'])
    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
    expect(button(wrapper, 'Confirm extracted values')).toBeUndefined()
  })
})

describe('MembershipCaptureView unsaved draft (IFALink-qe05, ADR-0067)', () => {
  function draftKeys(): string[] {
    return Object.keys(window.sessionStorage).filter((key) => key.startsWith('ifalink.draft.'))
  }

  function draftText(): string {
    return draftKeys()
      .map((key) => window.sessionStorage.getItem(key) ?? '')
      .join('')
  }

  async function typeAndLeave(): Promise<void> {
    const wrapper = await open()
    await field(wrapper, 'Surname').setValue('Example')
    await field(wrapper, 'Identity number').setValue(VALID_ID)
    await field(wrapper, 'Assistant identity number').setValue(VALID_ID)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
  }

  function offerButton(wrapper: VueWrapper, name: string) {
    return wrapper.get('[data-testid="form-draft-notice"]').findAll('button').find((item) => item.text() === name)
  }

  it('ADR0067_TheIdentityNumbers_AreNeverWritten', async () => {
    api(() => application())
    await typeAndLeave()

    expect(draftKeys()).toHaveLength(1)
    expect(draftText()).toContain('Example')
    expect(draftText()).not.toContain(VALID_ID)
  })

  it('ADR0067_TypedThenLeft_RestoreFillsTheFields_ButNotTheIdentityNumbers_AndSaysToEnterThemAgain', async () => {
    api(() => application())
    await typeAndLeave()

    const wrapper = await open()
    const notice = wrapper.get('[data-testid="form-draft-notice"]')
    expect(notice.text()).toContain('Restore your unsaved changes from')
    expect(notice.text()).toContain('Identity number')
    expect((field(wrapper, 'Surname').element as HTMLInputElement).value).toBe('')

    await offerButton(wrapper, 'Restore')?.trigger('click')
    await flushPromises()

    expect((field(wrapper, 'Surname').element as HTMLInputElement).value).toBe('Example')
    expect((field(wrapper, 'Identity number').element as HTMLInputElement).value).toBe('')
    expect((field(wrapper, 'Assistant identity number').element as HTMLInputElement).value).toBe('')
    expect(wrapper.text()).toContain('Your unsaved changes are restored. Identity number and Assistant identity number must be entered again')
  })

  it('ADR0067_Discard_ClearsTheDraft', async () => {
    api(() => application())
    await typeAndLeave()
    const wrapper = await open()

    await offerButton(wrapper, 'Discard')?.trigger('click')
    await flushPromises()

    expect(draftKeys()).toEqual([])
    expect((field(wrapper, 'Surname').element as HTMLInputElement).value).toBe('')
  })

  it('ADR0067_SaveDraft_ClearsTheDraft', async () => {
    const fake = api(() => application())
    fake.put.mockImplementation(() => Promise.resolve(application({ exists: true, version: 1, surname: 'Example' })))
    const wrapper = await open()
    await field(wrapper, 'Surname').setValue('Example')
    window.dispatchEvent(new Event('pagehide'))
    expect(draftKeys()).toHaveLength(1)

    await button(wrapper, 'Save draft')?.trigger('click')
    await flushPromises()

    expect(draftKeys()).toEqual([])
  })
})

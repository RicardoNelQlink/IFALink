import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { installSessionGuard } from '../../router/guard'
import { useSessionStore } from '../../stores/session'
import { installFakeApi, problem } from '../../test/api'
import { fakeAuth, sampleMe, seedSession } from '../../test/session'
import MembershipReviewView from './MembershipReviewView.vue'
import type { MembershipApplicationView, MembershipQueueItem } from './membershipApi'

const CASE_ID = '00000000-0000-4000-8000-0000000000c1'
const PERMISSIONS = ['content.view', 'membership.review']
const mounted: VueWrapper[] = []

function application(overrides: Partial<MembershipApplicationView> = {}): MembershipApplicationView {
  return {
    exists: true,
    id: '00000000-0000-4000-8000-0000000000e1',
    caseId: CASE_ID,
    status: 'SubmittedToBim',
    version: 4,
    branchId: null,
    branchName: 'Durban',
    brokerageName: 'Tau Mahlangu Financial',
    fspRegistrationNo: '51904',
    businessEntityType: 'RegisteredCompany',
    businessEntityOther: null,
    telephone: null,
    fax: null,
    physicalAddress: null,
    physicalCode: null,
    postalAddress: null,
    postalCode: null,
    firstNames: 'Tau',
    surname: 'Mahlangu',
    knownAs: null,
    title: 'Mr',
    titleOther: null,
    identityNumberType: 'SouthAfricanId',
    identityNumber: '8001015009087',
    dateOfBirth: '1980-01-01',
    highestQualification: null,
    dateOfEmployment: null,
    statusInFsp: 'KeyIndividualPrincipal',
    cellPhone: '0820000000',
    directOfficeNumber: null,
    directFax: null,
    email: 'tau.example@example.org',
    assistantEmail: null,
    assistantFullNames: null,
    assistantIdentityNumberType: null,
    assistantIdentityNumber: null,
    membershipNumber: null,
    decisionReason: null,
    decidedByUserId: null,
    decidedAt: null,
    correctionTaskId: null,
    isEditable: false,
    existingBrokerage: null,
    existingBroker: null,
    extraction: null,
    fieldExtractions: [],
    documents: [
      { code: 'MEMBERSHIP_FORM', name: 'Membership form', documentTypeId: null, required: false, uploaded: true, fileName: 'Membership_Form_Mahlangu.pdf' },
      { code: 'FSP_CERTIFICATE', name: 'FSP Registration Certificate', documentTypeId: null, required: true, uploaded: true, fileName: 'FSP_certificate_51904 - all pages.pdf' },
      { code: 'ID_COPY', name: 'Broker ID copy', documentTypeId: null, required: true, uploaded: false, fileName: null },
    ],
    ...overrides,
  }
}

const QUEUE_PATH = '/api/membership/review-queue'

function queueItem(overrides: Partial<MembershipQueueItem> = {}): MembershipQueueItem {
  return {
    caseId: CASE_ID,
    caseNumber: 'MB-26-00027',
    title: 'Membership: Tau Mahlangu Financial',
    receivedAt: '2026-10-20T08:00:00Z',
    caseStatus: 'NotYetStarted',
    applicationId: '00000000-0000-4000-8000-0000000000e1',
    applicantName: 'Tau Mahlangu',
    brokerageName: 'Tau Mahlangu Financial',
    status: 'SubmittedToBim',
    reviewState: 'New',
    version: 4,
    ...overrides,
  }
}

const QUEUE = {
  items: [
    queueItem(),
    queueItem({
      caseId: '00000000-0000-4000-8000-0000000000c2',
      caseNumber: 'MB-26-00028',
      applicantName: 'Pieter van Wyk',
      brokerageName: 'Van Wyk Brokers',
      status: 'CorrectionRequested',
      reviewState: 'CorrectionSent',
      caseStatus: 'InProgress',
    }),
    queueItem({ caseId: '00000000-0000-4000-8000-0000000000c3', caseNumber: 'MB-26-00029', applicantName: 'Sipho Nkosi', brokerageName: null, reviewState: 'AwaitingReview', caseStatus: 'InProgress' }),
  ],
  nextCursor: null,
  total: 3,
}

const CAPTURER_ID = '00000000-0000-4000-8000-0000000000a1'
const OTHER_ASSISTANT_ID = '00000000-0000-4000-8000-0000000000a2'
const CANDIDATES = {
  items: [
    { userId: CAPTURER_ID, displayName: 'Gugu Assistant', role: 'ExecutiveAssistant' },
    { userId: OTHER_ASSISTANT_ID, displayName: 'Lerato Other', role: 'ExecutiveAssistant' },
  ],
  nextCursor: null,
  capturer: { userId: CAPTURER_ID, displayName: 'Gugu Assistant', role: 'ExecutiveAssistant' },
}

async function open(options: { permissions?: string[]; id?: string } = {}) {
  seedSession(sampleMe({ permissions: options.permissions ?? PERMISSIONS }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(options.id === '' ? '/membership/review' : `/membership/review/${options.id ?? CASE_ID}`)
  const wrapper = mount(MembershipReviewView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function api(read: () => MembershipApplicationView, extra: (path: string, body?: unknown) => unknown = () => undefined) {
  return installFakeApi((path, body) => {
    if (path.startsWith(QUEUE_PATH)) {
      return QUEUE
    }
    const handled = extra(path, body)
    return handled === undefined ? read() : handled
  })
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

function dialogButton(label: string) {
  return Array.from(document.body.querySelectorAll<HTMLButtonElement>('dialog button')).find((item) => item.textContent.trim() === label)
}

async function typeReason(text: string) {
  const area = document.body.querySelector<HTMLTextAreaElement>('dialog textarea')
  if (area === null) {
    throw new Error('no reason field')
  }
  area.value = text
  area.dispatchEvent(new Event('input'))
  await flushPromises()
}

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => {
    wrapper.unmount()
  })
})

describe('MembershipReviewView', () => {
  it('Review_Loading_ShowsTheLoadingState', async () => {
    seedSession(sampleMe({ permissions: PERMISSIONS }))
    installFakeApi(() => new Promise(() => undefined))
    const router = createAppRouter(createMemoryHistory())
    await router.push(`/membership/review/${CASE_ID}`)
    const wrapper = mount(MembershipReviewView, { global: { plugins: [router] } })
    mounted.push(wrapper)
    expect(wrapper.text()).toContain('Loading')
  })

  it('E08_AC02_TheBimOpensTheSubmittedApplication_WithDetailsChecksAndTheQueue', async () => {
    const fake = api(() => application())
    const wrapper = await open()
    expect(wrapper.text()).toContain('Tau Mahlangu Financial')
    expect(wrapper.text()).toContain('Submitted to BIM')
    expect(wrapper.text()).toContain('Tau Mahlangu')
    expect(wrapper.text()).toContain('51904')
    expect(wrapper.text()).toContain('Durban')
    // Figma frame 10: each document by its name, the membership form first, with the uploaded file's name under it.
    expect(wrapper.findAll('.checks__title').map((item) => item.text())).toEqual([
      'FSP number 51904 recorded on the application',
      'Membership form',
      'FSP Registration Certificate',
      'Broker ID copy',
    ])
    expect(wrapper.text()).toContain('Membership_Form_Mahlangu.pdf')
    expect(wrapper.text()).toContain('FSP_certificate_51904 - all pages.pdf')
    expect(wrapper.text()).not.toContain('(required)')
    expect(wrapper.text()).toContain('Missing: request it before approval')
    expect(wrapper.text()).toContain('Allocated when the application is approved')
    expect(button(wrapper, 'Approve membership')).toBeDefined()
    expect(button(wrapper, 'Request correction')).toBeDefined()
    expect(button(wrapper, 'Reject')).toBeDefined()
    expect(fake.get.mock.calls.map(([path]) => path)).toContain(QUEUE_PATH)
    expect(wrapper.text()).toContain('MB-26-00027')
  })

  it('IFALink_3uc_TheQueue_ShowsTheApplicantReceivedDateAndCaseStatus_OfEachApplication', async () => {
    api(() => application())
    const wrapper = await open({ id: '' })
    // Figma frame 10: "Membership cases assigned to me (n)", a table of applicant, received and status.
    expect(wrapper.get('#queue-heading').text()).toBe('Membership cases assigned to me (3)')
    expect(wrapper.findAll('.queue__table th').map((cell) => cell.text())).toEqual(['Applicant', 'Received', 'Status'])
    const rows = wrapper.findAll('.queue__row')
    expect(rows).toHaveLength(3)
    expect(rows[0]?.find('.queue__title').text()).toBe('Tau Mahlangu Financial')
    expect(rows[0]?.find('.queue__avatar').text()).toBe('TM')
    expect(rows[0]?.text()).toContain('MB-26-00027')
    expect(rows[0]?.text()).toContain('20 Oct 2026')
    expect(rows[0]?.find('.status-pill').text()).toBe('Not Yet Started')
    expect(rows[1]?.find('.queue__title').text()).toBe('Van Wyk Brokers')
    expect(rows[1]?.find('.status-pill').text()).toBe('Correction requested')
    // Without the brokerage's name the applicant names the row.
    expect(rows[2]?.find('.queue__title').text()).toBe('Sipho Nkosi')
    expect(rows[2]?.find('.status-pill').text()).toBe('In Progress')
  })

  it('IFALink_3uc_LoadMore_AppendsTheNextPage_WithTheCursor', async () => {
    const second = queueItem({ caseId: '00000000-0000-4000-8000-0000000000c9', caseNumber: 'MB-26-00099', applicantName: 'Late Applicant', brokerageName: 'Late Applicant Brokers' })
    const fake = installFakeApi((path) => {
      if (path === QUEUE_PATH) {
        return { items: [queueItem()], nextCursor: 'next-page', total: 2 }
      }
      if (path.startsWith(QUEUE_PATH)) {
        return { items: [second], nextCursor: null, total: 2 }
      }
      return application()
    })
    const wrapper = await open({ id: '' })
    expect(wrapper.text()).not.toContain('Late Applicant')
    await button(wrapper, 'Load more')?.trigger('click')
    await flushPromises()
    expect(fake.get.mock.calls.map(([path]) => path)).toContain(`${QUEUE_PATH}?cursor=next-page`)
    expect(wrapper.findAll('.queue__item')).toHaveLength(2)
    expect(wrapper.text()).toContain('Late Applicant')
    expect(button(wrapper, 'Load more')).toBeUndefined()
    expect(wrapper.get('#queue-heading').text()).toBe('Membership cases assigned to me (2)')
  })

  it('IFALink_3uc_TheQueueFails_ShowsARetryableError', async () => {
    let failing = true
    installFakeApi((path) => {
      if (path.startsWith(QUEUE_PATH)) {
        if (failing) {
          throw problem(500, '', 'Queue down')
        }
        return QUEUE
      }
      return application()
    })
    const wrapper = await open({ id: '' })
    const alert = wrapper.get('.queue [role="alert"]')
    expect(alert.text()).toContain('Queue down')
    failing = false
    await alert.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.queue__item')).toHaveLength(3)
  })

  it('IFALink_kac_AnUndecidedApplication_WarnsOfTheExistingBrokerage_AnApprovedOneDoesNot', async () => {
    const existing = { exists: true, brokerageId: '00000000-0000-4000-8000-0000000000b1', code: 'BRG0001', name: 'Existing Brokerage' }
    api(() => application({ existingBrokerage: existing }))
    const undecided = await open()
    expect(undecided.text()).toContain('already registered: Existing Brokerage (BRG0001)')
    expect(undecided.text()).toContain('Check it before approval')

    api(() => application({ status: 'Approved', existingBrokerage: existing }))
    const approved = await open()
    expect(approved.text()).not.toContain('already registered')
    expect(approved.text()).not.toContain('Check it before approval')
  })

  it('E08_R11_IFALink_k4d_AnUndecidedApplication_WarnsOfTheExistingBroker_ThatAnInactiveOneIsReactivated_AndADecidedOneDoesNot', async () => {
    const broker = {
      exists: true,
      brokerId: '00000000-0000-4000-8000-0000000000c1',
      code: 'BRK0001',
      name: 'Smith, Sam',
      hasMembershipNumber: false,
      branchDiffers: true,
      brokerageDiffers: true,
      branchId: '00000000-0000-4000-8000-0000000000c2',
      branchName: 'Durban',
      brokerageId: '00000000-0000-4000-8000-0000000000c3',
      isActive: false,
    }
    api(() => application({ existingBroker: broker }))
    const inactive = await open()
    expect(inactive.text()).toContain('A broker with this identity number already exists: Smith, Sam (BRK0001).')
    expect(inactive.text()).toContain('The broker keeps its own branch and brokerage (Durban).')
    expect(inactive.text()).toContain('The broker is inactive and will be reactivated on approval.')

    api(() => application({ existingBroker: { ...broker, isActive: true, branchDiffers: false, brokerageDiffers: false } }))
    const active = await open()
    expect(active.text()).toContain('Approval links the application to this broker and updates its details.')
    expect(active.text()).not.toContain('reactivated')
    expect(active.text()).not.toContain('keeps its own')

    // A reviewer who may not see the broker learns only that it exists.
    const hidden = { ...broker, brokerId: null, code: null, name: null, branchDiffers: null, brokerageDiffers: null, branchId: null, branchName: null, brokerageId: null, isActive: null }
    api(() => application({ existingBroker: hidden }))
    const unseen = await open()
    expect(unseen.text()).toContain('A broker with this identity number already exists.')
    expect(unseen.text()).not.toContain('reactivated')

    api(() => application({ existingBroker: { ...broker, hasMembershipNumber: true } }))
    const member = await open()
    expect(member.text()).toContain('The broker already holds a membership number, so the application cannot be approved.')

    api(() => application({ status: 'Approved', existingBroker: broker }))
    const approved = await open()
    expect(approved.text()).not.toContain('already exists')
  })

  it('Review_NoCaseChosen_ShowsTheQueueAndAPrompt', async () => {
    api(() => application())
    const wrapper = await open({ id: '' })
    expect(wrapper.text()).toContain('Choose an application to review.')
    expect(wrapper.text()).toContain('MB-26-00027')
  })

  it('Review_NoApplicationsAssigned_ShowsTheEmptyQueue', async () => {
    installFakeApi((path) => (path.startsWith(QUEUE_PATH) ? { items: [], nextCursor: null, total: 0 } : application()))
    const wrapper = await open()
    expect(wrapper.text()).toContain('No Membership applications are awaiting your review.')
  })

  it('Review_ReadFails_ShowsRetryableError', async () => {
    let failing = true
    const fake = installFakeApi((path) => {
      if (path.startsWith(QUEUE_PATH)) {
        return QUEUE
      }
      if (failing) {
        throw problem(500, '', 'Boom')
      }
      return application()
    })
    const wrapper = await open()
    const alert = wrapper.get('.detail [role="alert"]')
    expect(alert.text()).toContain('Boom')
    failing = false
    await alert.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Tau Mahlangu Financial')
    expect(fake.get.mock.calls.filter(([path]) => path === `/api/cases/${CASE_ID}/membership`)).toHaveLength(2)
  })

  it('Review_CaseNotFound_ShowsTheNotFoundMessage', async () => {
    api(() => {
      throw problem(404, 'membership.not-found', 'The membership case was not found.')
    })
    const wrapper = await open()
    expect(wrapper.text()).toContain('Membership case not found')
  })

  it('Review_NoApplicationCaptured_ShowsTheEmptyState', async () => {
    api(() => application({ exists: false, id: null, version: null }))
    const wrapper = await open()
    expect(wrapper.text()).toContain('No membership application has been captured for this case.')
  })

  it('E08_AC07_WithoutMembershipReview_TheRouteIsNotPermitted', async () => {
    const session = useSessionStore()
    installFakeApi(() => sampleMe({ permissions: ['system.access', 'content.view'] }))
    const router = createAppRouter(createMemoryHistory())
    installSessionGuard(router, { auth: fakeAuth(), session })
    await router.push(`/membership/review/${CASE_ID}`)
    expect(router.currentRoute.value.name).toBe('not-permitted')
  })

  it('E08_AC07_WithoutMembershipReview_TheActionsAreHidden', async () => {
    api(() => application())
    const wrapper = await open({ permissions: ['content.view'] })
    expect(button(wrapper, 'Approve membership')).toBeUndefined()
    expect(button(wrapper, 'Request correction')).toBeUndefined()
    expect(button(wrapper, 'Reject')).toBeUndefined()
  })

  it('E08_AC07_AnApplicationNotUnderReview_HasNoActions_AndShowsTheDecisionReason', async () => {
    api(() => application({ status: 'Rejected', decisionReason: 'Not a registered FSP' }))
    const wrapper = await open()
    expect(wrapper.text()).toContain('Rejected')
    expect(wrapper.text()).toContain('Reason: Not a registered FSP')
    expect(button(wrapper, 'Approve membership')).toBeUndefined()
    expect(button(wrapper, 'Reject')).toBeUndefined()
  })

  it('E08_AC04_Approve_SendsTheVersion_AndShowsTheOutcome', async () => {
    const fake = api(() => application(), (path) => (path.endsWith('/approve') ? application({ status: 'Approved', version: 5 }) : undefined))
    const wrapper = await open()
    await button(wrapper, 'Approve membership')?.trigger('click')
    await flushPromises()
    dialogButton('Approve membership')?.click()
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/membership/approve`, { version: 4 })
    expect(wrapper.text()).toContain('The membership is approved.')
    expect(button(wrapper, 'Approve membership')).toBeUndefined()
  })

  it('E08_AC03_RequestCorrection_NeedsAReason_AndSendsItForTheCapturer_ChosenByDefault', async () => {
    const fake = api(
      () => application(),
      (path) => (path.endsWith('/request-correction') ? application({ status: 'CorrectionRequested', version: 5 }) : path.includes('/correction-candidates?') ? CANDIDATES : undefined),
    )
    const wrapper = await open()
    await button(wrapper, 'Request correction')?.trigger('click')
    await flushPromises()
    expect(fake.get.mock.calls.map(([path]) => path)).toContain(`/api/cases/${CASE_ID}/membership/correction-candidates?limit=1`)
    expect(document.body.querySelector('dialog .picker__chip')?.textContent).toContain('Gugu Assistant')
    expect(dialogButton('Request correction')?.disabled).toBe(true)
    // Figma frame 10c: the dialog names the applicant and the General Assistant, and what to correct is 10 to 500 characters.
    const dialog = document.body.querySelector('dialog')
    expect(dialog?.querySelector('h2')?.textContent.trim()).toBe('Request a correction of the application of T. Mahlangu (Tau Mahlangu Financial)')
    expect(dialog?.textContent).toContain(
      'A task "Capture corrections" is added to the case for Gugu Assistant (General Assistant), who captured the application. The case stays In Progress.',
    )
    expect(dialog?.querySelector('label[for$="-reason"]')?.textContent).toBe('What to correct (required)')
    expect(dialog?.textContent).toContain('Required. Between 10 and 500 characters.')
    expect(dialog?.textContent).toContain('Describe what the General Assistant must correct.')
    expect(dialog?.querySelector('textarea')?.getAttribute('maxlength')).toBe('500')
    await typeReason('Too short')
    expect(dialogButton('Request correction')?.disabled).toBe(true)
    await typeReason('Bank letter is out of date')
    dialogButton('Request correction')?.click()
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/membership/request-correction`, { version: 4, reason: 'Bank letter is out of date', assigneeUserId: CAPTURER_ID })
    expect(wrapper.text()).toContain('Correction requested')
  })

  it('IFALink_oeo_RequestCorrection_WithoutADefault_NeedsAGeneralAssistant_ChosenFromThePicker', async () => {
    const fake = api(
      () => application(),
      (path) => (path.endsWith('/request-correction') ? application({ status: 'CorrectionRequested', version: 5 }) : path.includes('/correction-candidates?') ? { ...CANDIDATES, capturer: null } : undefined),
    )
    const wrapper = await open()
    await button(wrapper, 'Request correction')?.trigger('click')
    await flushPromises()
    expect(document.body.querySelector('dialog .picker__chip')).toBeNull()
    await typeReason('Bank letter is out of date')
    expect(dialogButton('Request correction')?.disabled).toBe(true)

    const input = document.body.querySelector<HTMLInputElement>('dialog input[role="combobox"]')
    input?.dispatchEvent(new Event('focus'))
    await flushPromises()
    const option = Array.from(document.body.querySelectorAll<HTMLElement>('dialog [role="option"]')).find((item) => item.textContent.includes('Lerato Other'))
    expect(option).toBeDefined()
    option?.click()
    await flushPromises()
    expect(dialogButton('Request correction')?.disabled).toBe(false)
    dialogButton('Request correction')?.click()
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/membership/request-correction`, { version: 4, reason: 'Bank letter is out of date', assigneeUserId: OTHER_ASSISTANT_ID })
  })

  it('IFALink_oeo_RequestCorrection_WhenTheDefaultLookupFails_ShowsAChooseAGeneralAssistantHint', async () => {
    api(
      () => application(),
      (path) => {
        if (path.endsWith('/correction-candidates?limit=1')) {
          throw new Error('lookup failed')
        }
        return path.includes('/correction-candidates?') ? { ...CANDIDATES, items: [], capturer: null } : undefined
      },
    )
    const wrapper = await open()
    await button(wrapper, 'Request correction')?.trigger('click')
    await flushPromises()
    expect(document.body.querySelector('dialog')?.textContent).toContain('Choose a General Assistant')
    expect(document.body.querySelector('dialog .picker__chip')).toBeNull()
    expect(dialogButton('Request correction')?.disabled).toBe(true)
  })

  it('E08_AC09_Reject_NeedsAReason', async () => {
    const fake = api(() => application(), (path) => (path.endsWith('/reject') ? application({ status: 'Rejected', decisionReason: 'Not eligible', version: 5 }) : undefined))
    const wrapper = await open()
    await button(wrapper, 'Reject')?.trigger('click')
    await flushPromises()
    // Figma frame 10b.
    const dialog = document.body.querySelector('dialog')
    expect(dialog?.querySelector('h2')?.textContent.trim()).toBe('Reject the membership application of T. Mahlangu (Tau Mahlangu Financial)')
    expect(dialog?.textContent).toContain('The case is completed with the outcome Rejected. No membership number is allocated and no broker or brokerage is created.')
    expect(dialog?.textContent).toContain('Required. Between 10 and 500 characters.')
    expect(dialog?.textContent).toContain('Enter the reason for the rejection.')
    expect(dialogButton('Reject application')?.disabled).toBe(true)
    dialogButton('Reject application')?.click()
    await flushPromises()
    expect(fake.post).not.toHaveBeenCalled()
    await typeReason('Not eligible')
    dialogButton('Reject application')?.click()
    await flushPromises()
    expect(fake.post).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/membership/reject`, { version: 4, reason: 'Not eligible' })
    expect(wrapper.text()).toContain('Reason: Not eligible')
  })

  it('E08_AC09_Reject_TheApisReasonRefusal_IsShownInTheDialog', async () => {
    const fake = api(() => application())
    fake.post.mockImplementation(() => Promise.reject(problem(400, 'validation.failed', 'bad', { reason: ['Reason must be at most 1000 characters.'] })))
    const wrapper = await open()
    await button(wrapper, 'Reject')?.trigger('click')
    await flushPromises()
    await typeReason('x')
    expect(dialogButton('Reject application')?.disabled).toBe(true)
    await typeReason('Not eligible for membership')
    dialogButton('Reject application')?.click()
    await flushPromises()
    expect(document.body.querySelector('dialog [role="alert"]')?.textContent).toContain('Reason must be at most 1000 characters.')
  })

  it('Review_AStaleVersion_AsksToReload', async () => {
    const fake = api(() => application())
    fake.post.mockImplementation(() => Promise.reject(problem(409, 'concurrency.stale', 'stale')))
    const wrapper = await open()
    await button(wrapper, 'Approve membership')?.trigger('click')
    await flushPromises()
    dialogButton('Approve membership')?.click()
    await flushPromises()
    expect(document.body.querySelector('dialog [role="alert"]')?.textContent).toContain('Reload the page')
  })

  it('Review_NotUnderReview_IsShownAsAMessage', async () => {
    const fake = api(() => application())
    fake.post.mockImplementation(() => Promise.reject(problem(409, 'membership.not-under-review', 'x')))
    const wrapper = await open()
    await button(wrapper, 'Approve membership')?.trigger('click')
    await flushPromises()
    dialogButton('Approve membership')?.click()
    await flushPromises()
    expect(document.body.querySelector('dialog [role="alert"]')?.textContent).toContain('no longer under review')
  })
})

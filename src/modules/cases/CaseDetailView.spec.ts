import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { problem } from '../../test/api'
import { FAKE_USER_ID, sampleMe, seedSession } from '../../test/session'
import { caseView, CANDIDATE_USER_ID, COMMENT, DETAIL_CASE_ID, HISTORY_ENTRY, installDetailApi, OTHER_USER_ID, QUEUE_ID, TASK_BREACHED_DONE, TASK_DONE, TASK_ONE, TASK_SET, TASK_TWO } from './detailFixtures'
import CaseDetailView from './CaseDetailView.vue'

const ALL = ['content.view', 'case.update', 'case.reassign', 'case.complete.override', 'task.execute', 'task.manage', 'audit.view']
const mounted: VueWrapper[] = []
const BROKER_ID = '00000000-0000-4000-8000-000000000b01'

async function open(permissions: string[] = ALL, url = `/cases/${DETAIL_CASE_ID}`) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(url)
  const wrapper = mount(CaseDetailView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

async function click(wrapper: VueWrapper, label: string): Promise<void> {
  const target = button(wrapper, label)
  expect(target, label).toBeDefined()
  await target?.trigger('click')
  await flushPromises()
}

function type(wrapper: VueWrapper, label: string, value: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for') ?? ''
  return wrapper.get(`[id="${id}"]`).setValue(value)
}

async function choose(wrapper: VueWrapper, name: string): Promise<void> {
  await wrapper.get('dialog input[role="combobox"]').trigger('focus')
  await flushPromises()
  const option = wrapper.findAll('[role="option"]').find((item) => item.text().startsWith(name))
  expect(option, name).toBeDefined()
  await option?.trigger('click')
}

describe('CaseDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('CaseDetail_PolicyReference_LinksToThePolicyView', async () => {
    installDetailApi()
    const { wrapper } = await open()

    const link = wrapper.get('.info a')
    expect(link.text()).toBe('POL-0001')
    expect(link.attributes('href')).toBe('/policies/00000000-0000-4000-8000-000000000e01')
  })

  it('IFALink_w7r_CaseDetail_BrokerName_LinksToTheBrokerProfile_ForAUserWhoMayOpenIt', async () => {
    installDetailApi({ record: caseView({ brokerId: BROKER_ID }) })
    const { wrapper } = await open()

    const link = wrapper.findAll('.info a').find((item) => item.text() === 'Example Brokers')
    expect(link?.attributes('href')).toBe(`/brokers/${BROKER_ID}`)
  })

  it('IFALink_w7r_CaseDetail_BrokerName_IsPlainText_WithoutContentView_OrWithoutABroker', async () => {
    installDetailApi({ record: caseView({ brokerId: BROKER_ID }) })
    const withoutRight = await open(ALL.filter((code) => code !== 'content.view'))
    expect(withoutRight.wrapper.findAll('.info a').find((item) => item.text() === 'Example Brokers')).toBeUndefined()
    expect(withoutRight.wrapper.get('.info').text()).toContain('Example Brokers')

    installDetailApi({ record: caseView({ brokerId: null, brokerName: null }) })
    const none = await open()
    expect(none.wrapper.findAll('.info a').some((item) => item.attributes('href')?.startsWith('/brokers/') === true)).toBe(false)
  })

  it('CaseDetail_MembershipCase_LinksToTheMembershipApplication', async () => {
    installDetailApi({ record: caseView({ caseType: 'Membership' }) })
    const { wrapper } = await open()

    const link = wrapper.findAll('a').find((item) => item.text() === 'Membership application')
    expect(link?.attributes('href')).toBe(`/cases/${DETAIL_CASE_ID}/membership`)
  })

  it('CaseDetail_Loaded_ShowsHeaderInformationAndTasks', async () => {
    installDetailApi()
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('NB-26-00021: Example application')
    expect(wrapper.find('.back-button').exists()).toBe(true)
    expect(wrapper.get('.summary').text()).toContain('New Business')
    expect(wrapper.get('.summary').text()).toContain('In Progress')
    expect(wrapper.get('.summary').text()).toContain('Normal priority')
    const info = wrapper.get('.info').text()
    for (const text of ['POL-0001', 'P-0001', 'A Example', 'Example Brokers', 'Example Branch', 'Sam Example', 'Cindy Example', 'Max Example', 'Ada Example', 'Normal', '2 open tasks, next due 30 Oct 2026, 1 past due date']) {
      expect(info).toContain(text)
    }
    expect(wrapper.get('.summary').text()).toContain('Assigned to Ada Example')
    expect(wrapper.get('.summary').text()).toContain('by Cleo Example')
    expect(info).not.toContain('Another user')
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Tasks (3)', 'Application', 'Documents', 'Comments', 'History'])
    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
    expect(wrapper.text()).toContain('Tasks (3)')
    expect(wrapper.text()).toContain('2 business days')
    expect(wrapper.text()).toContain('Past due date')
    expect(wrapper.text()).not.toContain('hour')
  })

  it('CaseDetail_BreachedTask_ShowsBadgeEvenWhenClosedAndNoneOnOthers', async () => {
    installDetailApi({ tasks: [TASK_ONE, TASK_BREACHED_DONE] })
    const { wrapper } = await open()

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.text()).not.toContain('SLA breached')
    expect(rows[1]?.text()).toContain('SLA breached')
    expect(rows[1]?.text()).toContain('Completed')
  })

  it('CaseDetail_ServicingCase_HasNoApplicationTab', async () => {
    installDetailApi({ record: caseView({ caseType: 'Servicing', policyId: null }) })
    const { wrapper } = await open()

    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).not.toContain('Application')
    expect(button(wrapper, 'Close as NTU')).toBeUndefined()
  })

  it('CaseDetail_NotFound_ShowsCaseNotFound', async () => {
    const api = installDetailApi()
    api.get.mockRejectedValue(problem(404, 'case.not-found', 'The case was not found.'))
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('Case not found')
  })

  it('CaseDetail_LoadFails_OffersRetry', async () => {
    const api = installDetailApi()
    api.get.mockRejectedValueOnce(problem(500, 'server.error', 'The service is unavailable.'))
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The service is unavailable.')
    await click(wrapper, 'Try again')
    expect(wrapper.get('h1').text()).toContain('NB-26-00021')
  })

  it('E04_R09_CaseDetail_TabCountsFromTheApi_ShowOnTheDocumentsCommentsAndHistoryTabs', async () => {
    const api = installDetailApi({ tabCounts: { documents: 4, comments: 2, history: 17 } })
    const { wrapper } = await open()

    expect(api.get).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/tab-counts`, undefined)
    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Tasks (3)', 'Application', 'Documents (4)', 'Comments (2)', 'History (17)'])
  })

  it('E04_R09_CaseDetail_TabCountsRefused_LeavesTheTabsWithoutCountsAndThePageWorking', async () => {
    installDetailApi()
    const { wrapper } = await open()

    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(['Tasks (3)', 'Application', 'Documents', 'Comments', 'History'])
    expect(wrapper.get('h1').text()).toContain('NB-26-00021')
  })

  it('E04_R09_CaseDetail_CommentAdded_ReadsTheTabCountsAgain', async () => {
    const api = installDetailApi({ tabCounts: { documents: 0, comments: 1, history: 1 } }, () => COMMENT)
    const { wrapper } = await open(ALL, `/cases/${DETAIL_CASE_ID}?tab=comments`)
    const reads = () => api.get.mock.calls.filter(([path]) => path.endsWith('/tab-counts')).length
    expect(reads()).toBe(1)

    await type(wrapper, 'Add a comment', 'Called the client.')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(reads()).toBe(2)
  })

  it('IFALink_kd7_CaseComments_TypedText_IsReportedUntilPostedOrTheTabIsLeft', async () => {
    installDetailApi({ tabCounts: { documents: 0, comments: 1, history: 1 } }, () => COMMENT)
    const { wrapper } = await open(ALL, `/cases/${DETAIL_CASE_ID}?tab=comments`)
    expect(hasUnsavedChanges()).toBe(false)

    await type(wrapper, 'Add a comment', '   ')
    expect(hasUnsavedChanges()).toBe(false)
    await type(wrapper, 'Add a comment', 'Called the client.')
    expect(hasUnsavedChanges()).toBe(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)

    await type(wrapper, 'Add a comment', 'Another note.')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('CaseDetail_TabsAreKeptInTheRouteQuery', async () => {
    installDetailApi()
    const { wrapper, router } = await open()

    await click(wrapper, 'Comments')
    expect(router.currentRoute.value.query['tab']).toBe('comments')
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Comments')
    expect(wrapper.text()).toContain(COMMENT.commentText)

    await click(wrapper, 'Documents')
    expect(wrapper.text()).toContain('There are no documents on this case yet.')
    await click(wrapper, 'Application')
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Application')
    expect(wrapper.get('[role="tabpanel"]').attributes('id')).toBe('case-panel-application')
  })

  it('K13_CaseLegalHold_PlacedThenTheTabIsLeftAndOpenedAgain_OffersRelease', async () => {
    installDetailApi({}, (path) => (path.endsWith('/legal-hold') ? { onHold: true } : caseView()))
    const { wrapper } = await open([...ALL, 'document.legalhold.manage'])
    await click(wrapper, 'Documents')
    expect(button(wrapper, 'Release case legal hold')).toBeUndefined()

    await click(wrapper, 'Place case on legal hold')
    await wrapper.get('dialog textarea').setValue('Litigation')
    await click(wrapper, 'Place legal hold')
    expect(button(wrapper, 'Release case legal hold')).toBeDefined()

    await click(wrapper, 'Comments')
    await click(wrapper, 'Documents')
    expect(button(wrapper, 'Release case legal hold')).toBeDefined()
    expect(button(wrapper, 'Place case on legal hold')).toBeUndefined()

    await click(wrapper, 'Release case legal hold')
    await click(wrapper, 'Release legal hold')
    await click(wrapper, 'Comments')
    await click(wrapper, 'Documents')
    expect(button(wrapper, 'Place case on legal hold')).toBeDefined()
    expect(button(wrapper, 'Release case legal hold')).toBeUndefined()
  })

  it('CaseDetail_ArrowKeysMoveBetweenTabs', async () => {
    installDetailApi()
    const { wrapper, router } = await open()

    await wrapper.get('#case-tab-tasks').trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(router.currentRoute.value.query['tab']).toBe('application')
  })

  it('CaseDetail_History_ShowsAuditEventsWithFieldChanges', async () => {
    const api = installDetailApi()
    const { wrapper } = await open(['content.view'], `/cases/${DETAIL_CASE_ID}?tab=history`)

    expect(api.get).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/history?limit=25`, { signal: expect.any(AbortSignal) })
    expect(wrapper.text()).toContain('Updated case')
    expect(wrapper.text()).toContain('by Ada Example')
    expect(wrapper.text()).toContain('Reason: Covering leave')
    const rows = wrapper.findAll('.history__changes tbody tr')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.text()).toContain('AssigneeUserId')
    expect(rows[0]?.text()).toContain('Changed')
  })

  it('CaseDetail_History_LabelsCommentAndAssignmentEventsInPlainWords', async () => {
    const entry = (id: string, entityType: string, action: string, afterValues: string | null) => ({ ...HISTORY_ENTRY, id, entityType, action, beforeValues: null, afterValues, reason: null })
    installDetailApi({
      history: [
        entry('00000000-0000-4000-8000-000000000b11', 'CaseComment', 'Created', '{"CommentText":"Client called."}'),
        entry('00000000-0000-4000-8000-000000000b12', 'CaseAssignment', 'Created', '{"Action":"Reassigned"}'),
        entry('00000000-0000-4000-8000-000000000b13', 'CaseAssignment', 'Created', '{"Action":"Assigned"}'),
        entry('00000000-0000-4000-8000-000000000b14', 'CaseAssignment', 'Created', '{"Action":"Claimed"}'),
        entry('00000000-0000-4000-8000-000000000b15', 'CaseAssignment', 'Created', '{"Action":"Released"}'),
        entry('00000000-0000-4000-8000-000000000b16', 'CaseAssignment', 'Created', null),
        entry('00000000-0000-4000-8000-000000000b17', 'CaseRecord', 'Updated', null),
      ],
    })
    const { wrapper } = await open(['content.view'], `/cases/${DETAIL_CASE_ID}?tab=history`)

    expect(wrapper.findAll('.history__title strong').map((item) => item.text())).toEqual([
      'Comment added',
      'Reassigned',
      'Assigned',
      'Claimed',
      'Released',
      'Assignment recorded',
      'Updated case',
    ])
  })

  it('CaseDetail_HistoryEmpty_ShowsEmptyState', async () => {
    installDetailApi({ history: [] })
    const { wrapper } = await open(['content.view'], `/cases/${DETAIL_CASE_ID}?tab=history`)

    expect(wrapper.text()).toContain('Nothing has been recorded for this case yet.')
  })

  it('CaseDetail_ReadOnlyUser_SeesNoActions', async () => {
    installDetailApi()
    const { wrapper } = await open(['content.view'])

    for (const label of ['Reassign', 'Complete case', 'Start case', 'Close as NTU', 'Reopen case', 'Start', 'Complete', 'Cancel']) {
      expect(button(wrapper, label), label).toBeUndefined()
    }
  })

  it('BRS17_CaseDetail_ACaseNoUserHolds_OffersNoClaimOrRelease_AndShowsNoQueue', async () => {
    // Was: a case waiting in a queue is claimed and released here (E04-R16). Q LINK, 28 November 2026: no queue-based
    // allocation; a case recorded in a queue before then (the API still names it) shows as unassigned.
    installDetailApi({ record: caseView({ assigneeUserId: null, assigneeName: null, ...{ queueId: QUEUE_ID, queueName: 'Example Queue' } }) })
    const { wrapper } = await open(['content.view', 'case.update', 'case.reassign'])

    expect(button(wrapper, 'Claim')).toBeUndefined()
    expect(button(wrapper, 'Release')).toBeUndefined()
    expect(wrapper.text()).not.toContain('Example Queue')
    expect(wrapper.text()).not.toContain('Queue')
    expect(wrapper.get('.summary').text()).toContain('Unassigned')
  })

  it('CaseDetail_Reassign_PostsReasonUserAndTaskOptionThenShowsLatest', async () => {
    const api = installDetailApi({}, () => caseView({ assigneeUserId: CANDIDATE_USER_ID, assigneeName: 'Sam Example', version: 5 }))
    const { wrapper } = await open()

    await click(wrapper, 'Reassign')
    expect(wrapper.get('dialog').text()).toContain('Also reassign open tasks held by the previous assignee')
    const confirm = wrapper.findAll('dialog button').find((item) => item.text() === 'Reassign')
    expect(confirm?.attributes('disabled')).toBeDefined()

    await choose(wrapper, 'Sam Example')
    await type(wrapper, 'Reason for reassigning', 'Covering leave')
    await confirm?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/reassign`, {
      version: 4,
      assigneeUserId: CANDIDATE_USER_ID,
      reason: 'Covering leave',
      alsoReassignOpenTasks: true,
    })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('The case was reassigned.')
    expect(wrapper.get('.summary').text()).toContain('Assigned to Sam Example')
  })

  it('CaseDetail_ReassignTickBoxCleared_SendsFalse', async () => {
    const api = installDetailApi()
    const { wrapper } = await open()

    await click(wrapper, 'Reassign')
    await choose(wrapper, 'Sam Example')
    await wrapper.get('dialog input[type="checkbox"]').setValue(false)
    await type(wrapper, 'Reason for reassigning', 'Taking it on')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Reassign')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/reassign`, {
      version: 4,
      assigneeUserId: CANDIDATE_USER_ID,
      reason: 'Taking it on',
      alsoReassignOpenTasks: false,
    })
  })

  it('CaseDetail_StaleVersion_OffersReloadLatestDetails', async () => {
    const api = installDetailApi({}, () => {
      throw problem(409, 'concurrency.stale', 'Changed.')
    })
    const { wrapper } = await open()

    await click(wrapper, 'Complete case')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Complete case')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('changed by someone else')
    const reads = api.get.mock.calls.length
    await click(wrapper, 'Reload latest details')
    expect(api.get.mock.calls.length).toBeGreaterThan(reads)
  })

  it('CaseDetail_CompleteOverOpenTasks_OffersOverrideWithReason', async () => {
    let attempts = 0
    const api = installDetailApi({}, () => {
      attempts += 1
      if (attempts === 1) {
        throw problem(409, 'case.open-tasks', 'The case has open tasks.')
      }
      return caseView({ status: 'Completed', completedAt: '2026-10-27T08:00:00Z', version: 5 })
    })
    const { wrapper } = await open()

    await click(wrapper, 'Complete case')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Complete case')?.trigger('click')
    await flushPromises()
    expect(wrapper.get('dialog').text()).toContain('Complete over open tasks')
    // Frame 24e: the open tasks are listed with their status, counted against all the case's tasks.
    expect(wrapper.get('dialog').text()).toContain(`2 of 3 tasks on ${caseView().caseNumber} are still open.`)
    const listed = wrapper.get('[data-testid="override-open-tasks"]').findAll('li')
    expect(listed.map((item) => item.text())).toEqual([expect.stringContaining(TASK_ONE.title), expect.stringContaining(TASK_TWO.title)])

    await type(wrapper, 'Reason for the override', 'Client withdrew')
    await click(wrapper, 'Complete and cancel 2 tasks')

    expect(api.post).toHaveBeenLastCalledWith(`/api/cases/${DETAIL_CASE_ID}/complete`, { version: 4, override: true, reason: 'Client withdrew' })
    expect(wrapper.get('.summary').text()).toContain('Completed')
    expect(button(wrapper, 'Reopen case')).toBeDefined()
    expect(button(wrapper, 'Reassign')).toBeUndefined()
  })

  it('CaseDetail_CompleteOverOpenTasksWithoutOverride_ListsTheOpenTasks', async () => {
    installDetailApi({}, () => {
      throw problem(409, 'case.open-tasks', 'The case has open tasks.')
    })
    const { wrapper } = await open(['content.view', 'case.update'])

    await click(wrapper, 'Complete case')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Complete case')?.trigger('click')
    await flushPromises()

    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.get('[role="alert"]').text()).toContain('Capture the application, Review the application')
  })

  it.each([
    ['Increase', null, true],
    ['NewBusiness', '00000000-0000-4000-8000-000000000e01', true],
    ['NewBusiness', null, false],
    ['Servicing', null, false],
    ['Quotes', null, false],
  ])('E04_AC19_CaseDetail_CloseAsNtu_%s_Policy%s_IsOffered_%s', async (caseType, policyId, offered) => {
    installDetailApi({ record: caseView({ caseType, policyId }) })
    const { wrapper } = await open()

    expect(button(wrapper, 'Close as NTU') !== undefined).toBe(offered)
  })

  it('CaseDetail_IncreaseClosedAsNtu_ShowsTheNtuReasonAndText', async () => {
    installDetailApi({ record: caseView({ caseType: 'Increase', status: 'Completed', closedAsNtu: true, ntuReasonCategory: 'Other', ntuReasonText: 'Moved away' }) })
    const { wrapper } = await open()

    expect(wrapper.get('.info').text()).toContain('NTU reason')
    expect(wrapper.get('.info').text()).toContain('NTU Other: Moved away')
  })

  it('CaseDetail_NotNtu_ShowsNoNtuReason', async () => {
    installDetailApi()
    const { wrapper } = await open()

    expect(wrapper.get('.info').text()).not.toContain('NTU reason')
  })

  it('CaseDetail_CloseAsNtuOther_NeedsTextAndPostsCategory', async () => {
    const api = installDetailApi({}, () => caseView({ status: 'Completed', closedAsNtu: true, version: 5 }))
    const { wrapper } = await open()

    await click(wrapper, 'Close as NTU')
    const confirm = wrapper.findAll('dialog button').find((item) => item.text() === 'Close as NTU')
    await type(wrapper, 'NTU category', 'Other')
    expect(confirm?.attributes('disabled')).toBeDefined()
    await type(wrapper, 'Reason for NTU Other', 'Moved away')
    await confirm?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/not-taken-up`, { version: 4, ntuReasonCategory: 'Other', ntuReasonText: 'Moved away' })
    expect(wrapper.get('.summary').text()).toContain('Completed')
    expect(wrapper.get('.summary').text()).not.toContain('Completed, NTU')
    expect(wrapper.get('.summary [data-testid="case-ntu-tag"]').text()).toBe('NTU')
  })

  it('CaseDetail_Reopen_PostsReason', async () => {
    const api = installDetailApi({ record: caseView({ status: 'Completed' }) }, () => caseView({ version: 5 }))
    const { wrapper } = await open()

    await click(wrapper, 'Reopen case')
    await type(wrapper, 'Reason for reopening', 'Opened in error')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Reopen case')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/reopen`, { version: 4, reason: 'Opened in error' })
  })

  it('CaseDetail_NotStartedCase_CanBeStarted', async () => {
    const api = installDetailApi({ record: caseView({ status: 'NotYetStarted' }) }, () => caseView({ version: 5 }))
    const { wrapper } = await open()

    await click(wrapper, 'Start case')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Start case')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/start`, { version: 4 })
    expect(wrapper.get('.summary').text()).toContain('In Progress')
  })

  it('Frame23d_StartCase_ConfirmsWithTheStatusChangeTheCaseSlaAndTheDueDateIfStartedNow', async () => {
    const api = installDetailApi(
      {
        record: caseView({
          status: 'NotYetStarted',
          caseType: 'Servicing',
          servicingTypeName: 'Beneficiary change',
          caseSlaBusinessDays: 5,
          dueDateIfStartedNow: '2026-11-06',
        }),
      },
      () => caseView({ version: 5 }),
    )
    const { wrapper } = await open()

    await click(wrapper, 'Start case')

    expect(api.post).not.toHaveBeenCalled()
    const text = wrapper.get('dialog').text()
    expect(text).toContain('Start this Servicing case? Its status changes from Not Yet Started to In Progress and the case SLA starts.')
    expect(wrapper.get('[data-testid="case-start-facts"]').text()).toContain('Beneficiary change')
    expect(wrapper.get('[data-testid="case-start-facts"]').text()).toContain('Not Yet Started')
    expect(wrapper.get('[data-testid="case-start-facts"]').text()).toContain('5 business days')
    expect(text).toContain('on the IFAnet business calendar.')
    expect(text).toContain('The start is recorded in the audit trail.')

    await wrapper.findAll('dialog button').find((item) => item.text() === 'Cancel')?.trigger('click')
    await flushPromises()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('Frame23d_StartCase_WithoutACaseSla_SaysNothingOfADueDate', async () => {
    installDetailApi({ record: caseView({ status: 'NotYetStarted' }) }, () => caseView({ version: 5 }))
    const { wrapper } = await open()

    await click(wrapper, 'Start case')

    const text = wrapper.get('dialog').text()
    expect(text).toContain('Its status changes from Not Yet Started to In Progress.')
    expect(text).not.toContain('case SLA')
    expect(text).not.toContain('business calendar')
  })

  it('FrameA2_CaseHeader_NamesTheInitiator', async () => {
    installDetailApi({ record: caseView({ initiatedByName: 'Ivy Initiator' }) })
    const { wrapper } = await open()

    expect(wrapper.get('[data-testid="case-initiator"]').text()).toBe('Initiated by Ivy Initiator')

    installDetailApi({ record: caseView({ initiatedByName: null }) })
    const second = await open()
    expect(second.wrapper.find('[data-testid="case-initiator"]').exists()).toBe(false)
  })

  it('CaseDetail_TaskActions_StartCompleteAndCancelWithReason', async () => {
    const api = installDetailApi({ tasks: [TASK_ONE, TASK_TWO, { ...TASK_TWO, id: '00000000-0000-4000-8000-000000000f04', title: 'Call the client', status: 'NotYetStarted', isMandatory: true }] }, () => ({}))
    const { wrapper } = await open()

    await wrapper.get('[aria-label="Complete task Capture the application"]').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith(`/api/tasks/${TASK_ONE.id}/complete`, { version: 1 })

    await wrapper.get('[aria-label="Start task Review the application"]').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith(`/api/tasks/${TASK_TWO.id}/start`, { version: 1 })

    expect(wrapper.find('[aria-label="Cancel task Call the client"]').exists()).toBe(false)
    await wrapper.get('[aria-label="Cancel task Review the application"]').trigger('click')
    await type(wrapper, 'Reason for cancelling', 'Not needed')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Cancel task')?.trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenLastCalledWith(`/api/tasks/${TASK_TWO.id}/cancel`, { version: 1, reason: 'Not needed' })
  })

  const SLA_PERMISSIONS = [...ALL, 'task.duedate.override', 'task.sla.restart']

  it('E05_AC15_CaseDetail_SlaActions_AreOfferedOnlyOnInProgressTasksWithSlaAndWithThePermission', async () => {
    installDetailApi()
    const withPermissions = await open(SLA_PERMISSIONS)
    expect(withPermissions.wrapper.find('[aria-label="Override due date of task Capture the application"]').exists()).toBe(true)
    expect(withPermissions.wrapper.find('[aria-label="Restart SLA of task Capture the application"]').exists()).toBe(true)
    expect(withPermissions.wrapper.find('[aria-label="Override due date of task Review the application"]').exists()).toBe(false)
    expect(withPermissions.wrapper.find('[aria-label="Restart SLA of task Check the documents"]').exists()).toBe(false)

    installDetailApi({ tasks: [{ ...TASK_ONE, slaBusinessDays: null }] })
    const noSla = await open(SLA_PERMISSIONS)
    expect(noSla.wrapper.find('[aria-label^="Override due date"]').exists()).toBe(false)
    expect(noSla.wrapper.find('[aria-label^="SLA history"]').exists()).toBe(false)

    installDetailApi()
    const without = await open(ALL)
    expect(without.wrapper.find('[aria-label^="Override due date"]').exists()).toBe(false)
    expect(without.wrapper.find('[aria-label^="Restart SLA"]').exists()).toBe(false)

    installDetailApi()
    const onlyRestart = await open([...ALL, 'task.sla.restart'])
    expect(onlyRestart.wrapper.find('[aria-label^="Override due date"]').exists()).toBe(false)
    expect(onlyRestart.wrapper.find('[aria-label^="Restart SLA"]').exists()).toBe(true)
  })

  it('CaseDetail_OverrideDueDate_PostsDateAndReasonThenRefreshes', async () => {
    const api = installDetailApi({}, () => ({}))
    const { wrapper } = await open(SLA_PERMISSIONS)

    await wrapper.get('[aria-label="Override due date of task Capture the application"]').trigger('click')
    const confirm = wrapper.findAll('dialog button').find((item) => item.text() === 'Override due date')
    expect(confirm?.attributes('disabled')).toBeDefined()
    await type(wrapper, 'New due date', '2099-02-01')
    await type(wrapper, 'Reason for the override', 'Provider turnaround')
    await confirm?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenLastCalledWith(`/api/tasks/${TASK_ONE.id}/override-due-date`, { version: 1, dueDate: '2099-02-01', reason: 'Provider turnaround' })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(api.get.mock.calls.filter(([path]) => path.endsWith('/tasks')).length).toBeGreaterThan(1)
  })

  it('CaseDetail_OverrideDueDate_Refused_MapsFieldErrorsAndKeepsTheDialog', async () => {
    installDetailApi({}, () => {
      throw problem(400, 'validation.failed', 'The request was not valid.', { dueDate: ['The due date cannot be before today.'], reason: ['A reason is required.'] })
    })
    const { wrapper } = await open(SLA_PERMISSIONS)

    await wrapper.get('[aria-label="Override due date of task Capture the application"]').trigger('click')
    await type(wrapper, 'New due date', '2020-01-01')
    await type(wrapper, 'Reason for the override', 'Why')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Override due date')?.trigger('click')
    await flushPromises()

    const dialog = wrapper.get('dialog')
    expect(dialog.text()).toContain('The due date cannot be before today.')
    expect(dialog.get('[role="alert"]').text()).toBe('A reason is required.')
  })

  it('E05_AC15_CaseDetail_RestartSla_PostsReasonAndShowsRefusals', async () => {
    let refuse = true
    const api = installDetailApi({}, () => {
      if (refuse) {
        throw problem(409, 'task.no-sla', 'The task has no SLA.')
      }
      return {}
    })
    const { wrapper } = await open(SLA_PERMISSIONS)

    await wrapper.get('[aria-label="Restart SLA of task Capture the application"]').trigger('click')
    await type(wrapper, 'Reason for restarting', 'Restarted after rework')
    const confirm = () => wrapper.findAll('dialog button').find((item) => item.text() === 'Restart SLA')
    await confirm()?.trigger('click')
    await flushPromises()
    expect(wrapper.get('dialog [role="alert"]').text()).toContain('no SLA')

    refuse = false
    await confirm()?.trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenLastCalledWith(`/api/tasks/${TASK_ONE.id}/restart-sla`, { version: 1, reason: 'Restarted after rework' })
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('CaseDetail_RestartSla_Stale_ClosesTheDialogAndOffersAReload', async () => {
    installDetailApi({}, () => {
      throw problem(409, 'concurrency.stale', 'The task was changed.')
    })
    const { wrapper } = await open(SLA_PERMISSIONS)

    await wrapper.get('[aria-label="Restart SLA of task Capture the application"]').trigger('click')
    await type(wrapper, 'Reason for restarting', 'Again')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Restart SLA')?.trigger('click')
    await flushPromises()

    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(button(wrapper, 'Reload latest details')).toBeDefined()
  })

  it('CaseDetail_OverriddenTask_ShowsOriginalDueDateAndReason', async () => {
    installDetailApi({ tasks: [{ ...TASK_ONE, dueDate: '2099-02-01', originalDueDate: '2099-01-05', dueDateOverrideReason: 'Provider turnaround' }] })
    const { wrapper } = await open(SLA_PERMISSIONS)

    expect(wrapper.text()).toContain('Overridden: originally 05 Jan 2099. Provider turnaround')
  })

  const WITHOUT_MANAGE = ['content.view', 'case.update', 'task.execute']

  it('CaseDetail_TaskCancel_IsOfferedToTheCaseAssigneeWithoutTaskManage', async () => {
    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) })
    const { wrapper } = await open(WITHOUT_MANAGE)

    expect(wrapper.find('[aria-label="Cancel task Review the application"]').exists()).toBe(true)
  })

  it('CaseDetail_TaskCancel_IsNotOfferedToAnotherUserWithoutTaskManage', async () => {
    installDetailApi()
    const { wrapper } = await open(WITHOUT_MANAGE)

    expect(wrapper.find('[aria-label^="Cancel task"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Start task Review the application"]').exists()).toBe(true)
  })

  it('CaseDetail_TaskCancel_IsOfferedToATaskManagerOnACaseTheyDoNotHold', async () => {
    installDetailApi()
    const { wrapper } = await open([...WITHOUT_MANAGE, 'task.manage'])

    expect(wrapper.find('[aria-label="Cancel task Review the application"]').exists()).toBe(true)
  })

  it('CaseDetail_TaskCancel_IsNotOfferedWithoutTaskExecuteEvenToTheAssignee', async () => {
    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) })
    const { wrapper } = await open(['content.view', 'case.update'])

    expect(wrapper.find('[aria-label^="Cancel task"]').exists()).toBe(false)
  })

  it('CaseDetail_AddTask_IsOfferedToTheCaseAssigneeAndToATaskManager_NotToAnotherUser', async () => {
    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) })
    expect(button((await open(WITHOUT_MANAGE)).wrapper, 'Add task')).toBeDefined()

    installDetailApi()
    expect(button((await open([...WITHOUT_MANAGE, 'task.manage'])).wrapper, 'Add task')).toBeDefined()
    expect(button((await open(WITHOUT_MANAGE)).wrapper, 'Add task')).toBeUndefined()
  })

  it('CaseDetail_AddTask_IsNotOfferedWithoutTaskExecuteOrOnACompletedCase', async () => {
    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) })
    expect(button((await open(['content.view', 'case.update', 'task.manage'])).wrapper, 'Add task')).toBeUndefined()

    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID, status: 'Completed' }) })
    expect(button((await open()).wrapper, 'Add task')).toBeUndefined()
  })

  it('CaseDetail_AddTask_PostsTheTitleAndDescription_ThenReloadsTheTasks', async () => {
    const api = installDetailApi({}, () => ({}))
    const { wrapper } = await open()
    await click(wrapper, 'Add task')
    const confirm = wrapper.findAll('dialog button').find((item) => item.text() === 'Add task')
    expect(confirm?.attributes('disabled')).toBeDefined()

    await type(wrapper, 'Title', '  Chase the provider ')
    await type(wrapper, 'Description', 'Call twice.')
    await confirm?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/tasks`, { title: 'Chase the provider', description: 'Call twice.' })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(api.get.mock.calls.filter(([path]) => path === `/api/cases/${DETAIL_CASE_ID}/tasks`).length).toBeGreaterThan(1)
  })

  it('CaseDetail_AddTask_ShowsTheFieldErrorsOfA400BesideTheField', async () => {
    installDetailApi({}, () => {
      throw problem(400, 'validation.failed', 'The request is not valid.', { title: ['The title must be at most 150 characters.'] })
    })
    const { wrapper } = await open()
    await click(wrapper, 'Add task')
    await type(wrapper, 'Title', 'Too long')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Add task')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain('The title must be at most 150 characters.')
  })

  it.each([
    [403, 'permission.not-granted', 'You are not permitted to do this.'],
    [404, 'case.not-found', 'This case no longer exists or is outside your scope.'],
    [409, 'task.case-completed', 'The task\'s case is Completed; reopen the case first.'],
  ])('CaseDetail_AddTask_Refusal%i_SaysSoInTheDialog', async (status, code, message) => {
    installDetailApi({}, () => {
      throw problem(status, code, 'The task\'s case is Completed; reopen the case first.')
    })
    const { wrapper } = await open()
    await click(wrapper, 'Add task')
    await type(wrapper, 'Title', 'Chase')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Add task')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain(message)
  })

  it('Ruling4_CaseDetail_AddTasksFromTheTaskSet_IsOfferedAsAddTaskIs_ToTheAssigneeAndATaskManager_NotOnACompletedCase', async () => {
    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) })
    expect(button((await open(WITHOUT_MANAGE)).wrapper, 'Add tasks from the task set')).toBeDefined()

    installDetailApi()
    expect(button((await open([...WITHOUT_MANAGE, 'task.manage'])).wrapper, 'Add tasks from the task set')).toBeDefined()
    expect(button((await open(WITHOUT_MANAGE)).wrapper, 'Add tasks from the task set')).toBeUndefined()

    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID, status: 'Completed' }) })
    expect(button((await open()).wrapper, 'Add tasks from the task set')).toBeUndefined()
  })

  it('Ruling4_CaseDetail_AddTasksFromTheTaskSet_PostsTheChosenTemplates_ThenReloadsTheTasks', async () => {
    const api = installDetailApi({}, () => ({ tasks: [] }))
    const { wrapper } = await open()
    await click(wrapper, 'Add tasks from the task set')
    const dialog = wrapper.get('dialog')
    expect(dialog.text()).toContain('Chase the provider')
    const chase = dialog.findAll('label').find((item) => item.text().startsWith('Chase the provider'))?.attributes('for') ?? ''
    await wrapper.get(`[id="${chase}"]`).setValue(true)
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Add tasks')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/task-set/tasks`, { taskTemplateIds: [TASK_SET.offered[0]?.taskTemplateId] })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(api.get.mock.calls.filter(([path]) => path === `/api/cases/${DETAIL_CASE_ID}/tasks`).length).toBeGreaterThan(1)
  })

  it.each([
    [403, 'permission.not-granted', 'You are not permitted to do this.'],
    [409, 'task.case-completed', 'The task\'s case is Completed; reopen the case first.'],
  ])('Ruling4_CaseDetail_AddTasksFromTheTaskSet_Refusal%i_SaysSoInTheDialog', async (status, code, message) => {
    installDetailApi({}, () => {
      throw problem(status, code, 'The task\'s case is Completed; reopen the case first.')
    })
    const { wrapper } = await open()
    await click(wrapper, 'Add tasks from the task set')
    const chase = wrapper.get('dialog').findAll('label').find((item) => item.text().startsWith('Chase the provider'))?.attributes('for') ?? ''
    await wrapper.get(`[id="${chase}"]`).setValue(true)
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Add tasks')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain(message)
  })

  it('CaseDetail_NoTasks_StillOffersAddTask', async () => {
    installDetailApi({ tasks: [] })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('This case has no tasks.')
    expect(button(wrapper, 'Add task')).toBeDefined()
  })

  it('CaseDetail_TasksFail_ShowsErrorOnlyInThePanel', async () => {
    const api = installDetailApi()
    const original = api.get.getMockImplementation()
    api.get.mockImplementation((path: string) => (path.endsWith('/tasks') ? Promise.reject(problem(500, 'server.error', 'Tasks are unavailable.')) : (original?.(path) ?? Promise.resolve({}))))
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toContain('NB-26-00021')
    expect(wrapper.get('[role="alert"]').text()).toContain('Tasks are unavailable.')
  })

  it('CaseDetail_NoTasks_ShowsEmptyState', async () => {
    installDetailApi({ tasks: [] })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('This case has no tasks.')
  })

  it('CaseDetail_AddComment_PostsTrimmedTextAndReloads', async () => {
    const api = installDetailApi({}, () => COMMENT)
    const { wrapper } = await open(ALL, `/cases/${DETAIL_CASE_ID}?tab=comments`)

    const add = button(wrapper, 'Add comment')
    expect(add?.attributes('disabled')).toBeDefined()
    await type(wrapper, 'Add a comment', '  Called the client.  ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/comments`, { commentText: 'Called the client.' })
    expect(api.get.mock.calls.filter(([path]) => path.includes('/comments'))).toHaveLength(2)
  })

  it('CaseDetail_CommentsWithoutCaseUpdate_HaveNoForm', async () => {
    installDetailApi()
    const { wrapper } = await open(['content.view'], `/cases/${DETAIL_CASE_ID}?tab=comments`)

    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain(COMMENT.commentText)
  })

  it('CaseDetail_TaskHolders_AreNamedByTheApi_YouForTheSignedInUser_AndNoneWhenNoUserHoldsIt', async () => {
    const api = installDetailApi({
      tasks: [
        TASK_ONE,
        { ...TASK_TWO, assigneeUserId: FAKE_USER_ID, holderName: 'Ada Example' },
        { ...TASK_DONE, assigneeUserId: null, holderName: null, ...{ queueId: QUEUE_ID } },
        { ...TASK_DONE, id: '00000000-0000-4000-8000-000000000f09', title: 'Send the letter', assigneeUserId: OTHER_USER_ID, holderName: null },
      ],
    })
    const { wrapper } = await open()

    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('Bea Example')
    expect(rows[0]).not.toContain('Another user')
    expect(rows[1]).toContain('You')
    expect(rows[2]).not.toContain('queue')
    expect(rows[2]).toContain('–')
    expect(rows[3]).toContain('Another user')
    expect(api.get.mock.calls.some(([path]) => path.startsWith('/api/admin/users/'))).toBe(false)
  })

  it('CaseDetail_CommentAuthors_ShowTheNameTheApiGives', async () => {
    installDetailApi()
    const { wrapper } = await open(['content.view'], `/cases/${DETAIL_CASE_ID}?tab=comments`)

    expect(wrapper.get('.comment__meta').text()).toContain('Ada Example')
  })

  it('CaseDetail_NoOpenTasks_SaysSoInTheDueSummary', async () => {
    installDetailApi({ record: caseView({ dueSummary: { openTasks: 0, nextDueDate: null, overdueTasks: 0 } }) })
    const { wrapper } = await open()

    expect(wrapper.get('.info').text()).toContain('No open tasks')
  })

  async function openAs(roles: string[], permissions: string[]) {
    seedSession(sampleMe({ permissions, roles }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(`/cases/${DETAIL_CASE_ID}`)
    const wrapper = mount(CaseDetailView, { global: { plugins: [router] }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()
    return wrapper
  }

  it('E04_AC16_CaseDetail_Cancel_AsksForAReason_AndPostsIt', async () => {
    const api = installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) }, () => caseView({ status: 'Cancelled', cancellationReason: 'Broker withdrew request', version: 5 }))
    const wrapper = await openAs(['OperationalAdministrator'], ['content.view', 'case.update', 'case.cancel'])

    await click(wrapper, 'Cancel case')
    const confirm = wrapper.findAll('dialog button').find((item) => item.text() === 'Cancel case')
    expect(confirm?.attributes('disabled')).toBeDefined()
    await type(wrapper, 'Reason for cancelling', 'Broker withdrew request')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Cancel case')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}/cancel`, { version: 4, reason: 'Broker withdrew request' })
    expect(wrapper.get('.summary').text()).toContain('Cancelled')
    expect(wrapper.get('.info').text()).toContain('Broker withdrew request')
  })

  it('E04_AC20_CaseDetail_Cancel_IsOfferedToTheHolderOrAManager_NotToAnotherAdministratorOrWithoutThePermission', async () => {
    installDetailApi()
    const other = await openAs(['OperationalAdministrator'], ['content.view', 'case.update', 'case.cancel'])
    expect(button(other, 'Cancel case')).toBeUndefined()
    other.unmount()

    installDetailApi()
    const manager = await openAs(['OperationalManager'], ['content.view', 'case.update', 'case.cancel'])
    expect(button(manager, 'Cancel case')).toBeDefined()
    manager.unmount()

    // Was offered to a member of the queue holding the case; BRS v1.7: queue membership gives nothing.
    installDetailApi({ record: caseView({ assigneeUserId: null, ...{ queueId: QUEUE_ID } }) })
    const member = await openAs(['ExecutiveAssistant'], ['content.view', 'case.cancel'])
    expect(button(member, 'Cancel case')).toBeUndefined()
    member.unmount()

    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) })
    const general = await openAs(['GeneralUser'], ['content.view'])
    expect(button(general, 'Cancel case')).toBeUndefined()
  })

  it('E04_AC17_CaseDetail_CancelledCase_OffersOnlyReopenWithTheOverride_AndNoCommentOrTaskForms', async () => {
    installDetailApi({ record: caseView({ status: 'Cancelled', cancellationReason: 'Broker withdrew request', cancelledAt: '2026-10-28T08:00:00Z', cancelledByName: 'Ada Example' }) })
    const wrapper = await openAs(['OperationalManager'], ['content.view', 'case.update', 'case.reassign', 'case.cancel', 'case.complete.override', 'task.execute', 'task.manage'])

    expect(wrapper.get('.summary').text()).toContain('Cancelled')
    expect(wrapper.get('.info').text()).toContain('Broker withdrew request')
    for (const label of ['Start case', 'Complete case', 'Close as NTU', 'Cancel case', 'Reassign', 'Add task']) {
      expect(button(wrapper, label), label).toBeUndefined()
    }
    expect(button(wrapper, 'Reopen case')).toBeDefined()

    await wrapper.findAll('[role="tab"]').find((tab) => tab.text() === 'Comments')?.trigger('click')
    await flushPromises()
    expect(wrapper.find('textarea').exists()).toBe(false)
  })

  it('E07_AC09_CaseDetail_NotStartedQuote_HasNoCaseDueDateYet_AndAPausedClockSaysSo', async () => {
    installDetailApi({ record: caseView({ caseType: 'Quotes', status: 'NotYetStarted', caseSlaBusinessDays: 2 }) })
    const waiting = await openAs(['OperationalAdministrator'], ['content.view'])
    expect(waiting.get('.info').text()).toContain('Starts when the case goes In Progress')
    waiting.unmount()

    installDetailApi({ record: caseView({ caseType: 'Servicing', caseSlaBusinessDays: 2, caseSlaStartedAt: '2026-11-03T08:00:00Z', caseDueDate: '2026-11-05', caseSlaPausedAt: '2026-11-04T08:00:00Z' }) })
    const paused = await openAs(['OperationalAdministrator'], ['content.view'])
    expect(paused.get('.info').text()).toContain('5 Nov 2026 (clock paused since')
  })

  it('IFALink_kd37_CaseDetail_Edit_PutsTheVersionTitleDescriptionAndPriority_ThenShowsTheUpdatedCase', async () => {
    const edited = caseView({ title: 'Urgent application', description: 'New instructions', priority: 'High', version: 5, assigneeUserId: FAKE_USER_ID })
    const api = installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) }, () => edited)
    const { wrapper } = await open()

    await click(wrapper, 'Edit case')
    expect(wrapper.get('dialog').text()).toContain('Edit NB-26-00021')
    await type(wrapper, 'Case title', 'Urgent application')
    await type(wrapper, 'Description', 'New instructions')
    await type(wrapper, 'Priority', 'High')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Save changes')?.trigger('click')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}`, { version: 4, title: 'Urgent application', description: 'New instructions', priority: 'High' })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('The case was updated.')
    expect(wrapper.get('h1').text()).toBe('NB-26-00021: Urgent application')
    expect(wrapper.get('.summary').text()).toContain('High priority')
  })

  it('IFALink_kd37_CaseDetail_Edit_ClearedDescription_IsSentAsOmitted', async () => {
    const api = installDetailApi({ record: caseView({ description: 'Old instructions', assigneeUserId: FAKE_USER_ID }) }, () => caseView({ description: null, version: 5, assigneeUserId: FAKE_USER_ID }))
    const { wrapper } = await open()

    await click(wrapper, 'Edit case')
    await type(wrapper, 'Description', '')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Save changes')?.trigger('click')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}`, { version: 4, title: 'Example application', priority: 'Normal' })
  })

  it('IFALink_kd37_CaseDetail_Edit_ShowsTheFieldErrorsOfA400BesideTheField', async () => {
    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) }, () => {
      throw problem(400, 'validation.failed', 'The request is not valid.', { title: ['Title must be at most 200 characters.'] })
    })
    const { wrapper } = await open()

    await click(wrapper, 'Edit case')
    await type(wrapper, 'Case title', 'Another title')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Save changes')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain('Title must be at most 200 characters.')
  })

  it('IFALink_kd37_CaseDetail_Edit_StaleVersion_KeepsTheDialogAndTheTypedValues_AndReadsTheLatestOnRequest', async () => {
    let stale = true
    const latest = caseView({ title: 'Changed by someone else', version: 7, assigneeUserId: FAKE_USER_ID })
    const api = installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) }, (path) => {
      if (stale) {
        throw problem(409, 'concurrency.stale', 'The case was changed since it was read.')
      }
      return path === '' ? latest : caseView({ title: 'Another title', version: 8, assigneeUserId: FAKE_USER_ID })
    })
    const { wrapper } = await open()

    await click(wrapper, 'Edit case')
    await type(wrapper, 'Case title', 'Another title')
    await type(wrapper, 'Description', 'My instructions')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Save changes')?.trigger('click')
    await flushPromises()

    const dialog = wrapper.get('dialog')
    expect(dialog.text()).toContain('was changed by someone else')
    expect((wrapper.get('dialog input[maxlength]').element as HTMLInputElement).value).toBe('Another title')
    expect((wrapper.get('dialog textarea').element as HTMLTextAreaElement).value).toBe('My instructions')

    // The latest details are read on request; the typed values stay and the next save carries the new version.
    stale = false
    api.get.mockClear()
    await click(wrapper, 'Reload latest details')
    expect(api.get).toHaveBeenCalledWith(`/api/cases/${DETAIL_CASE_ID}`, expect.anything())
    expect((wrapper.get('dialog input[maxlength]').element as HTMLInputElement).value).toBe('Another title')
  })

  it('IFALink_kd37_CaseDetail_Edit_IsOfferedOnlyOnAnOpenCaseToAHolderOfCaseUpdate', async () => {
    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) })
    const withoutRight = await open(['content.view'])
    expect(button(withoutRight.wrapper, 'Edit case')).toBeUndefined()

    installDetailApi({ record: caseView({ status: 'Completed', assigneeUserId: FAKE_USER_ID }) })
    const completed = await open()
    expect(button(completed.wrapper, 'Edit case')).toBeUndefined()

    installDetailApi({ record: caseView({ status: 'Cancelled', assigneeUserId: FAKE_USER_ID }) })
    const cancelled = await open()
    expect(button(cancelled.wrapper, 'Edit case')).toBeUndefined()
  })

  it('IFALink_kf3_CaseDetail_Edit_IsOfferedToTheAssigneeOnly_AndToNoOneForACaseNoUserHolds', async () => {
    installDetailApi({ record: caseView({ assigneeUserId: FAKE_USER_ID }) })
    const assignee = await open()
    expect(button(assignee.wrapper, 'Edit case')).toBeDefined()

    installDetailApi({ record: caseView({ assigneeUserId: OTHER_USER_ID }) })
    const other = await open()
    expect(button(other.wrapper, 'Edit case')).toBeUndefined()

    installDetailApi({ record: caseView({ assigneeUserId: null, assigneeName: null }) })
    const queued = await open()
    expect(button(queued.wrapper, 'Edit case')).toBeUndefined()
  })
})

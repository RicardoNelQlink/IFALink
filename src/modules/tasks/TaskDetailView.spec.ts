import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { contentFile, fakeTab, holdTab, stubObjectUrls } from '../../test/fileTab'
import { FAKE_USER_ID, sampleMe, seedSession } from '../../test/session'
import type { CaseView, TaskView } from '../cases/caseDetailApi'
import { caseView, DETAIL_CASE_ID, OTHER_USER_ID, taskView } from '../cases/detailFixtures'
import TaskDetailView from './TaskDetailView.vue'

const TASK_ID = '00000000-0000-4000-8000-000000000f11'

const DOCUMENT = {
  id: '00000000-0000-4000-8000-000000000f21',
  caseId: DETAIL_CASE_ID,
  taskId: null,
  policyId: null,
  brokerId: null,
  documentTypeId: 'dt1',
  documentTypeName: 'Proof of banking',
  fileName: 'Bank confirmation letter.pdf',
  contentType: 'application/pdf',
  description: null,
  currentVersion: 1,
  version: 1,
  sizeBytes: 1000,
  scanStatus: 'Clean',
  isOriginalImmutable: false,
  uploadedByUserId: OTHER_USER_ID,
  uploadedByName: 'Bea Example',
  uploadedAt: '2026-11-04T08:00:00Z',
  legalHold: false,
  underLegalHold: false,
}

const COMMENT = { id: 'c1', taskId: TASK_ID, commentText: 'Signature page still outstanding.', createdByUserId: OTHER_USER_ID, createdByName: 'Bea Example', createdAt: '2026-11-04T08:41:00Z' }

interface Setup {
  comments?: () => unknown[]
  task?: () => TaskView
  post?: (path: string, body: unknown) => unknown
  /** The case's assignee; another user unless given. */
  caseAssignee?: string | null
  /** The case's documents; DOCUMENT unless given. */
  documents?: () => unknown[]
  /** Answers GET /api/documents/{id}/content (UX-06, ADR-0063). */
  openDocument?: () => unknown
  /** Further fields of the task's case. */
  theCase?: Partial<CaseView>
}

function api(setup: Setup = {}) {
  return installFakeApi((path, body) => {
    if (path === `/api/documents/${DOCUMENT.id}/content`) {
      return (setup.openDocument ?? (() => contentFile('application/pdf', 'Bank confirmation letter.pdf')))()
    }
    if (body !== undefined || path.endsWith('/complete') || path.endsWith('/start')) {
      return (setup.post ?? (() => taskView(TASK_ID, 'Check the documents', { status: 'Completed' })))(path, body)
    }
    if (path === `/api/tasks/${TASK_ID}`) {
      return (setup.task ?? (() => taskView(TASK_ID, 'Check the documents', { status: 'InProgress', dueDate: '2026-11-04', isDocumentsCheck: true, description: 'Check every document.' })))()
    }
    if (path === `/api/cases/${DETAIL_CASE_ID}`) {
      return caseView({ ...(setup.caseAssignee === undefined ? {} : { assigneeUserId: setup.caseAssignee }), caseNumber: 'SV-26-01169', caseType: 'Servicing', policyNumber: 'HLL870233', policyIdText: '004117', servicingTypeName: 'Change of banking details', ...setup.theCase })
    }
    if (path.startsWith(`/api/cases/${DETAIL_CASE_ID}/documents`)) {
      return { items: setup.documents?.() ?? [DOCUMENT], nextCursor: null }
    }
    if (path.startsWith(`/api/tasks/${TASK_ID}/comments`)) {
      return { items: setup.comments?.() ?? [COMMENT], nextCursor: null }
    }
    if (path.startsWith(`/api/tasks/${TASK_ID}/assignee-candidates`)) {
      return { items: [{ userId: OTHER_USER_ID, displayName: 'Bea Example', role: 'OperationalAdministrator' }], nextCursor: null, queues: [] }
    }
    if (path.startsWith('/api/lookups/')) {
      return { items: [], nextCursor: null }
    }
    throw new Error(`unexpected ${path}`)
  })
}

async function open(permissions: string[] = ['content.view', 'task.execute']) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/tasks/${TASK_ID}`)
  const wrapper = mount(TaskDetailView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

function button(wrapper: Awaited<ReturnType<typeof open>>, text: string) {
  return wrapper.findAll('button').find((item) => item.text() === text)
}

describe('TaskDetailView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('E05_R16_TaskDetail_ShowsFieldsSlaCommentsAndCaseDocuments', async () => {
    api()
    const wrapper = await open()

    expect(wrapper.get('h1').text()).toBe('Check the documents')
    expect(wrapper.get('nav[aria-label="Breadcrumb"]').text()).toContain('SV-26-01169')
    expect(wrapper.text()).toContain('Documents check')
    expect(wrapper.text()).toContain('Check every document.')
    expect(wrapper.text()).toContain('SV-26-01169 · Servicing')
    expect(wrapper.text()).toContain('HLL870233 (policy ID 004117)')
    expect(wrapper.text()).toContain('Change of banking details')
    expect(wrapper.text()).toContain('2 business days')
    expect(wrapper.text()).toContain('Signature page still outstanding.')
    expect(wrapper.text()).toContain('Bank confirmation letter.pdf')
    expect(wrapper.text()).toContain('Proof of banking')
    expect(button(wrapper, 'Complete task')).toBeDefined()
    expect(button(wrapper, 'Reassign')).toBeUndefined()
    expect(button(wrapper, 'Override due date')).toBeUndefined()
    expect(button(wrapper, 'Restart SLA')).toBeUndefined()
    expect(button(wrapper, 'Upload document')).toBeUndefined()
  })

  it('UX06_TaskDetail_ACleanDocument_OpensFromTheTask_InANewTab', async () => {
    stubObjectUrls()
    const fake = api()
    const tab = fakeTab()
    const opened = holdTab(tab)
    try {
      const wrapper = await open()

      await wrapper.get('button[aria-label="Open Bank confirmation letter.pdf"]').trigger('click')
      await flushPromises()

      // ADR-0063: the content through the API, into the tab held from the click.
      expect(fake.download).toHaveBeenCalledExactlyOnceWith(`/api/documents/${DOCUMENT.id}/content`)
      expect(opened).toHaveBeenCalledExactlyOnceWith('', '_blank')
      expect(tab.location.href).toBe('blob:test/1')
      // The task stays where it is: still the task, nothing left it.
      expect(wrapper.get('h1').text()).toBe('Check the documents')
    } finally {
      opened.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it('UX06_TaskDetail_APendingOrInfectedDocument_SaysWhyItCannotBeOpened', async () => {
    api({ documents: () => [{ ...DOCUMENT, id: 'p1', fileName: 'Pending.pdf', scanStatus: 'Pending' }, { ...DOCUMENT, id: 'i1', fileName: 'Infected.pdf', scanStatus: 'Infected' }] })
    const wrapper = await open()

    expect(wrapper.findAll('button').some((item) => (item.attributes('aria-label') ?? '').startsWith('Open '))).toBe(false)
    expect(wrapper.text()).toContain('Still being scanned: it can be opened once the scan is clean')
    expect(wrapper.text()).toContain('Failed the malware scan: it cannot be opened')
  })

  it('UX06_TaskDetail_AnOpenRefused_IsExplainedInTheTask_AndTheHeldTabClosed', async () => {
    api({ openDocument: () => { throw problem(409, 'document.scan-pending', 'Scan pending') } })
    const tab = fakeTab()
    const opened = holdTab(tab)
    try {
      const wrapper = await open()

      await wrapper.get('button[aria-label="Open Bank confirmation letter.pdf"]').trigger('click')
      await flushPromises()

      expect(wrapper.get('[role="alert"]').text()).toBe('This document is still being scanned. Try again in a moment.')
      expect(tab.close).toHaveBeenCalledOnce()
    } finally {
      opened.mockRestore()
    }
  })

  it('E05_R13_E05_R14_TaskDetail_OffersSlaActionsOnlyToTheirPermissions', async () => {
    api()
    const wrapper = await open(['content.view', 'task.execute', 'task.manage', 'case.reassign', 'task.duedate.override', 'task.sla.restart', 'document.upload'])

    expect(button(wrapper, 'Reassign')).toBeDefined()
    expect(button(wrapper, 'Override due date')).toBeDefined()
    expect(button(wrapper, 'Restart SLA')).toBeDefined()
    expect(button(wrapper, 'Upload document')).toBeDefined()
  })

  it('Frame13_TaskDetail_ShowsTheCaseSla_StartAndDueDate', async () => {
    api({ theCase: { caseSlaBusinessDays: 5, caseSlaStartedAt: '2026-11-02T07:00:00Z', caseDueDate: '2026-11-09' } })
    const wrapper = await open()

    const caseSla = wrapper.get('[data-testid="task-case-sla"]').text()
    expect(caseSla).toContain('Case SLA')
    expect(caseSla).toContain('5 business days')
    expect(caseSla).toContain('Case SLA started')
    expect(caseSla).toContain('Case due date')
    expect(wrapper.find('[data-testid="task-no-own-sla"]').exists()).toBe(false)
  })

  it('Frame13c_TaskDetail_TaskWithoutAnSla_SaysSoAndShowsTheCaseDueDate', async () => {
    api({
      task: () => taskView(TASK_ID, 'Phone the client', { status: 'InProgress', slaBusinessDays: null, dueDate: null }),
      theCase: { caseSlaBusinessDays: 3, caseSlaStartedAt: '2026-11-02T07:00:00Z', caseDueDate: '2026-11-05' },
    })
    const wrapper = await open()

    expect(wrapper.get('[data-testid="task-no-own-sla"]').text()).toBe('The task has no SLA of its own.')
    expect(wrapper.get('[data-testid="task-case-sla"]').text()).toContain('Case due date')
  })

  it('Frame13_TaskDetail_CaseWithoutACaseSla_ShowsNoCaseSlaRows', async () => {
    api()
    const wrapper = await open()

    expect(wrapper.find('[data-testid="task-case-sla"]').exists()).toBe(false)
  })

  it('Frame13e_RestartSla_ShowsTheCurrentStartAndDueDateAndTheDueDateAfterTheRestart', async () => {
    api({
      task: () =>
        taskView(TASK_ID, 'Check the documents', {
          status: 'InProgress',
          slaBusinessDays: 2,
          dueDate: '2026-11-04',
          slaActivatedAt: '2026-11-02T07:00:00Z',
          dueDateIfSlaRestartedNow: '2026-11-10',
        }),
    })
    const wrapper = await open(['content.view', 'task.execute', 'task.sla.restart'])

    await button(wrapper, 'Restart SLA')?.trigger('click')
    await flushPromises()

    const facts = wrapper.get('[data-testid="task-restart-facts"]').text()
    expect(facts).toContain('Current SLA start')
    expect(facts).toContain('Current due date')
    expect(facts).toContain('Due date after the restart')
    expect(wrapper.get('dialog').text()).toContain('Reassigning a task or a case does not change its due date; only a restart or an override does.')
  })

  it('IFALink_kd7_TaskDetail_TypedComment_IsReportedUntilUnmounted_AndNeverWithoutTheRightToExecute', async () => {
    api()
    const wrapper = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await wrapper.get('textarea').setValue('Certified copy checked.')
    expect(hasUnsavedChanges()).toBe(true)
    await wrapper.get('textarea').setValue('')
    expect(hasUnsavedChanges()).toBe(false)
    await wrapper.get('textarea').setValue('Certified copy checked.')
    wrapper.unmount()
    expect(hasUnsavedChanges()).toBe(false)

    const readOnly = await open(['content.view'])
    expect(readOnly.find('textarea').exists()).toBe(false)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E05_R19_TaskDetail_Reassign_IsOfferedToTaskManageAndToTheCaseAssignee_AndToNoOneElse', async () => {
    const fake = api()
    const manager = await open(['content.view', 'task.execute', 'task.manage'])
    expect(button(manager, 'Reassign')).toBeDefined()
    manager.unmount()

    // The case's assignee, with task.execute and no task.manage (OI-37).
    api({ caseAssignee: FAKE_USER_ID })
    const assignee = await open(['content.view', 'task.execute'])
    expect(button(assignee, 'Reassign')).toBeDefined()
    assignee.unmount()

    // The case's assignee without task.execute, and a user who is neither, are not offered it.
    api({ caseAssignee: FAKE_USER_ID })
    const viewer = await open(['content.view'])
    expect(button(viewer, 'Reassign')).toBeUndefined()
    viewer.unmount()
    api()
    const other = await open(['content.view', 'task.execute'])
    expect(button(other, 'Reassign')).toBeUndefined()
    expect(fake.get.mock.calls.some(([path]) => path.includes('assignee-candidates'))).toBe(false)
  })

  it('E05_R19_TaskDetail_Reassign_OpensTheDialog_AndReadsTheCandidatesFromTheTask', async () => {
    const fake = api()
    const wrapper = await open(['content.view', 'task.execute', 'task.manage'])

    await button(wrapper, 'Reassign')?.trigger('click')
    await flushPromises()
    const input = document.body.querySelector<HTMLInputElement>('input[role="combobox"]')
    input?.focus()
    input?.dispatchEvent(new Event('focus'))
    await flushPromises()

    expect(document.body.querySelector('dialog')?.textContent).toContain('Reassign task')
    expect(fake.get.mock.calls.some(([path]) => path.startsWith(`/api/tasks/${TASK_ID}/assignee-candidates`))).toBe(true)
    expect(document.body.querySelector('dialog')?.textContent).toContain('Bea Example')
  })

  it('E07_R05_TaskDetail_DocumentsCheck_CompletesWithTheAnswer', async () => {
    const fake = api()
    const wrapper = await open()

    await button(wrapper, 'Complete task')?.trigger('click')
    await flushPromises()
    const no = Array.from(document.body.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find((input) => input.value === 'no')
    no?.click()
    await flushPromises()
    Array.from(document.body.querySelectorAll<HTMLButtonElement>('dialog button')).find((item) => item.textContent.trim() === 'Complete task')?.click()
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith(`/api/tasks/${TASK_ID}/complete`, { version: 1, documentsComplete: false })
  })

  it('TaskDetail_NotStarted_OffersStart', async () => {
    const fake = api({ task: () => taskView(TASK_ID, 'Capture the application') })
    const wrapper = await open()

    expect(wrapper.text()).toContain('SLA starts when the task is started')
    await button(wrapper, 'Start task')?.trigger('click')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith(`/api/tasks/${TASK_ID}/start`, { version: 1 })
  })

  it('TaskDetail_CommentAdded_PostsAndReloads', async () => {
    const fake = api({ post: () => COMMENT })
    const wrapper = await open()

    await wrapper.get('textarea').setValue('  Called the broker. ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith(`/api/tasks/${TASK_ID}/comments`, { commentText: 'Called the broker.' })
  })

  it('TaskDetail_Comments_ShowTheAuthorNameTheApiGivesAndAFormerUserWhenItGivesNone', async () => {
    api({ comments: () => [COMMENT, { ...COMMENT, id: 'c2', commentText: 'Filed.', createdByUserId: 'someone-else', createdByName: null }] })
    const wrapper = await open()

    const authors = wrapper.findAll('.task-detail__comment-meta strong').map((item) => item.text())
    expect(authors).toEqual(['Bea Example', 'A former user'])
  })

  it('TaskDetail_StartedTask_ShowsWhenItWasStarted', async () => {
    api({ task: () => taskView(TASK_ID, 'Capture the application', { status: 'InProgress', dueDate: '2026-11-04', startedAt: '2026-11-02T09:15:00Z' }) })
    const wrapper = await open()

    const started = wrapper.findAll('dt').find((item) => item.text() === 'Started')
    expect(started?.element.nextElementSibling?.textContent).toMatch(/Nov 2026/)
  })

  it('TaskDetail_MigratedTaskWithALegacyHolder_ShowsTheHolder', async () => {
    api({ task: () => taskView(TASK_ID, 'Capture the application', { legacyHolder: 'J. Legacy' }) })
    const wrapper = await open()

    const holder = wrapper.findAll('dt').find((item) => item.text() === 'Legacy holder')
    expect(holder?.element.nextElementSibling?.textContent).toBe('J. Legacy')
  })

  it('TaskDetail_TaskWithoutALegacyHolder_ShowsNoLegacyHolder', async () => {
    api({ task: () => taskView(TASK_ID, 'Capture the application') })
    const wrapper = await open()

    expect(wrapper.findAll('dt').some((item) => item.text() === 'Legacy holder')).toBe(false)
  })

  it('TaskDetail_NotStarted_ShowsNoStartedTime', async () => {
    api({ task: () => taskView(TASK_ID, 'Capture the application') })
    const wrapper = await open()

    expect(wrapper.findAll('dt').map((item) => item.text())).not.toContain('Started')
  })

  describe('completing with a comment', () => {
    const PLAIN = () => taskView(TASK_ID, 'Capture the application', { status: 'InProgress', dueDate: '2026-11-04' })

    it('TaskDetail_CompleteWithComment_CompletesThenPostsTheCommentAndClearsTheBox', async () => {
      const fake = api({ task: PLAIN, post: (path) => (path.endsWith('/comments') ? COMMENT : taskView(TASK_ID, 'Capture the application', { status: 'Completed' })) })
      const wrapper = await open()

      await wrapper.get('textarea').setValue('  All documents received. ')
      await button(wrapper, 'Complete task')?.trigger('click')
      await flushPromises()

      expect(fake.post.mock.calls.map(([path, body]) => [path, body])).toEqual([
        [`/api/tasks/${TASK_ID}/complete`, { version: 1 }],
        [`/api/tasks/${TASK_ID}/comments`, { commentText: 'All documents received.' }],
      ])
      expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('')
      expect(wrapper.text()).not.toContain('was not saved')
    })

    it('TaskDetail_CompleteWithoutComment_PostsNoComment', async () => {
      const fake = api({ task: PLAIN })
      const wrapper = await open()

      await button(wrapper, 'Complete task')?.trigger('click')
      await flushPromises()

      expect(fake.post.mock.calls.map(([path]) => path)).toEqual([`/api/tasks/${TASK_ID}/complete`])
    })

    it('TaskDetail_CompletionRefused_PostsNoCommentAndKeepsIt', async () => {
      const fake = api({
        task: PLAIN,
        post: () => {
          throw problem(409, 'concurrency.stale', 'Changed.')
        },
      })
      const wrapper = await open()

      await wrapper.get('textarea').setValue('Done.')
      await button(wrapper, 'Complete task')?.trigger('click')
      await flushPromises()

      expect(fake.post.mock.calls.map(([path]) => path)).toEqual([`/api/tasks/${TASK_ID}/complete`])
      expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('Done.')
    })

    it('TaskDetail_CommentFailsAfterCompletion_SaysTheTaskIsCompleteNotTheCommentAndLetsTheUserRetry', async () => {
      let commentAttempts = 0
      const fake = api({
        task: PLAIN,
        post: (path) => {
          if (path.endsWith('/comments')) {
            commentAttempts += 1
            if (commentAttempts === 1) {
              throw problem(500, 'server.error', 'Something went wrong.')
            }
            return COMMENT
          }
          return taskView(TASK_ID, 'Capture the application', { status: 'Completed' })
        },
      })
      const wrapper = await open()

      await wrapper.get('textarea').setValue('Done, see the file.')
      await button(wrapper, 'Complete task')?.trigger('click')
      await flushPromises()

      expect(wrapper.text()).toContain('The task was completed, but your comment was not saved.')
      expect(wrapper.text()).not.toContain('comment was saved')
      expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('Done, see the file.')

      await wrapper.get('form').trigger('submit')
      await flushPromises()

      expect(fake.post.mock.calls.filter(([path]) => path.endsWith('/comments'))).toHaveLength(2)
      expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('')
      expect(wrapper.text()).not.toContain('was not saved')
    })

    it('TaskDetail_DocumentsCheckWithComment_PostsTheCommentAfterTheAnswerIsAccepted', async () => {
      const fake = api({ post: (path) => (path.endsWith('/comments') ? COMMENT : taskView(TASK_ID, 'Check the documents', { status: 'Completed' })) })
      const wrapper = await open()

      await wrapper.get('textarea').setValue('Banking letter is certified.')
      await button(wrapper, 'Complete task')?.trigger('click')
      await flushPromises()
      Array.from(document.body.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find((input) => input.value === 'yes')?.click()
      await flushPromises()
      Array.from(document.body.querySelectorAll<HTMLButtonElement>('dialog button')).find((item) => item.textContent.trim() === 'Complete task')?.click()
      await flushPromises()

      expect(fake.post.mock.calls.map(([path, body]) => [path, body])).toEqual([
        [`/api/tasks/${TASK_ID}/complete`, { version: 1, documentsComplete: true }],
        [`/api/tasks/${TASK_ID}/comments`, { commentText: 'Banking letter is certified.' }],
      ])
    })
  })

  it('TaskDetail_NotFound_SaysSo', async () => {
    api({
      task: () => {
        throw problem(404, 'task.not-found', 'Not found')
      },
    })
    const wrapper = await open()

    expect(wrapper.text()).toContain('Task not found. It may be outside your scope.')
  })
})

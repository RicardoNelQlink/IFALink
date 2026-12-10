import { beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../test/api'
import {
  addComment,
  addTask,
  cancelTask,
  closeCaseAsNtu,
  completeCase,
  getCase,
  isOpenTask,
  listHistory,
  listComments,
  reassignCase,
  refusalMessage,
  reopenCase,
  taskStatusLabel,
} from './caseDetailApi'
import { CANDIDATE_USER_ID, DETAIL_CASE_ID } from './detailFixtures'

describe('caseDetailApi', () => {
  let fake: ReturnType<typeof installFakeApi>

  beforeEach(() => {
    fake = installFakeApi(() => ({}))
  })

  it('Reads_UseTheCaseRoutesWithCursorsAndSignals', async () => {
    await getCase(DETAIL_CASE_ID)
    await listComments(DETAIL_CASE_ID, 'abc')
    await listHistory(DETAIL_CASE_ID, null)

    expect(fake.get.mock.calls.map(([path]) => path)).toEqual([
      `/api/cases/${DETAIL_CASE_ID}`,
      `/api/cases/${DETAIL_CASE_ID}/comments?limit=25&cursor=abc`,
      `/api/cases/${DETAIL_CASE_ID}/history?limit=25`,
    ])
  })

  it('Actions_PostTheVersionAndTheirOwnFields', async () => {
    await reassignCase(DETAIL_CASE_ID, { version: 4, assigneeUserId: CANDIDATE_USER_ID, reason: 'Cover', alsoReassignOpenTasks: false })
    await completeCase(DETAIL_CASE_ID, 4, null)
    await completeCase(DETAIL_CASE_ID, 4, { reason: 'Client withdrew' })
    await closeCaseAsNtu(DETAIL_CASE_ID, 4, 'Other', 'Moved away')
    await closeCaseAsNtu(DETAIL_CASE_ID, 4, 'Declined', null)
    await reopenCase(DETAIL_CASE_ID, 4, 'Opened in error')
    await addComment(DETAIL_CASE_ID, 'Hello')
    await cancelTask('00000000-0000-4000-8000-000000000f02', 2, 'Not needed')
    await addTask(DETAIL_CASE_ID, 'Chase the provider', 'Call twice')
    await addTask(DETAIL_CASE_ID, 'Chase again', null)

    expect(fake.post.mock.calls).toEqual([
      [`/api/cases/${DETAIL_CASE_ID}/reassign`, { version: 4, assigneeUserId: CANDIDATE_USER_ID, reason: 'Cover', alsoReassignOpenTasks: false }],
      [`/api/cases/${DETAIL_CASE_ID}/complete`, { version: 4 }],
      [`/api/cases/${DETAIL_CASE_ID}/complete`, { version: 4, override: true, reason: 'Client withdrew' }],
      [`/api/cases/${DETAIL_CASE_ID}/not-taken-up`, { version: 4, ntuReasonCategory: 'Other', ntuReasonText: 'Moved away' }],
      [`/api/cases/${DETAIL_CASE_ID}/not-taken-up`, { version: 4, ntuReasonCategory: 'Declined' }],
      [`/api/cases/${DETAIL_CASE_ID}/reopen`, { version: 4, reason: 'Opened in error' }],
      [`/api/cases/${DETAIL_CASE_ID}/comments`, { commentText: 'Hello' }],
      ['/api/tasks/00000000-0000-4000-8000-000000000f02/cancel', { version: 2, reason: 'Not needed' }],
      [`/api/cases/${DETAIL_CASE_ID}/tasks`, { title: 'Chase the provider', description: 'Call twice' }],
      [`/api/cases/${DETAIL_CASE_ID}/tasks`, { title: 'Chase again' }],
    ])
  })

  it('RefusalMessage_ExplainsEachRefusalKind', () => {
    expect(refusalMessage(problem(403, 'permission.not-granted', 'No.'))).toContain('not permitted')
    expect(refusalMessage(problem(404, 'case.not-found', 'Gone.'))).toContain('no longer exists')
    expect(refusalMessage(problem(409, 'concurrency.stale', 'Stale.'))).toContain('Reload')
    expect(refusalMessage(problem(400, 'validation.failed', 'Not valid.', { reason: ['A reason is required.'] }))).toBe('Not valid. A reason is required.')
  })

  it('TaskHelpers_NameStatusesAndOpenTasks', () => {
    expect(taskStatusLabel('NotYetStarted')).toBe('Not Yet Started')
    expect(isOpenTask({ status: 'InProgress' })).toBe(true)
    expect(isOpenTask({ status: 'Cancelled' })).toBe(false)
  })
})

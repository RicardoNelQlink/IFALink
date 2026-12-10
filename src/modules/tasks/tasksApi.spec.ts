import { describe, expect, it } from 'vitest'
import { problem, installFakeApi } from '../../test/api'
import {
  bulkReassignTasks,
  bulkStartTasks,
  failureText,
  fetchTaskAssigneeCandidates,
  listTaskHistory,
  TASK_PRIORITY_OPTIONS,
  taskListPath,
  taskRefusalMessage,
  type TaskFilters,
} from './tasksApi'

const EMPTY: TaskFilters = {
  view: 'mine',
  status: '',
  due: '',
  priority: '',
  caseType: '',
  productProviderId: '',
  branchId: '',
  assigneeUserId: '',
  search: '',
  sort: '',
}

describe('TASK_PRIORITY_OPTIONS', () => {
  it('IFALink_kh3_TaskPriorityFilter_OffersHighMediumAndLow_AndNoLongerNormal', () => {
    expect(TASK_PRIORITY_OPTIONS.map((option) => option.value)).toEqual(['', 'High', 'Medium', 'Low'])
    expect(TASK_PRIORITY_OPTIONS.map((option) => option.label)).not.toContain('Normal')
  })
})

describe('taskListPath', () => {
  it('TaskListPath_NoFilters_AsksForMyTasksAndThePageSize', () => {
    expect(taskListPath(EMPTY, null)).toBe('/api/tasks?limit=50&view=mine')
  })

  it('TaskListPath_TeamViewWithEveryFilter_NamesEachApiParameter_AndNoQueueFilter', () => {
    // Was the queue view with its claimed and queue filters: BRS v1.7 (28 November 2026) has no queue view.
    const path = taskListPath(
      { ...EMPTY, view: 'team', status: 'InProgress', due: 'overdue', priority: 'High', caseType: 'Servicing', productProviderId: 'p1', branchId: 'b1', assigneeUserId: 'u1', search: 'filing', sort: '-priority' },
      'next-1',
    )
    expect(Object.fromEntries(new URLSearchParams(path.split('?')[1]))).toEqual({
      limit: '50',
      view: 'team',
      status: 'InProgress',
      due: 'overdue',
      priority: 'High',
      caseType: 'Servicing',
      productProviderId: 'p1',
      branchId: 'b1',
      assigneeUserId: 'u1',
      search: 'filing',
      sort: '-priority',
      cursor: 'next-1',
    })
  })

  it('TaskListPath_LongSearchWithSpaces_IsTrimmedAndCutToOneHundredCharacters', () => {
    const path = taskListPath({ ...EMPTY, search: `  ${'a'.repeat(120)}  ` }, null)
    expect(new URLSearchParams(path.split('?')[1]).get('search')).toBe('a'.repeat(100))
  })

  it('TaskListPath_MyTasks_LeavesOutTheAssigneeFilter', () => {
    expect(taskListPath({ ...EMPTY, assigneeUserId: 'u1' }, null)).toBe('/api/tasks?limit=50&view=mine')
  })
})

describe('task endpoints', () => {
  it('ListTaskHistory_Cursor_AsksTheTaskEndpoint', async () => {
    const api = installFakeApi(() => ({ items: [], nextCursor: null }))
    await listTaskHistory('t1', 'next-1')
    expect(api.get).toHaveBeenCalledWith('/api/tasks/t1/history?limit=25&cursor=next-1', undefined)
  })

  it('BulkActions_Tasks_PostToTheBulkEndpoints', async () => {
    const api = installFakeApi(() => ({ succeeded: [], failed: [] }))
    const tasks = [{ id: 't1', version: 1 }]
    await bulkStartTasks(tasks)
    await bulkReassignTasks({ tasks, assigneeUserId: 'u1', reason: 'Cover' })
    // There is no bulk claim (BRS v1.7, no queue-based allocation).
    expect(api.post).toHaveBeenCalledTimes(2)
    expect(api.post).toHaveBeenNthCalledWith(1, '/api/tasks/bulk/start', { tasks })
    expect(api.post).toHaveBeenNthCalledWith(2, '/api/tasks/bulk/reassign', { tasks, assigneeUserId: 'u1', reason: 'Cover' })
  })
})

describe('assignee candidates', () => {
  it('FetchTaskAssigneeCandidates_ReadsTheTasksOwnEndpoint_WithSearchAndCursor', async () => {
    const api = installFakeApi(() => ({ items: [], nextCursor: null }))
    await fetchTaskAssigneeCandidates('t1', { search: ' Ann ', cursor: 'c1' })
    await fetchTaskAssigneeCandidates('t1')
    expect(api.get).toHaveBeenNthCalledWith(1, '/api/tasks/t1/assignee-candidates?limit=25&search=Ann&cursor=c1', { refusal: 'inline' })
    expect(api.get).toHaveBeenNthCalledWith(2, '/api/tasks/t1/assignee-candidates?limit=25', { refusal: 'inline' })
  })
})

describe('messages', () => {
  it('FailureText_KnownAndUnknownCodes_AreInPlainWords', () => {
    expect(failureText({ taskId: 't1', status: 409, code: 'concurrency.stale', errors: null })).toBe('Changed by someone else since the list was read.')
    expect(failureText({ taskId: 't1', status: 418, code: 'other', errors: null })).toBe('Refused (418).')
  })

  it('TaskRefusalMessage_EachStatus_ExplainsWhatToDo', () => {
    expect(taskRefusalMessage(problem(404, 'task.not-found', 'Not found'))).toContain('outside your scope')
    expect(taskRefusalMessage(problem(403, 'permission.not-granted', 'No.'))).toContain('not permitted')
    expect(taskRefusalMessage(problem(409, 'concurrency.stale', 'Stale'))).toContain('Reload the list')
  })
})

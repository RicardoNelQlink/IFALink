import type { TaskListItem } from './tasksApi'

/** Obviously fake identifiers and tasks for tests: low-entropy GUIDs and example names. */
export const TASK_A_ID = '00000000-0000-4000-8000-000000000d11'
export const TASK_B_ID = '00000000-0000-4000-8000-000000000d12'
export const TASK_C_ID = '00000000-0000-4000-8000-000000000d13'
export const TASK_CASE_ID = '00000000-0000-4000-8000-000000000c11'

export function taskItem(id: string, number: string, overrides: Partial<TaskListItem> = {}): TaskListItem {
  return {
    id,
    taskNumber: number,
    title: `Task ${number}`,
    caseId: TASK_CASE_ID,
    caseNumber: 'NB-26-00001',
    caseType: 'NewBusiness',
    status: 'InProgress',
    priority: 'Medium',
    isMandatory: false,
    dueDate: '2026-10-30',
    dueState: 'Upcoming',
    isSlaBreached: false,
    slaActivatedAt: '2026-10-20T08:00:00Z',
    assigneeUserId: null,
    holderName: null,
    createdAt: '2026-10-20T08:00:00Z',
    version: 1,
    startedAt: '2026-10-20T08:00:00Z',
    providerName: 'Example Life',
    clientSurname: 'Example',
    slaBusinessDays: 5,
    ...overrides,
  }
}

export const TASK_A = taskItem(TASK_A_ID, 'T-26-00001', { dueState: 'Overdue', dueDate: '2026-10-20', priority: 'High', isSlaBreached: true })
/** A task no user holds: one recorded in a queue before BRS v1.7, until it is reassigned (no task goes to a queue now). */
export const TASK_B = taskItem(TASK_B_ID, 'T-26-00002', { status: 'NotYetStarted', dueDate: null, dueState: 'NoDueDate', startedAt: null, assigneeUserId: null, holderName: null })
export const TASK_C = taskItem(TASK_C_ID, 'T-26-00003', {
  assigneeUserId: '00000000-0000-4000-8000-000000000001',
  holderName: 'Ada Example',
})

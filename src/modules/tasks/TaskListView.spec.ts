import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { FAKE_USER_ID, sampleMe, seedSession } from '../../test/session'
import { TASK_A, TASK_A_ID, TASK_B, TASK_B_ID, TASK_C, TASK_C_ID, taskItem } from './fixtures'
import TaskListView from './TaskListView.vue'

describe('TaskListView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  type Handler = (path: string, body?: unknown) => unknown

  function api(rows = [TASK_A, TASK_B, TASK_C], extra: Handler = () => undefined) {
    return installFakeApi((path, body) => {
      const special = extra(path, body)
      if (special !== undefined) {
        return special
      }
      if (path.startsWith('/api/lookups/')) {
        return { items: [{ id: 'x1', code: 'X1', name: 'Example Option' }], nextCursor: null }
      }
      if (path.startsWith('/api/tasks?')) {
        return { items: rows, nextCursor: null, counts: { mine: rows.length, team: 9 } }
      }
      return { items: [], nextCursor: null }
    })
  }

  async function open(url = '/tasks', permissions = ['content.view', 'task.execute']) {
    seedSession(sampleMe({ permissions }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(TaskListView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  type Wrapper = Awaited<ReturnType<typeof open>>['wrapper']

  function button(wrapper: Wrapper, text: string) {
    return wrapper.findAll('button').find((item) => item.text() === text)
  }

  function taskCalls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/tasks?'))
  }

  function field(wrapper: Wrapper, label: string) {
    const target = wrapper.findAll('label').find((item) => item.text() === label)?.attributes('for') ?? ''
    return wrapper.get(`[id="${target}"]`)
  }

  it('TaskList_OpenedFromMyWorkload_SendsDueGroupAndShowsItInTheDueFilter', async () => {
    const fake = api()
    const { wrapper } = await open('/tasks?view=mine&due=DueThisWeek')

    expect(taskCalls(fake)).toEqual(['/api/tasks?limit=50&view=mine&due=DueThisWeek'])
    expect((field(wrapper, 'Due').element as HTMLSelectElement).value).toBe('DueThisWeek')
  })

  it('TaskList_Loaded_ShowsRowsLinkingToTheTaskAndTheCaseWithDueAndHolder', async () => {
    const fake = api()
    const { wrapper } = await open()

    expect(taskCalls(fake)).toEqual(['/api/tasks?limit=50&view=mine'])
    expect(wrapper.get('h1').text()).toBe('My tasks')
    expect(wrapper.findAll('tbody tr:not(.data-table__group)')).toHaveLength(3)
    const links = wrapper.findAll('tbody tr:not(.data-table__group)')[0]?.findAll('a') ?? []
    expect(links.map((link) => [link.text(), link.attributes('href')])).toEqual([
      ['Task T-26-00001', `/tasks/${TASK_A.id}`],
      ['NB-26-00001', '/cases/00000000-0000-4000-8000-000000000c11'],
    ])
    expect(wrapper.text()).toContain('T-26-00001')
    expect(wrapper.findAll('thead th').some((cell) => cell.text().startsWith('Assignee'))).toBe(false)
  })

  it('E05_R15_TaskList_GroupsTheTasksByDueState', async () => {
    api([
      taskItem(TASK_C_ID, 'T-26-00005', { status: 'InProgress', dueDate: null, dueState: 'NoDueDate' }),
      TASK_B,
      taskItem(TASK_A_ID, 'T-26-00004', { dueState: 'DueToday', dueDate: '2026-10-22' }),
      TASK_A,
    ])
    const { wrapper } = await open()

    expect(wrapper.findAll('tbody tr.data-table__group').map((row) => row.text().replace(/\s+/g, ' '))).toEqual(['Breached 1', 'Due today 1', 'Upcoming 1', 'No SLA 1'])
    expect(wrapper.findAll('tbody tr:not(.data-table__group)').map((row) => row.text())).toEqual([
      expect.stringContaining('T-26-00001'),
      expect.stringContaining('T-26-00004'),
      expect.stringContaining('T-26-00002'),
      expect.stringContaining('T-26-00005'),
    ])
    expect(wrapper.findAll('tbody th[scope="rowgroup"]')).toHaveLength(4)
  })

  it('TaskList_TeamView_ShowsWhoHoldsEachTask', async () => {
    api()
    const { wrapper } = await open('/tasks?view=team', ['content.view', 'task.execute', 'task.manage'])

    expect(wrapper.get('h1').text()).toBe('Team tasks')
    // Frame 12d: the holder column is headed "Assignee".
    expect(wrapper.findAll('thead th').some((cell) => cell.text().startsWith('Assignee'))).toBe(true)
    // BRS v1.7: a task no user holds (one recorded in a queue before then) shows no holder, never a queue.
    expect(wrapper.text()).not.toContain('(queue')
    expect(wrapper.text()).toContain('You')
  })

  it('TaskList_BreachedTask_ShowsBadgeInTextAndOthersDoNot', async () => {
    api([TASK_A, TASK_B, taskItem(TASK_C_ID, 'T-26-00007', { status: 'Completed', dueState: null, isSlaBreached: true })])
    const { wrapper } = await open()

    const rows = wrapper.findAll('tbody tr:not(.data-table__group)')
    expect(rows[0]?.text()).toContain('T-26-00001')
    expect(rows[0]?.text()).toContain('Breached')
    expect(rows[1]?.text()).toContain('T-26-00007')
    expect(rows[1]?.text()).toContain('Breached')
    expect(rows[2]?.text()).toContain('T-26-00002')
    expect(rows[2]?.text()).not.toContain('Breached')
    expect(rows[2]?.text()).toContain('SLA not started')
  })

  it('TaskList_Loaded_ShowsClientSurnameAndProviderOfEachTask', async () => {
    api([TASK_A, taskItem(TASK_B_ID, 'T-26-00008', { providerName: null, clientSurname: null })])
    const { wrapper } = await open()

    const rows = wrapper.findAll('tbody tr:not(.data-table__group)')
    expect(wrapper.findAll('thead th').map((cell) => cell.text())).toEqual(expect.arrayContaining(['Client', 'Provider']))
    expect(rows[0]?.text()).toContain('Example')
    expect(rows[0]?.text()).toContain('Example Life')
    expect(rows[1]?.findAll('td').slice(2, 4).map((cell) => cell.text())).toEqual(['–', '–'])
  })

  it('E05_R15_TaskList_NotStartedTaskWithSlaIsUpcomingAndOneWithoutIsNoSla', async () => {
    api([
      taskItem(TASK_A_ID, 'T-26-00010', { status: 'NotYetStarted', dueDate: null, dueState: 'NoDueDate', startedAt: null, slaBusinessDays: 3 }),
      taskItem(TASK_B_ID, 'T-26-00011', { status: 'NotYetStarted', dueDate: null, dueState: 'NoDueDate', startedAt: null, slaBusinessDays: null }),
    ])
    const { wrapper } = await open()

    expect(wrapper.findAll('tbody tr.data-table__group').map((row) => row.text().replace(/\s+/g, ' '))).toEqual(['Upcoming 1', 'No SLA 1'])
    const rows = wrapper.findAll('tbody tr:not(.data-table__group)')
    expect(rows[0]?.text()).toContain('3 business days from the start')
    expect(rows[0]?.text()).toContain('SLA not started')
    expect(rows[1]?.text()).toContain('No SLA')
    expect(rows[1]?.text()).not.toContain('SLA not started')
  })

  it('TaskList_StartedTask_ShowsWhenItWasStartedBesideItsDueDate', async () => {
    api([taskItem(TASK_A_ID, 'T-26-00012', { startedAt: '2026-10-21T07:30:00Z', dueDate: '2026-10-28', dueState: 'Upcoming' })])
    const { wrapper } = await open()

    expect(wrapper.get('tbody tr:not(.data-table__group)').text()).toContain('Started 21 Oct 2026')
  })

  it('TaskList_SearchTyped_SendsItAfterThePauseAndKeepsItInTheRoute', async () => {
    const fake = api()
    const { wrapper, router } = await open()
    vi.useFakeTimers()

    await field(wrapper, 'Search tasks').setValue('T-26-000')
    await field(wrapper, 'Search tasks').setValue('T-26-0001')
    expect(taskCalls(fake)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(400)
    vi.useRealTimers()
    await flushPromises()

    expect(router.currentRoute.value.query['search']).toBe('T-26-0001')
    expect(taskCalls(fake)).toEqual(['/api/tasks?limit=50&view=mine', '/api/tasks?limit=50&view=mine&search=T-26-0001'])
  })

  it('TaskList_SearchBox_AllowsAtMostOneHundredCharactersAndShowsTheRouteValue', async () => {
    const fake = api()
    const { wrapper } = await open('/tasks?search=filing')

    expect(field(wrapper, 'Search tasks').attributes('maxlength')).toBe('100')
    expect((field(wrapper, 'Search tasks').element as HTMLInputElement).value).toBe('filing')
    expect(taskCalls(fake)).toEqual(['/api/tasks?limit=50&view=mine&search=filing'])
  })

  it('TaskList_SearchWithNoMatch_SaysWhatWasSearchedFor', async () => {
    api([])
    const { wrapper } = await open('/tasks?search=zzz')

    expect(wrapper.text()).toContain('No tasks match "zzz" and these filters.')
  })

  it('TaskList_NoCaseScope_ShowsADashInsteadOfACaseLink', async () => {
    api([taskItem(TASK_A_ID, 'T-26-00009', { caseNumber: null, caseType: null })])
    const { wrapper } = await open()

    expect(wrapper.findAll('tbody tr a').map((link) => link.attributes('href'))).toEqual([`/tasks/${TASK_A_ID}`])
  })

  it('TaskList_NoTasks_ShowsEmptyMessage', async () => {
    api([])
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('You hold no open tasks at the moment.')
  })

  it('TaskList_ApiFails_ShowsRetryableError', async () => {
    installFakeApi((path) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      throw problem(500, 'server.error', 'Something went wrong.')
    })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('Something went wrong.')
    expect(wrapper.find('[role="alert"] button, button.button').exists()).toBe(true)
  })

  it('TaskList_ReopenedAndItsRefreshFails_OffersNoSelectionOrBulkActionOnTheKeptRows_IFALink_qe01', async () => {
    api()
    const first = await open()
    expect(first.wrapper.text()).toContain(TASK_A.taskNumber)
    first.wrapper.unmount()
    let fail: (reason: Error) => void = () => undefined
    installFakeApi((path) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      return new Promise((_resolve, reject) => {
        fail = reject
      })
    })
    const { wrapper } = await open()
    // The kept rows show while they are read again, and may be ticked.
    await wrapper.get(`[aria-label="Select task ${TASK_A.taskNumber}"]`).setValue(true)
    expect(button(wrapper, 'Start selected (1)')?.attributes('disabled')).toBeUndefined()

    fail(problem(500, 'server.error', 'Something went wrong.'))
    await flushPromises()

    expect(wrapper.text()).toContain('Something went wrong.')
    expect(wrapper.find('#select-all-tasks').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('selected (')
    expect(button(wrapper, 'Start selected')?.attributes('disabled')).toBeDefined()
  })

  it('TaskList_Loading_ShowsLoadingState', async () => {
    seedSession(sampleMe({ permissions: ['content.view'] }))
    installFakeApi((path) => (path.startsWith('/api/lookups/') ? { items: [], nextCursor: null } : new Promise(() => undefined)))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/tasks')
    const wrapper = mount(TaskListView, { global: { plugins: [router] } })
    await flushPromises()

    expect(wrapper.find('[aria-busy="true"], [role="status"]').exists()).toBe(true)
  })

  it('TaskList_WithoutTaskManage_OffersMyTasksOnly_AndNoQueue', async () => {
    api()
    const { wrapper } = await open()

    const labels = wrapper.findAll('[role="tab"]').map((item) => item.text())
    expect(labels).toEqual(['My tasks (3)'])
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('My tasks (3)')
  })

  it('TaskList_TaskManage_OffersTeamAndReadsIt', async () => {
    const fake = api()
    const { wrapper, router } = await open('/tasks', ['content.view', 'task.execute', 'task.manage'])

    expect(wrapper.findAll('[role="tab"]').map((item) => item.text())).toEqual(['My tasks (3)', 'Team tasks (9)'])
    await wrapper.findAll('[role="tab"]')[1]?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query['view']).toBe('team')
    expect(taskCalls(fake).at(-1)).toBe('/api/tasks?limit=50&view=team')
    // The arrow keys wrap between the two views.
    await wrapper.findAll('[role="tab"]')[1]?.trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(router.currentRoute.value.query['view']).toBeUndefined()
  })

  it('TaskList_TeamLinkWithoutTaskManage_FallsBackToMyTasks', async () => {
    const fake = api()
    await open('/tasks?view=team')

    expect(taskCalls(fake)).toEqual(['/api/tasks?limit=50&view=mine'])
  })

  it('TaskList_FilterAndSortChosen_ReadsFromApiAndKeepsThemInRouteQuery_WithNoQueueOrClaimedFilter', async () => {
    const fake = api()
    const { wrapper, router } = await open('/tasks?view=team', ['content.view', 'task.execute', 'task.manage'])

    expect(wrapper.find('select[aria-label="Claimed"], select[aria-label="Queue"]').exists()).toBe(false)
    await field(wrapper, 'Due').setValue('overdue')
    await flushPromises()
    await field(wrapper, 'Sort by').setValue('-priority')
    await flushPromises()

    expect(taskCalls(fake).at(-1)).toBe('/api/tasks?limit=50&view=team&due=overdue&sort=-priority')
    expect(router.currentRoute.value.query).toMatchObject({ due: 'overdue', sort: '-priority' })
  })

  it('TaskList_AQueueViewLink_FallsBackToMyTasks', async () => {
    // BRS v1.7 (28 November 2026): there is no queue view.
    const fake = api()
    await open('/tasks?view=queue')

    expect(taskCalls(fake)).toEqual(['/api/tasks?limit=50&view=mine'])
  })

  it('TaskList_HeaderClicked_SortsByThatFieldThenReverses', async () => {
    const fake = api()
    const { wrapper } = await open()

    await wrapper.findAll('thead button').find((item) => item.text().startsWith('Task'))?.trigger('click')
    await flushPromises()
    expect(taskCalls(fake).at(-1)).toBe('/api/tasks?limit=50&view=mine&sort=taskNumber')

    await wrapper.findAll('thead button').find((item) => item.text().startsWith('Task'))?.trigger('click')
    await flushPromises()
    expect(taskCalls(fake).at(-1)).toBe('/api/tasks?limit=50&view=mine&sort=-taskNumber')
  })

  it('TaskList_NextCursor_LoadMoreAppendsThePage', async () => {
    let calls = 0
    const fake = installFakeApi((path) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      calls += 1
      return calls === 1 ? { items: [TASK_A], nextCursor: 'c2', counts: { mine: 2, team: 0 } } : { items: [TASK_B], nextCursor: null, counts: { mine: 2, team: 0 } }
    })
    const { wrapper } = await open()

    await button(wrapper, 'Load more')?.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('tbody tr:not(.data-table__group)')).toHaveLength(2)
    expect(fake.get.mock.calls.map(([path]) => path).at(-1)).toContain('cursor=c2')
  })

  it('TaskList_WithoutTaskExecute_ShowsNoSelection_AndNoClaimOrRelease', async () => {
    api()
    const { wrapper } = await open('/tasks', ['content.view'])

    expect(wrapper.findAll('input[type="checkbox"]')).toHaveLength(0)
    expect(button(wrapper, 'Claim')).toBeUndefined()
    expect(button(wrapper, 'Release')).toBeUndefined()
    expect(button(wrapper, 'History')).toBeDefined()
  })

  it('TaskList_BulkStart_SendsSelectedTasksWithVersionsAndListsFailures', async () => {
    const fake = api([TASK_A, TASK_B], (path) => {
      if (path === '/api/tasks/bulk/start') {
        return { succeeded: [{ id: TASK_A_ID }], failed: [{ taskId: TASK_B_ID, status: 409, code: 'task.invalid-transition', errors: null }] }
      }
      return undefined
    })
    const { wrapper } = await open()

    expect(button(wrapper, 'Start selected')?.attributes('disabled')).toBeDefined()
    await wrapper.get(`[aria-label="Select task ${TASK_A.taskNumber}"]`).setValue(true)
    await wrapper.get(`[aria-label="Select task ${TASK_B.taskNumber}"]`).setValue(true)
    expect(wrapper.text()).toContain('2 selected')
    expect(wrapper.findAll('button').some((item) => item.text().startsWith('Claim selected'))).toBe(false)

    await button(wrapper, 'Start selected (2)')?.trigger('click')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith('/api/tasks/bulk/start', { tasks: [{ id: TASK_A_ID, version: 1 }, { id: TASK_B_ID, version: 1 }] })
    expect(wrapper.text()).toContain('1 task started; 1 could not be started:')
    expect(wrapper.text()).toContain(`${TASK_B.taskNumber}: The task’s status does not allow this.`)
    expect(wrapper.findAll('input[type="checkbox"]:checked')).toHaveLength(0)
  })

  it('TaskList_BulkReassign_NeedsTaskManage_ReadsTheFirstTasksCandidatesAndSendsTheChosenUser_NeverAQueue', async () => {
    const fake = api([TASK_A], (path) => {
      if (path.startsWith(`/api/tasks/${TASK_A_ID}/assignee-candidates`)) {
        // The API's queues is always empty (BRS v1.7); a queue it might list is not offered.
        return { items: [{ userId: 'u1', displayName: 'Bea Cape', role: 'OperationalAdministrator' }], nextCursor: null, queues: [{ queueId: 'q1', code: 'CPT', name: 'Cape Town', branchId: null }] }
      }
      if (path === '/api/tasks/bulk/reassign') {
        return { succeeded: [{ id: TASK_A_ID }], failed: [] }
      }
      return undefined
    })
    const without = await open()
    await without.wrapper.get(`[aria-label="Select task ${TASK_A.taskNumber}"]`).setValue(true)
    expect(button(without.wrapper, 'Reassign')).toBeUndefined()
    without.wrapper.unmount()

    const { wrapper } = await open('/tasks', ['content.view', 'task.execute', 'task.manage'])
    await wrapper.get(`[aria-label="Select task ${TASK_A.taskNumber}"]`).setValue(true)
    await button(wrapper, 'Reassign')?.trigger('click')
    await flushPromises()

    const input = document.body.querySelector<HTMLInputElement>('input[role="combobox"]')
    input?.focus()
    input?.dispatchEvent(new Event('focus'))
    await flushPromises()
    const options = Array.from(document.body.querySelectorAll<HTMLElement>('[role="option"]'))
    expect(options.some((item) => item.textContent.includes('Cape Town'))).toBe(false)
    const option = options.find((item) => item.textContent.includes('Bea Cape'))
    option?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    option?.click()
    await flushPromises()
    Array.from(document.body.querySelectorAll<HTMLButtonElement>('dialog button')).find((item) => item.textContent.trim() === 'Reassign')?.click()
    await flushPromises()

    expect(fake.get.mock.calls.some(([path]) => path.startsWith(`/api/tasks/${TASK_A_ID}/assignee-candidates`))).toBe(true)
    expect(fake.post).toHaveBeenCalledWith('/api/tasks/bulk/reassign', { tasks: [{ id: TASK_A_ID, version: 1 }], assigneeUserId: 'u1' })
    expect(wrapper.text()).toContain('1 task reassigned.')
  })

  it('TaskList_History_OpensDialogListingTheTasksEvents', async () => {
    const fake = api([TASK_A], (path) =>
      path.startsWith(`/api/tasks/${TASK_A_ID}/history`)
        ? {
            items: [{ id: 'h1', occurredAt: '2026-10-20T08:00:00Z', actorUserId: FAKE_USER_ID, actorName: 'Ada Example', isCrossTenant: false, action: 'Claimed', beforeValues: null, afterValues: null, reason: 'Covering' }],
            nextCursor: null,
          }
        : undefined,
    )
    const { wrapper } = await open()

    await wrapper.get(`[aria-label="History of task ${TASK_A.taskNumber}"]`).trigger('click')
    await flushPromises()

    expect(fake.get).toHaveBeenCalledWith(`/api/tasks/${TASK_A_ID}/history?limit=25`, expect.anything())
    expect(wrapper.get('dialog').text()).toContain('by Ada Example')
    expect(wrapper.get('dialog').text()).toContain('Reason: Covering')

    await wrapper.findAll('dialog button').find((item) => item.text() === 'Close')?.trigger('click')
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('TaskList_HistoryNotFound_ShowsTheMessageInTheDialog', async () => {
    api([TASK_A], (path) => {
      if (path.includes('/history')) {
        throw problem(404, 'task.not-found', 'The task was not found.')
      }
      return undefined
    })
    const { wrapper } = await open()

    await wrapper.get(`[aria-label="History of task ${TASK_A.taskNumber}"]`).trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain('no longer exists or is outside your scope')
  })
})

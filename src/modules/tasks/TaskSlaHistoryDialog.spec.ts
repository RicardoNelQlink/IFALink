import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../test/api'
import TaskSlaHistoryDialog from './TaskSlaHistoryDialog.vue'
import type { TaskSlaOverrideEntry } from './tasksApi'

const TASK_ID = '00000000-0000-4000-8000-000000000d11'

function entry(id: string, overrides: Partial<TaskSlaOverrideEntry> = {}): TaskSlaOverrideEntry {
  return {
    id,
    taskId: TASK_ID,
    overrideType: 'DueDate',
    previousDueDate: '2099-01-05',
    newDueDate: '2099-02-01',
    reason: 'Provider turnaround',
    actionedByUserId: '00000000-0000-4000-8000-000000000001',
    actionedByName: 'Ada Example',
    actionedAt: '2026-10-27T08:00:00Z',
    ...overrides,
  }
}

async function open() {
  const wrapper = mount(TaskSlaHistoryDialog, { props: { taskId: TASK_ID, taskTitle: 'Capture the application' }, attachTo: document.body })
  await flushPromises()
  return wrapper
}

describe('TaskSlaHistoryDialog', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('SlaHistory_Loaded_ListsOverridesAndRestarts', async () => {
    const api = installFakeApi(() => ({ items: [entry('a'), entry('b', { overrideType: 'RestartSla', reason: 'Rework', actionedByName: null })], nextCursor: null }))
    const wrapper = await open()

    expect(api.get).toHaveBeenCalledWith(`/api/tasks/${TASK_ID}/sla-overrides?limit=25`, { signal: expect.any(AbortSignal) })
    const text = wrapper.text()
    for (const expected of ['SLA history of Capture the application', 'Due date overridden', 'by Ada Example', 'Reason: Provider turnaround', 'SLA restarted', 'by Another user', 'Reason: Rework']) {
      expect(text).toContain(expected)
    }
  })

  it('SlaHistory_NothingRecorded_ShowsEmptyState', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))
    const wrapper = await open()

    expect(wrapper.text()).toContain('has not been overridden')
  })

  it('SlaHistory_Fails_ShowsRetryableError', async () => {
    let fail = true
    installFakeApi(() => {
      if (fail) {
        throw problem(500, 'server.error', 'History is unavailable.')
      }
      return { items: [entry('a')], nextCursor: null }
    })
    const wrapper = await open()
    expect(wrapper.text()).toContain('History is unavailable.')

    fail = false
    await wrapper.findAll('button').find((item) => item.text() === 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Provider turnaround')
  })

  it('SlaHistory_MorePages_LoadsTheNextWithTheCursor', async () => {
    const api = installFakeApi((path) => (path.includes('cursor=c1') ? { items: [entry('b', { reason: 'Second page' })], nextCursor: null } : { items: [entry('a')], nextCursor: 'c1' }))
    const wrapper = await open()

    await wrapper.findAll('button').find((item) => item.text() === 'Load more')?.trigger('click')
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith(`/api/tasks/${TASK_ID}/sla-overrides?limit=25&cursor=c1`, { signal: expect.any(AbortSignal) })
    expect(wrapper.text()).toContain('Second page')
    expect(wrapper.text()).toContain('Provider turnaround')
  })

  it('SlaHistory_Escape_Closes', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))
    const wrapper = await open()
    await wrapper.get('dialog').trigger('keydown', { key: 'Escape' })

    expect(wrapper.emitted('close')).toHaveLength(1)
  })
})

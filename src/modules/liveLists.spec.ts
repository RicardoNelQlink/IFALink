import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Component } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../router'
import { createIdleMonitor, type SessionChannel, type SessionMessage } from '../session/idle'
import { LIVE_UPDATE_SETTLE_MS, useLiveUpdatesStore } from '../stores/liveUpdates'
import { stubMatchMedia } from '../test/matchMedia'
import { installFakeApi, type FakeApi } from '../test/api'
import { deferred } from '../test/cachedApi'
import { sampleMe, seedSession } from '../test/session'
import { setTabVisibility } from '../test/visibility'
import { caseItem } from './cases/fixtures'
import CaseListView from './cases/CaseListView.vue'
import CaseTaskDashboardView from './dashboards/CaseTaskDashboardView.vue'
import { managerDashboard } from './dashboards/fixtures'
import { pushedNotification } from './notifications/fixtures'
import { taskItem } from './tasks/fixtures'
import TaskListView from './tasks/TaskListView.vue'

/** Obviously fake records: the one listed when the screen opens, the one a notification assigns, and one on a later page. */
interface Records {
  listed: { id: string; number: string }
  assigned: { id: string; number: string }
  later: { id: string; number: string }
}

interface LiveList {
  name: string
  view: Component
  screen: string
  /** The record type a notification links to for this list. */
  linkEntityType: 'Case' | 'Task'
  /** The notification type that assigns such a record. */
  assignment: string
  apiPrefix: string
  records: Records
  /** A page of the list holding the given records, with the counts the list shows beside it, if any. */
  page: (records: { id: string; number: string }[], nextCursor: string | null, count?: number) => unknown
}

const CASE_RECORDS: Records = {
  listed: { id: '00000000-0000-4000-8000-000000000c11', number: 'NB-26-00001' },
  assigned: { id: '00000000-0000-4000-8000-000000000c12', number: 'SV-26-00002' },
  later: { id: '00000000-0000-4000-8000-000000000c13', number: 'NB-26-00003' },
}

const TASK_RECORDS: Records = {
  listed: { id: '00000000-0000-4000-8000-000000000d11', number: 'T-26-00001' },
  assigned: { id: '00000000-0000-4000-8000-000000000d12', number: 'T-26-00002' },
  later: { id: '00000000-0000-4000-8000-000000000d13', number: 'T-26-00003' },
}

const LISTS: LiveList[] = [
  {
    name: 'Cases',
    view: CaseListView,
    screen: '/cases',
    linkEntityType: 'Case',
    assignment: 'CaseAssigned',
    apiPrefix: '/api/cases',
    records: CASE_RECORDS,
    page: (records, nextCursor) => ({ items: records.map((record) => caseItem(record.id, record.number)), nextCursor }),
  },
  {
    name: 'Tasks',
    view: TaskListView,
    screen: '/tasks',
    linkEntityType: 'Task',
    assignment: 'TaskAssigned',
    apiPrefix: '/api/tasks',
    records: TASK_RECORDS,
    page: (records, nextCursor, count) => ({
      items: records.map((record) => taskItem(record.id, record.number)),
      nextCursor,
      counts: { mine: count ?? records.length, team: count ?? records.length },
    }),
  },
]

/** What the fake API answers for the list: the first page, and the page after the first page's cursor. */
interface World {
  first: unknown
  more: unknown
}

const mounted: VueWrapper[] = []

async function open(list: LiveList, world: World): Promise<{ wrapper: VueWrapper; fake: FakeApi }> {
  const fake = installFakeApi((path) => {
    if (path.startsWith('/api/lookups/')) {
      return { items: [], nextCursor: null }
    }
    if (path.startsWith(list.apiPrefix)) {
      return path.includes('cursor=') ? world.more : world.first
    }
    throw new Error(`unexpected ${path}`)
  })
  const router = createAppRouter(createMemoryHistory())
  await router.push(list.screen)
  const wrapper = mount(list.view, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, fake }
}

/** The first-page reads of the list: a "Load more" read carries a cursor. */
function firstPageReads(fake: FakeApi, list: LiveList): string[] {
  return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith(list.apiPrefix) && !path.includes('cursor='))
}

function listReads(fake: FakeApi, list: LiveList): string[] {
  return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith(list.apiPrefix))
}

/** A notification pushed to the signed-in user, as the application hands it on from the hub. */
function push(type: string, linkEntityType: string, linkEntityId: string, overrides: { title?: string; body?: string } = {}): void {
  useLiveUpdatesStore().received(pushedNotification(type, linkEntityType, linkEntityId, overrides))
}

function highlighted(wrapper: VueWrapper) {
  return wrapper.findAll('tbody tr[data-live-highlight]')
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

const loading = '[role="status"][aria-busy="true"]'

const cases = LISTS.map((list) => [list.name, list] as const)

describe('main lists update from pushed notifications (IFALink-qe04)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['content.view', 'task.execute', 'task.manage', 'dashboard.progress.view'] }))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    setTabVisibility('visible')
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it.each(cases)('IFALink_qe04_LiveList_%s_AssignmentNotification_ReadsTheFirstPageAgainInPlace_AndHighlightsTheLinkedRow', async (_name, list) => {
    const { listed, assigned } = list.records
    const world: World = { first: list.page([listed], null), more: null }
    const { wrapper, fake } = await open(list, world)
    expect(firstPageReads(fake, list)).toHaveLength(1)
    const answer = deferred<unknown>()
    world.first = answer.promise

    push(list.assignment, list.linkEntityType, assigned.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()

    // Read in place: the rows on screen stay, with the table busy, and the loading state never shows.
    expect(firstPageReads(fake, list)).toHaveLength(2)
    expect(wrapper.text()).toContain(listed.number)
    expect(wrapper.find(loading).exists()).toBe(false)
    expect(wrapper.get('table').attributes('aria-busy')).toBe('true')

    answer.resolve(list.page([assigned, listed], null))
    await flushPromises()

    expect(wrapper.text()).toContain(assigned.number)
    expect(wrapper.text()).toContain(listed.number)
    expect(highlighted(wrapper)).toHaveLength(1)
    expect(highlighted(wrapper)[0]?.text()).toContain(assigned.number)
  })

  it.each(cases)('IFALink_qe04_LiveList_%s_NotificationForARecordTheApiDoesNotList_AddsNoRowAndHighlightsNothing', async (_name, list) => {
    const { listed, assigned } = list.records
    const world: World = { first: list.page([listed], null), more: null }
    const { wrapper, fake } = await open(list, world)
    const rowsBefore = wrapper.findAll('tbody tr').length

    // The API decides what the user may see: here it does not list the record the notification names.
    push(list.assignment, list.linkEntityType, assigned.id, { title: `${assigned.number} assigned to you`, body: 'Client Notified-Only, policy P-NOTIFIED' })
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()

    expect(firstPageReads(fake, list)).toHaveLength(2)
    expect(wrapper.findAll('tbody tr')).toHaveLength(rowsBefore)
    expect(wrapper.text()).toContain(listed.number)
    expect(wrapper.text()).not.toContain(assigned.number)
    expect(wrapper.text()).not.toContain('Notified-Only')
    expect(wrapper.text()).not.toContain('P-NOTIFIED')
    expect(highlighted(wrapper)).toHaveLength(0)
  })

  it.each(cases)('IFALink_qe04_LiveList_%s_SeveralNotificationsWithinASecond_ReadTheListOnce', async (_name, list) => {
    const { listed, assigned, later } = list.records
    const world: World = { first: list.page([listed], null), more: null }
    const { fake } = await open(list, world)
    world.first = list.page([assigned, later, listed], null)

    push(list.assignment, list.linkEntityType, assigned.id)
    await vi.advanceTimersByTimeAsync(250)
    push(list.assignment, list.linkEntityType, later.id)
    await vi.advanceTimersByTimeAsync(250)
    push('SlaBreached', list.linkEntityType, listed.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)
    await flushPromises()

    expect(firstPageReads(fake, list)).toHaveLength(2)
  })

  it.each(cases)('IFALink_qe04_LiveList_%s_NotificationLinkingNoCaseOrTask_ReadsNothing', async (_name, list) => {
    const world: World = { first: list.page([list.records.listed], null), more: null }
    const { fake } = await open(list, world)

    push('ReportExportReady', 'ReportExport', '00000000-0000-4000-8000-000000000e91')
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)
    await flushPromises()

    expect(listReads(fake, list)).toHaveLength(1)

    push(list.assignment, list.linkEntityType, list.records.assigned.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()
    expect(listReads(fake, list)).toHaveLength(2)
  })

  it.each(cases)('IFALink_qe04_LiveList_%s_TabHidden_ReadsNothing_AndCatchesUpOnceWhenVisibleAgain', async (_name, list) => {
    const { listed, assigned, later } = list.records
    const world: World = { first: list.page([listed], null), more: null }
    const { wrapper, fake } = await open(list, world)
    world.first = list.page([later, assigned, listed], null)

    setTabVisibility('hidden')
    push(list.assignment, list.linkEntityType, assigned.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 10)
    push(list.assignment, list.linkEntityType, later.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 60)
    await flushPromises()
    expect(listReads(fake, list)).toHaveLength(1)

    setTabVisibility('visible')
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()

    expect(firstPageReads(fake, list)).toHaveLength(2)
    expect(wrapper.text()).toContain(assigned.number)
    expect(wrapper.text()).toContain(later.number)

    setTabVisibility('hidden')
    setTabVisibility('visible')
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)
    await flushPromises()
    expect(firstPageReads(fake, list)).toHaveLength(2)
  })

  it.each(cases)('IFALink_qe04_LiveList_%s_MorePagesLoaded_KeepsThemAndOffersNewItemsRefresh', async (_name, list) => {
    const { listed, assigned, later } = list.records
    const world: World = { first: list.page([listed], 'cursor-2'), more: list.page([later], null) }
    const { wrapper, fake } = await open(list, world)
    await button(wrapper, 'Load more')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(later.number)
    expect(listReads(fake, list)).toHaveLength(2)
    world.first = list.page([assigned, listed], null)

    push(list.assignment, list.linkEntityType, assigned.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)
    await flushPromises()

    // The pages the user loaded stay as they were; the list offers the new items instead of discarding them.
    expect(listReads(fake, list)).toHaveLength(2)
    expect(wrapper.text()).toContain(listed.number)
    expect(wrapper.text()).toContain(later.number)
    expect(wrapper.text()).not.toContain(assigned.number)
    expect(wrapper.text()).toContain('New items.')
    const refresh = button(wrapper, 'Refresh')
    expect(refresh).toBeDefined()

    await refresh?.trigger('click')
    await flushPromises()

    expect(firstPageReads(fake, list)).toHaveLength(2)
    expect(wrapper.text()).toContain(assigned.number)
    expect(wrapper.text()).not.toContain(later.number)
    expect(wrapper.text()).not.toContain('New items.')
  })

  it.each(cases)('IFALink_qe04_LiveList_%s_Highlight_IsGoneWithinAboutTwoSeconds', async (_name, list) => {
    const { listed, assigned } = list.records
    const world: World = { first: list.page([listed], null), more: null }
    const { wrapper } = await open(list, world)
    world.first = list.page([assigned, listed], null)

    push(list.assignment, list.linkEntityType, assigned.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()
    expect(highlighted(wrapper)).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()

    expect(highlighted(wrapper)).toHaveLength(0)
    expect(wrapper.text()).toContain(assigned.number)
  })

  it('IFALink_qe04_LiveList_Cases_ReducedMotion_HighlightsWithASteadyTint_ThenNone', async () => {
    stubMatchMedia(true)
    const list = LISTS[0] as LiveList
    const { listed, assigned } = list.records
    const world: World = { first: list.page([listed], null), more: null }
    const { wrapper } = await open(list, world)
    world.first = list.page([assigned, listed], null)

    push(list.assignment, list.linkEntityType, assigned.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()
    expect(highlighted(wrapper)).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(3000)
    await flushPromises()
    expect(highlighted(wrapper)).toHaveLength(0)
  })

  it.each(cases)('IFALink_qe04_LiveList_%s_Change_IsAnnouncedPolitely', async (_name, list) => {
    const { listed, assigned } = list.records
    const world: World = { first: list.page([listed], null), more: null }
    const { wrapper } = await open(list, world)
    // The live region is on the page before the change, so that assistive technology hears what is put in it.
    const region = wrapper.get('[data-testid="live-announcement"]')
    expect(region.attributes('aria-live')).toBe('polite')
    expect(region.text()).toBe('')
    world.first = list.page([assigned, listed], null)

    push(list.assignment, list.linkEntityType, assigned.id, { title: 'Pushed title', body: 'Pushed body' })
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()

    const announced = wrapper.get('[data-testid="live-announcement"]').text()
    expect(announced).not.toBe('')
    expect(announced).not.toContain('Pushed')
  })

  it.each(cases)('IFALink_qe04_LiveList_%s_Closed_ReadsNothing', async (_name, list) => {
    const world: World = { first: list.page([list.records.listed], null), more: null }
    const { wrapper, fake } = await open(list, world)
    push(list.assignment, list.linkEntityType, list.records.assigned.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()
    expect(listReads(fake, list)).toHaveLength(2)

    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    push(list.assignment, list.linkEntityType, list.records.later.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)
    await flushPromises()

    expect(listReads(fake, list)).toHaveLength(2)
  })

  it('IFALink_qe04_LiveList_Tasks_Counts_ShowTheFiguresOfTheNewRead', async () => {
    const list = LISTS[1] as LiveList
    const { listed, assigned } = list.records
    const world: World = { first: list.page([listed], null, 4), more: null }
    const { wrapper } = await open(list, world)
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('My tasks (4)')
    world.first = list.page([assigned, listed], null, 5)

    push('TaskAssigned', 'Task', assigned.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()

    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('My tasks (5)')
  })

  it.each([
    ['TaskAssigned', 'Task'],
    ['SlaBreached', 'Task'],
    ['CaseAssigned', 'Case'],
  ])('IFALink_qe04_CaseTaskDashboard_%s_ReadsTheTilesAgain', async (type, linkEntityType) => {
    const fake = installFakeApi((path) => (path.startsWith('/api/lookups/') ? { items: [], nextCursor: null } : managerDashboard()))
    seedSession(sampleMe({ permissions: ['system.access', 'dashboard.progress.view', 'task.manage'], roles: ['OperationalManager'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/dashboards/case-task')
    mounted.push(mount(CaseTaskDashboardView, { global: { plugins: [router] }, attachTo: document.body }))
    await flushPromises()
    const reads = (): string[] => fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/dashboards'))
    expect(reads()).toHaveLength(1)

    push(type, linkEntityType, '00000000-0000-4000-8000-000000000d12')
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()

    expect(reads()).toHaveLength(2)
    expect(reads()[1]).toBe(reads()[0])
  })
})

describe('main lists update without counting as activity (IFALink-qe04)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['content.view'] }))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('IFALink_qe04_LiveList_Cases_ReadAfterANotification_IsNotUserActivity_AndDoesNotPostponeTheIdleWarning', async () => {
    const list = LISTS[0] as LiveList
    const { listed, assigned } = list.records
    const world: World = { first: list.page([listed], null), more: null }
    const { fake } = await open(list, world)
    world.first = list.page([assigned, listed], null)
    const post = vi.fn<(message: SessionMessage) => void>()
    const channel: SessionChannel = { post, subscribe: () => () => undefined, close: () => undefined }
    const onWarning = vi.fn<(endsAt: number) => void>()
    const startedAt = Date.now()
    const monitor = createIdleMonitor({ timeoutMs: 150_000, warningMs: 30_000, channel, onWarning, onActive: vi.fn(), onTimeout: vi.fn(), onRemoteSignOut: vi.fn() })
    monitor.start(window)
    post.mockClear()

    await vi.advanceTimersByTimeAsync(60_000)
    push(list.assignment, list.linkEntityType, assigned.id)
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    await flushPromises()
    expect(firstPageReads(fake, list)).toHaveLength(2)

    await vi.advanceTimersByTimeAsync(120_000 - 60_000 - LIVE_UPDATE_SETTLE_MS)

    // The warning comes 120 seconds after the user's last activity, which was when the monitor started.
    expect(onWarning).toHaveBeenCalledTimes(1)
    expect(onWarning).toHaveBeenCalledWith(startedAt + 150_000)
    expect(post.mock.calls.filter(([message]) => message.type === 'activity')).toEqual([])
    monitor.stop()
  })
})

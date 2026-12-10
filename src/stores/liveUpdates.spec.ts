import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pushedNotification } from '../modules/notifications/fixtures'
import { sampleMe, seedSession } from '../test/session'
import { setTabVisibility } from '../test/visibility'
import { useListCacheStore } from './listCache'
import { LIVE_UPDATE_SETTLE_MS, useLiveUpdatesStore, type LiveUpdate } from './liveUpdates'

const CASE_A_ID = '00000000-0000-4000-8000-000000000c11'
const CASE_B_ID = '00000000-0000-4000-8000-000000000c12'
const TASK_A_ID = '00000000-0000-4000-8000-000000000d11'

const PAGE = { items: [{ id: CASE_A_ID }], nextCursor: null }

function listen() {
  const updates: LiveUpdate[] = []
  const stop = useLiveUpdatesStore().subscribe((update) => {
    updates.push(update)
  })
  return { updates, stop }
}

describe('live updates from pushed notifications (IFALink-qe04)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe())
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  })

  afterEach(() => {
    vi.useRealTimers()
    setTabVisibility('visible')
  })

  it('IFALink_qe04_SettleWindow_IsOneSecond', () => {
    expect(LIVE_UPDATE_SETTLE_MS).toBe(1000)
  })

  it.each([
    ['CaseAssigned', 'Case'],
    ['CaseReassigned', 'Case'],
    ['MembershipAssigned', 'Case'],
    ['SlaBreached', 'Case'],
    ['TaskAssigned', 'Task'],
    ['TaskReassigned', 'Task'],
    ['SlaBreached', 'Task'],
  ])('IFALink_qe04_Received_%s_LinkingA%s_ForgetsEveryKeptListAtOnce', (type, linkEntityType) => {
    const cache = useListCacheStore()
    cache.write(cache.ticket('cases', { view: 'mine' }), PAGE)
    cache.write(cache.ticket('tasks', { view: 'mine' }), PAGE)
    const before = cache.ticket('cases', { view: 'mine' })

    useLiveUpdatesStore().received(pushedNotification(type, linkEntityType, CASE_A_ID))

    expect(cache.read(cache.ticket('cases', { view: 'mine' }))).toBeNull()
    expect(cache.read(cache.ticket('tasks', { view: 'mine' }))).toBeNull()
    // An answer requested before the notification is not kept either: it may not hold the new row.
    cache.write(before, PAGE)
    expect(cache.read(cache.ticket('cases', { view: 'mine' }))).toBeNull()
  })

  it.each([
    ['ReportExportReady', 'ReportExport'],
    ['SomethingNew', 'RateSetVersion'],
  ])('IFALink_qe04_Received_%s_LinkingNoCaseOrTask_KeepsTheListsAndDeliversNothing', async (type, linkEntityType) => {
    const cache = useListCacheStore()
    cache.write(cache.ticket('cases', { view: 'mine' }), PAGE)
    const { updates } = listen()

    useLiveUpdatesStore().received(pushedNotification(type, linkEntityType, CASE_A_ID))
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)

    expect(updates).toEqual([])
    expect(cache.read(cache.ticket('cases', { view: 'mine' }))).not.toBeNull()
  })

  it('IFALink_qe04_Received_SeveralWithinASecond_DeliversOneUpdateWithinASecondOfTheFirst_NamingEveryLinkedRecord', async () => {
    const { updates } = listen()
    const store = useLiveUpdatesStore()

    store.received(pushedNotification('CaseAssigned', 'Case', CASE_A_ID))
    await vi.advanceTimersByTimeAsync(300)
    store.received(pushedNotification('TaskAssigned', 'Task', TASK_A_ID))
    await vi.advanceTimersByTimeAsync(300)
    store.received(pushedNotification('CaseReassigned', 'Case', CASE_B_ID))
    expect(updates).toEqual([])

    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS - 600)

    expect(updates).toHaveLength(1)
    expect([...(updates[0]?.types ?? [])].sort()).toEqual(['Case', 'Task'])
    expect([...(updates[0]?.ids ?? [])].sort()).toEqual([CASE_A_ID, CASE_B_ID, TASK_A_ID].sort())

    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)
    expect(updates).toHaveLength(1)
  })

  it('IFALink_qe04_Received_AfterTheWindowClosed_DeliversASecondUpdate', async () => {
    const { updates } = listen()
    const store = useLiveUpdatesStore()

    store.received(pushedNotification('CaseAssigned', 'Case', CASE_A_ID))
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)
    store.received(pushedNotification('TaskAssigned', 'Task', TASK_A_ID))
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)

    expect(updates).toHaveLength(2)
    expect([...(updates[1]?.types ?? [])]).toEqual(['Task'])
    expect([...(updates[1]?.ids ?? [])]).toEqual([TASK_A_ID])
  })

  it('IFALink_qe04_Update_CarriesOnlyTheRecordTypesAndIdentifiers_NeverTheNotificationsContent', async () => {
    const { updates } = listen()

    useLiveUpdatesStore().received(pushedNotification('CaseAssigned', 'Case', CASE_A_ID, { title: 'Case NB-26-00099 assigned to you', body: 'Client Example, policy P-0099' }))
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)

    expect(updates).toHaveLength(1)
    const update = updates[0]
    expect(Object.keys(update ?? {}).sort()).toEqual(['ids', 'types'])
    expect([...(update?.types ?? [])]).toEqual(['Case'])
    expect([...(update?.ids ?? [])]).toEqual([CASE_A_ID])
  })

  it('IFALink_qe04_Received_WhileTheTabIsHidden_DeliversNothingUntilItIsVisible_ThenOnce', async () => {
    const { updates } = listen()
    const store = useLiveUpdatesStore()
    setTabVisibility('hidden')

    store.received(pushedNotification('CaseAssigned', 'Case', CASE_A_ID))
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 3)
    store.received(pushedNotification('TaskAssigned', 'Task', TASK_A_ID))
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 30)
    expect(updates).toEqual([])

    setTabVisibility('visible')
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)

    expect(updates).toHaveLength(1)
    expect([...(updates[0]?.ids ?? [])].sort()).toEqual([CASE_A_ID, TASK_A_ID].sort())

    setTabVisibility('hidden')
    setTabVisibility('visible')
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)
    expect(updates).toHaveLength(1)
  })

  it('IFALink_qe04_TabHiddenBeforeTheWindowCloses_HoldsTheUpdateUntilVisible', async () => {
    const { updates } = listen()

    useLiveUpdatesStore().received(pushedNotification('CaseAssigned', 'Case', CASE_A_ID))
    await vi.advanceTimersByTimeAsync(200)
    setTabVisibility('hidden')
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 10)
    expect(updates).toEqual([])

    setTabVisibility('visible')
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS)

    expect(updates).toHaveLength(1)
  })

  it('IFALink_qe04_TabVisibleAgain_WithNothingReceived_DeliversNothing', async () => {
    const { updates } = listen()

    setTabVisibility('hidden')
    setTabVisibility('visible')
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)

    expect(updates).toEqual([])
  })

  it('IFALink_qe04_Unsubscribed_ReceivesNoFurtherUpdates', async () => {
    const { updates, stop } = listen()

    stop()
    useLiveUpdatesStore().received(pushedNotification('CaseAssigned', 'Case', CASE_A_ID))
    await vi.advanceTimersByTimeAsync(LIVE_UPDATE_SETTLE_MS * 5)

    expect(updates).toEqual([])
  })
})

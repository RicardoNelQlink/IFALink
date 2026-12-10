import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../test/api'
import { notificationListPath, notificationTarget } from './notificationsApi'
import { useNotificationsStore } from './notificationsStore'

const ID = '00000000-0000-4000-8000-000000000c01'

function item(id: string) {
  return { id, type: 'CaseAssigned', title: 'Case assigned', body: 'Case C-1', linkEntityType: 'Case', linkEntityId: ID, createdAt: '2026-10-28T08:00:00Z', readAt: null }
}

describe('notifications store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('Refresh_UnreadPage_SetsCountAndBumpsRevision', async () => {
    const api = installFakeApi(() => ({ items: [item('a'), item('b')], nextCursor: null }))
    const store = useNotificationsStore()

    await store.refresh()

    expect(api.get).toHaveBeenCalledWith('/api/notifications?unread=true&limit=200', undefined)
    expect(store.unreadCount).toBe(2)
    expect(store.unreadMore).toBe(false)
    expect(store.revision).toBe(1)
  })

  it('Refresh_MorePages_MarksCountAsMinimum', async () => {
    installFakeApi(() => ({ items: [item('a')], nextCursor: 'next' }))
    const store = useNotificationsStore()

    await store.refresh()

    expect(store.unreadMore).toBe(true)
  })

  it('Refresh_Fails_KeepsTheLastCountWithoutThrowing', async () => {
    let fail = false
    installFakeApi(() => {
      if (fail) {
        throw problem(500, 'server.error', 'Unavailable.')
      }
      return { items: [item('a')], nextCursor: null }
    })
    const store = useNotificationsStore()
    await store.refresh()
    fail = true

    await store.refresh()

    expect(store.unreadCount).toBe(1)
  })

  it('Reset_AfterSignOut_DropsAReadStillInFlight', async () => {
    installFakeApi(() => ({ items: [item('a')], nextCursor: null }))
    const store = useNotificationsStore()

    const pending = store.refresh()
    store.reset()
    await pending

    expect(store.unreadCount).toBe(0)
    expect(store.revision).toBe(0)
  })
})

describe('notification links', () => {
  it('NotificationTarget_KnownTypes_OpenTheirScreens', () => {
    expect(notificationTarget({ linkEntityType: 'Case', linkEntityId: ID })).toBe(`/cases/${ID}`)
    expect(notificationTarget({ linkEntityType: 'Task', linkEntityId: ID })).toBe(`/tasks/${ID}`)
    expect(notificationTarget({ linkEntityType: 'ReportExport', linkEntityId: ID })).toBe('/reports')
    // Rate set approval is withdrawn (28 October 2026): the API no longer links a notification to a rate set.
    expect(notificationTarget({ linkEntityType: 'RateSetVersion', linkEntityId: ID })).toBeNull()
    expect(notificationTarget({ linkEntityType: 'Other', linkEntityId: ID })).toBeNull()
  })

  it('NotificationListPath_Options_BuildsTheQuery', () => {
    expect(notificationListPath(false, null, null)).toBe('/api/notifications')
    expect(notificationListPath(false, null, 'a b')).toBe('/api/notifications?cursor=a%20b')
  })
})

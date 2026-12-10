import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { seedSession } from '../../test/session'
import NotificationCentreView from './NotificationCentreView.vue'
import type { NotificationView } from './notificationsApi'
import { nextNavigation, preloadRoutes } from '../../test/router'

const CASE_ID = '00000000-0000-4000-8000-000000000c01'

function notification(id: string, overrides: Partial<NotificationView> = {}): NotificationView {
  return {
    id,
    type: 'CaseAssigned',
    title: `Case assigned ${id}`,
    body: 'You have a new case.',
    linkEntityType: 'Case',
    linkEntityId: CASE_ID,
    createdAt: '2026-10-28T08:00:00Z',
    readAt: null,
    ...overrides,
  }
}

async function open(handler: (path: string) => unknown) {
  const pinia = createPinia()
  setActivePinia(pinia)
  seedSession()
  const api = installFakeApi(handler)
  const router = createAppRouter(createMemoryHistory())
  await router.push('/notifications')
  await router.isReady()
  const wrapper = mount(NotificationCentreView, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, api, router }
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/cases/${CASE_ID}`))

describe('NotificationCentreView', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('Notifications_Loaded_ListsUnreadAndReadWithDates', async () => {
    const { wrapper } = await open(() => ({ items: [notification('a'), notification('b', { readAt: '2026-10-28T09:00:00Z' })], nextCursor: null }))

    expect(wrapper.text()).toContain('Case assigned a')
    expect(wrapper.text()).toContain('Case assigned b')
    expect(wrapper.findAll('.notification--unread')).toHaveLength(1)
    expect(wrapper.findAll('button').filter((button) => button.text() === 'Mark as read')).toHaveLength(1)
  })

  it('Notifications_None_ShowsEmptyState', async () => {
    const { wrapper } = await open(() => ({ items: [], nextCursor: null }))

    expect(wrapper.text()).toContain('You have no notifications.')
  })

  it('Notifications_Fails_ShowsRetryableError', async () => {
    let fail = true
    const { wrapper } = await open(() => {
      if (fail) {
        throw problem(500, 'server.error', 'Notifications are unavailable.')
      }
      return { items: [notification('a')], nextCursor: null }
    })

    expect(wrapper.get('[role="alert"]').text()).toContain('Notifications are unavailable.')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Case assigned a')
  })

  it('Notifications_MarkAsRead_PostsAndShowsItRead', async () => {
    let read = false
    const { wrapper, api } = await open((path) =>
      path.startsWith('/api/notifications?unread')
        ? { items: [], nextCursor: null }
        : { items: [notification('a', { readAt: read ? '2026-10-28T09:00:00Z' : null })], nextCursor: null },
    )
    api.post.mockImplementationOnce(() => {
      read = true
      return Promise.resolve(notification('a', { readAt: '2026-10-28T09:00:00Z' }))
    })

    await wrapper.findAll('button').filter((button) => button.text() === 'Mark as read')[0]?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/notifications/a/read')
    expect(wrapper.findAll('.notification--unread')).toHaveLength(0)
  })

  it('Notifications_Opened_MarksReadAndGoesToTheCase', async () => {
    const { wrapper, api, router } = await open(() => ({ items: [notification('a')], nextCursor: null }))
    api.post.mockResolvedValueOnce(notification('a', { readAt: '2026-10-28T09:00:00Z' }))

    const navigated = nextNavigation(router)
    await wrapper.get('.notification__open').trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/notifications/a/read')
    await navigated
    expect(router.currentRoute.value.fullPath).toBe(`/cases/${CASE_ID}`)
  })

  it('Notifications_MarkAllAsRead_PostsOnceAndShowsHowManyWereMarked', async () => {
    let unread = 2
    const { wrapper, api } = await open((path) => {
      if (path === '/api/notifications/read-all') {
        const marked = unread
        unread = 0
        return { marked }
      }
      const readAt = unread === 0 ? '2026-10-28T09:00:00Z' : null
      return path.includes('unread=true') ? { items: unread === 0 ? [] : [notification('a'), notification('b')], nextCursor: null } : { items: [notification('a', { readAt }), notification('b', { readAt })], nextCursor: null }
    })

    await wrapper.findAll('button').find((button) => button.text() === 'Mark all as read')?.trigger('click')
    await flushPromises()

    expect(api.post.mock.calls.map(([path]) => path)).toEqual(['/api/notifications/read-all'])
    expect(wrapper.text()).toContain('2 notifications marked as read.')
    expect(wrapper.findAll('.notification--unread')).toHaveLength(0)
    expect(wrapper.findAll('button').find((button) => button.text() === 'Mark all as read')?.attributes('disabled')).toBeDefined()
  })

  it('Notifications_MarkAllAsRead_Refused_ShowsTheMessageAndKeepsTheUnreadOnes', async () => {
    const { wrapper } = await open((path) => {
      if (path === '/api/notifications/read-all') {
        throw problem(500, 'server.error', 'The notifications could not be marked read.')
      }
      return { items: [notification('a')], nextCursor: null }
    })

    await wrapper.findAll('button').find((button) => button.text() === 'Mark all as read')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('The notifications could not be marked read.')
    expect(wrapper.text()).not.toContain('marked as read.')
    expect(wrapper.findAll('.notification--unread')).toHaveLength(1)
  })

  it('Notifications_AllRead_KeepsMarkAllAsReadDisabled', async () => {
    const { wrapper } = await open(() => ({ items: [notification('a', { readAt: '2026-10-28T09:00:00Z' })], nextCursor: null }))

    expect(wrapper.findAll('button').find((button) => button.text() === 'Mark all as read')?.attributes('disabled')).toBeDefined()
  })

  it('Notifications_Empty_KeepsMarkAllAsReadDisabledBesideTheEmptyState', async () => {
    const { wrapper } = await open(() => ({ items: [], nextCursor: null }))

    expect(wrapper.text()).toContain('You have no notifications')
    expect(wrapper.findAll('button').find((button) => button.text() === 'Mark all as read')?.attributes('disabled')).toBeDefined()
  })

  it('Notifications_MarkReadRefused_ShowsMessage', async () => {
    const { wrapper, api } = await open(() => ({ items: [notification('a')], nextCursor: null }))
    api.post.mockRejectedValueOnce(problem(404, 'notification.not-found', 'The notification was not found.'))

    await wrapper.findAll('button').filter((button) => button.text() === 'Mark as read')[0]?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('The notification was not found.')
  })

  it('Notifications_MorePages_LoadsNextWithCursor', async () => {
    const { wrapper, api } = await open((path) =>
      path.includes('cursor=c1')
        ? { items: [notification('b')], nextCursor: null }
        : { items: [notification('a')], nextCursor: 'c1' },
    )

    await wrapper.findAll('button').filter((button) => button.text() === 'Load more')[0]?.trigger('click')
    await flushPromises()

    expect(api.get).toHaveBeenCalledWith('/api/notifications?cursor=c1', { signal: expect.any(AbortSignal) })
    expect(wrapper.text()).toContain('Case assigned b')
  })
})

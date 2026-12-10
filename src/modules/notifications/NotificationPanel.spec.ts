import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { seedSession } from '../../test/session'
import NotificationPanel from './NotificationPanel.vue'
import type { NotificationView } from './notificationsApi'
import { useNotificationsStore } from './notificationsStore'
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

const UNREAD = notification('n1')
const READ = notification('n2', { title: 'Case reassigned to you', readAt: '2026-10-28T09:00:00Z' })

async function open(handler: (path: string) => unknown) {
  const pinia = createPinia()
  setActivePinia(pinia)
  seedSession()
  const api = installFakeApi(handler)
  const router = createAppRouter(createMemoryHistory())
  await router.push('/')
  await router.isReady()
  const wrapper = mount(NotificationPanel, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, api, router }
}

function bell(wrapper: Awaited<ReturnType<typeof open>>['wrapper']) {
  return wrapper.get('button[aria-controls="notifications-panel"]')
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/cases/${CASE_ID}`))

describe('NotificationPanel', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('E01_R26_Bell_OpensThePanelWithUnreadMarkersAndTheInSystemNote', async () => {
    const { wrapper, api } = await open((path) => (path.startsWith('/api/notifications') ? { items: [UNREAD, READ], nextCursor: null } : undefined))
    useNotificationsStore().unreadCount = 1
    await flushPromises()

    expect(bell(wrapper).attributes('aria-label')).toBe('Notifications, 1 unread')
    expect(bell(wrapper).attributes('aria-expanded')).toBe('false')
    await bell(wrapper).trigger('click')
    await flushPromises()

    expect(bell(wrapper).attributes('aria-expanded')).toBe('true')
    expect(api.get).toHaveBeenCalledWith('/api/notifications?limit=8', expect.anything())
    const items = wrapper.findAll('.notifications__item')
    expect(items).toHaveLength(2)
    expect(items[0]?.classes()).toContain('notifications__item--unread')
    expect(items[0]?.text()).toContain('(unread)')
    expect(items[1]?.classes()).not.toContain('notifications__item--unread')
    expect(wrapper.text()).toContain('1 unread')
    expect(wrapper.text()).toContain('Notifications are sent in the system only: never by email or SMS.')
    expect(wrapper.get('a[href="/notifications"]').text()).toBe('All notifications')
  })

  it('E01_R27_ANotificationChosen_OpensItsCaseAndMarksItRead', async () => {
    const { wrapper, api, router } = await open((path) => (path.startsWith('/api/notifications') && !path.endsWith('/read') ? { items: [UNREAD], nextCursor: null } : { ...UNREAD, readAt: '2026-10-28T10:00:00Z' }))
    await bell(wrapper).trigger('click')
    await flushPromises()

    const navigated = nextNavigation(router)
    await wrapper.get('.notifications__item').trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/notifications/n1/read')
    expect(bell(wrapper).attributes('aria-expanded')).toBe('false')
    await navigated
    expect(router.currentRoute.value.fullPath).toBe(`/cases/${CASE_ID}`)
  })

  it('MarkAllRead_PostsOnceToTheReadAllEndpointAndReadsTheBellAgain', async () => {
    let unread = 2
    const { wrapper, api } = await open((path) => {
      if (path === '/api/notifications/read-all') {
        const marked = unread
        unread = 0
        return { marked }
      }
      return path.includes('unread=true')
        ? { items: unread === 0 ? [] : [UNREAD, notification('n3')], nextCursor: null }
        : { items: [UNREAD, READ], nextCursor: null }
    })
    await useNotificationsStore().refresh()
    await bell(wrapper).trigger('click')
    await flushPromises()
    expect(bell(wrapper).attributes('aria-label')).toBe('Notifications, 2 unread')

    await wrapper.findAll('button').find((item) => item.text() === 'Mark all as read')?.trigger('click')
    await flushPromises()

    expect(api.post.mock.calls.map(([path]) => path)).toEqual(['/api/notifications/read-all'])
    expect(bell(wrapper).attributes('aria-label')).toBe('Notifications')
    expect(wrapper.findAll('button').find((item) => item.text() === 'Mark all as read')).toBeUndefined()
  })

  it('MarkAllRead_Refused_ShowsTheMessageAndKeepsTheUnreadCount', async () => {
    const { wrapper } = await open((path) => {
      if (path === '/api/notifications/read-all') {
        throw problem(500, 'internal', 'The notifications could not be marked read.')
      }
      return path.includes('unread=true') ? { items: [UNREAD], nextCursor: null } : { items: [UNREAD, READ], nextCursor: null }
    })
    await useNotificationsStore().refresh()
    await bell(wrapper).trigger('click')
    await flushPromises()

    await wrapper.findAll('button').find((item) => item.text() === 'Mark all as read')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('The notifications could not be marked read.')
    expect(bell(wrapper).attributes('aria-label')).toBe('Notifications, 1 unread')
  })

  it('Panel_EscapeClosesAndReturnsFocusToTheBell', async () => {
    const { wrapper } = await open(() => ({ items: [], nextCursor: null }))
    await bell(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('You have no notifications.')

    await wrapper.get('.notifications').trigger('keydown', { key: 'Escape' })
    await flushPromises()

    expect(bell(wrapper).attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(bell(wrapper).element)
  })

  it('Panel_ReadFails_ShowsRetryableError', async () => {
    let fail = true
    const { wrapper } = await open(() => {
      if (fail) {
        throw problem(500, 'internal', 'The notifications could not be read.')
      }
      return { items: [READ], nextCursor: null }
    })
    await bell(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('The notifications could not be read.')

    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.notifications__item')).toHaveLength(1)
  })
})

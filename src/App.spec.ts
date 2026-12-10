import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import App from './App.vue'
import type { NotificationLive } from './modules/notifications/notificationLive'
import { NOTIFICATION_LIVE } from './modules/notifications/notificationLive'
import { createAppRouter } from './router'
import { installPageTitle } from './router/pageTitle'
import { SESSION_RUNTIME } from './session/runtime'
import { useSessionStore } from './stores/session'
import { installFakeApi, problem } from './test/api'
import { fakeRuntime, sampleMe, seedSession, type FakeRuntime } from './test/session'
import { nextNavigation, preloadRoutes } from './test/router'

async function mountAt(path: string, options: { signedIn?: boolean; runtime?: FakeRuntime } = {}) {
  const pinia = createPinia()
  setActivePinia(pinia)
  if (options.signedIn !== false) {
    seedSession()
  }
  const runtime = options.runtime ?? fakeRuntime()
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router], provide: { [SESSION_RUNTIME]: runtime } } })
  await flushPromises()
  return { wrapper, runtime }
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes('/platform'))

describe('App', () => {
  it('App_CrossTenantView_ShowsTheViewBanner_AndEndViewEndsTheSelectionAndReturnsToTheAdminPortal', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const session = seedSession(
      sampleMe({
        permissions: ['content.view', 'tenant.manage'],
        isCrossTenant: true,
        crossTenant: { selectionId: 's1', tenantId: 't1', tenantCode: 'ALPHA', tenantName: 'Alpha Brokers', expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() },
      }),
    )
    session.isPlatform = true
    const api = installFakeApi((path) => {
      if (path === '/api/me') {
        throw problem(403, 'permission.not-granted', 'Not permitted.')
      }
      if (path === '/api/platform/me') {
        return { userId: 'p1', permissions: ['tenant.manage'], isPlatformUser: true, landingScreen: 'platform' }
      }
      return path === '/api/platform/tenants' ? { items: [] } : undefined
    })
    const router = createAppRouter(createMemoryHistory())
    await router.push('/not-permitted')
    await router.isReady()
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router], provide: { [SESSION_RUNTIME]: fakeRuntime() } } })
    await flushPromises()

    const banner = wrapper.get('section[aria-label="Tenant view"]')
    expect(banner.text()).toContain('Alpha Brokers')
    const navigated = nextNavigation(router)
    await banner.get('button').trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/platform/tenant-selection/end', { reason: 'Ended' })
    expect(useSessionStore().crossTenant).toBeNull()
    await navigated
    expect(router.currentRoute.value.path).toBe('/platform')
    expect(wrapper.find('section[aria-label="Tenant view"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('App_SkipLink_IsBeforeTheBanner_AndMovesFocusToTheMainRegion', async () => {
    const { wrapper } = await mountAt('/')

    const skip = wrapper.get('a.skip-link')
    expect(skip.text()).toBe('Skip to main content')
    expect(skip.attributes('href')).toBe('#main-content')
    expect(skip.element.compareDocumentPosition(wrapper.get('header').element) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await skip.trigger('click')

    expect(document.activeElement).toBe(wrapper.get('main').element)
    wrapper.unmount()
  })

  it('App_Dashboard_RendersBannerAndEmptyStateWhenNoDashboardIsPermitted', async () => {
    const { wrapper } = await mountAt('/')

    expect(wrapper.get('header').text()).toContain('IFALink')
    expect(wrapper.get('main h1').text()).toBe('Dashboard')
    expect(wrapper.get('main').text()).toContain('No dashboards are available to you yet')
  })

  it('App_ChangeOfPage_AnnouncesTheTitleInTheLiveRegion_AndMovesFocusToMain', async () => {
    // Earlier tests leave their shells attached; the hook looks for the page's one `main`.
    document.body.innerHTML = ''
    const pinia = createPinia()
    setActivePinia(pinia)
    seedSession()
    const router = createAppRouter(createMemoryHistory())
    installPageTitle(router)
    await router.push('/')
    await router.isReady()
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [pinia, router], provide: { [SESSION_RUNTIME]: fakeRuntime() } } })
    await flushPromises()
    const region = wrapper.get('[aria-live="polite"].route-announcer')
    expect(region.text()).toBe('')

    await router.push('/cases')
    await flushPromises()

    expect(document.title).toBe('Cases - IFALink')
    expect(region.text()).toBe('Cases - IFALink')
    expect(document.activeElement).toBe(wrapper.get('main').element)
    wrapper.unmount()
  })

  it('App_UnknownPath_RendersNotFoundView', async () => {
    const { wrapper } = await mountAt('/nowhere')

    expect(wrapper.get('main h1').text()).toBe('Page not found')
  })

  it('App_NotPermittedPath_RendersBackButton', async () => {
    const { wrapper } = await mountAt('/not-permitted')

    expect(wrapper.get('main h1').text()).toBe('Not permitted')
    expect(wrapper.get('main button').text()).toBe('Back')
  })

  it('App_ThemeToggleClicked_SetsThemeAttribute', async () => {
    const { wrapper } = await mountAt('/')

    await wrapper.get('button[aria-label="Switch to dark mode"]').trigger('click')

    expect(document.documentElement.dataset['theme']).toBe('dark')
    expect(wrapper.get('button[aria-label="Switch to light mode"]').text()).toBe('Light mode')
  })

  it('App_SignedIn_StartsIdleMonitor', async () => {
    const { runtime } = await mountAt('/')

    expect(runtime.monitor.start).toHaveBeenCalledWith(window)
  })

  it('App_SessionCleared_StopsIdleMonitorAndHidesBanner', async () => {
    const { wrapper, runtime } = await mountAt('/')

    useSessionStore().clear()
    await flushPromises()

    expect(runtime.monitor.stop).toHaveBeenCalled()
    expect(wrapper.find('header.banner').exists()).toBe(false)
  })

  it('App_ProfileFailedToLoad_ShowsRetryableError', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const session = useSessionStore()
    session.status = 'error'
    const router = createAppRouter(createMemoryHistory())
    await router.push('/cases')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [pinia, router], provide: { [SESSION_RUNTIME]: fakeRuntime() } } })
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('Your profile could not be loaded.')
    expect(wrapper.get('[role="alert"] button').text()).toBe('Try again')
  })

  it('App_SignInRoute_RendersWithoutBannerAndWithOneMainLandmark', async () => {
    const { wrapper } = await mountAt('/activate', { signedIn: false })

    expect(wrapper.find('header.banner').exists()).toBe(false)
    expect(wrapper.findAll('main')).toHaveLength(1)
    expect(wrapper.get('h1').text()).toBe('Activate your account')
  })

  it('App_IdleWarning_ShowsDialogAndMakesShellInert', async () => {
    const runtime = fakeRuntime()
    const { wrapper } = await mountAt('/', { runtime })

    runtime.warningEndsAt.value = Date.now() + 120_000
    await flushPromises()

    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true)
    expect(wrapper.get('.shell').attributes('inert')).toBeDefined()
    await wrapper.get('[role="alertdialog"] button').trigger('click')
    expect(runtime.monitor.stayActive).toHaveBeenCalled()
  })

  it('App_BannerSignOut_SignsOutEverywhere', async () => {
    const { wrapper, runtime } = await mountAt('/')

    await wrapper.get('button.account__button').trigger('click')
    await wrapper.findAll('#account-panel button').find((button) => button.text() === 'Sign out')?.trigger('click')

    expect(runtime.actions.signOut).toHaveBeenCalledWith('signed-out')
  })

  it('App_ProfileLoadedThenCleared_StartsAndStopsLiveNotifications', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    seedSession()
    const start = vi.fn()
    const stop = vi.fn()
    const live: NotificationLive = { start, stop }
    const router = createAppRouter(createMemoryHistory())
    await router.push('/')
    await router.isReady()
    mount(App, {
      attachTo: document.body,
      global: { plugins: [pinia, router], provide: { [SESSION_RUNTIME]: fakeRuntime(), [NOTIFICATION_LIVE]: live } },
    })
    await flushPromises()

    expect(start).toHaveBeenCalledTimes(1)
    expect(stop).not.toHaveBeenCalled()

    useSessionStore().clear()
    await flushPromises()

    expect(stop).toHaveBeenCalledTimes(1)
  })
})

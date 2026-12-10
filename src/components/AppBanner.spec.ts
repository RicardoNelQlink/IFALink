import { readFileSync } from 'node:fs'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { useNotificationsStore } from '../modules/notifications/notificationsStore'
import { createAppRouter } from '../router'
import { useBrandingStore } from '../stores/branding'
import { ALL_MENU_PERMISSIONS, sampleMe, seedSession } from '../test/session'
import type { MeView } from '../stores/session'
import AppBanner from './AppBanner.vue'
import { nextNavigation, preloadRoutes } from '../test/router'

async function mountBanner(path = '/', me: MeView = sampleMe()) {
  const pinia = createPinia()
  setActivePinia(pinia)
  seedSession(me)
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const wrapper = mount(AppBanner, { attachTo: document.body, global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, router, pinia }
}

describe('AppBanner', () => {
  it('AppBanner_Rendered_ShowsProductNameSubtitleAndMainMenuInOrder', async () => {
    const { wrapper } = await mountBanner('/', sampleMe({ permissions: [...ALL_MENU_PERMISSIONS, 'dashboard.progress.view'] }))

    expect(wrapper.text()).toContain('IFALink')
    expect(wrapper.text()).toContain('Unified Admin')
    const labels = wrapper.findAll('nav[aria-label="Main"] a').map((link) => link.text())
    expect(labels).toEqual([
      'Dashboard',
      'Cases',
      'Tasks',
      'Policies',
      'Brokers',
      'Commissions',
      'Reports',
      'Administration',
    ])
  })

  it('AppBanner_PlatformSuperUser_ShowsPlatformAndNotTenantAreas', async () => {
    const { wrapper } = await mountBanner('/platform', sampleMe({ permissions: ['tenant.manage'] }))

    const labels = wrapper.findAll('nav[aria-label="Main"] a').map((link) => link.text())
    expect(labels).toEqual(['Platform'])
  })

  it('AppBanner_CurrentRoute_MarksOnlyThatMenuItemActive', async () => {
    const { wrapper } = await mountBanner('/cases')

    const active = wrapper.findAll('nav a.router-link-active').map((link) => link.text())
    expect(active).toEqual(['Cases'])
    expect(wrapper.get('nav a[aria-current="page"]').text()).toBe('Cases')
  })

  it('AppBanner_Rendered_HasToggleNotificationsAndAccountButtonWithInitials', async () => {
    const { wrapper } = await mountBanner()

    expect(wrapper.find('button[aria-label="Switch to dark mode"]').exists()).toBe(true)
    expect(wrapper.find('button[aria-label="Notifications"]').exists()).toBe(true)
    expect(wrapper.get('button[aria-label="AE, account"]').text()).toBe('AE')
  })

  it('AppBanner_NoInitials_ShowsGenericAccountIcon', async () => {
    const { wrapper } = await mountBanner('/', sampleMe({ displayName: '', email: '' }))

    const account = wrapper.get('button[aria-label="Account"]')
    expect(account.text()).toBe('')
    expect(account.find('svg').exists()).toBe(true)
  })

  it('AppBanner_MenuButton_TogglesMenuAndExposesExpandedState', async () => {
    const { wrapper } = await mountBanner()
    const button = wrapper.get('button[aria-controls="main-menu"]')

    expect(button.attributes('aria-expanded')).toBe('false')
    await button.trigger('click')

    expect(button.attributes('aria-expanded')).toBe('true')
    expect(button.attributes('aria-label')).toBe('Close menu')
    expect(wrapper.get('#main-menu').classes()).toContain('banner__menu--open')
  })

  it('AppBanner_MenuOpenedByTheButton_MovesFocusToTheFirstMenuItem', async () => {
    const { wrapper } = await mountBanner()

    await wrapper.get('button[aria-controls="main-menu"]').trigger('click')
    await flushPromises()

    expect(document.activeElement).toBe(wrapper.get('nav a').element)
  })

  it('AppBanner_EscapeWhileOpen_ClosesMenuAndFocusesButton', async () => {
    const { wrapper } = await mountBanner()
    const button = wrapper.get('button[aria-controls="main-menu"]')
    await button.trigger('click')

    await wrapper.get('nav a').trigger('keydown', { key: 'Escape' })
    await flushPromises()

    expect(button.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(button.element)
  })

  it('AppBanner_MenuItemChosen_ClosesMenu', async () => {
    const { wrapper, router } = await mountBanner()
    const button = wrapper.get('button[aria-controls="main-menu"]')
    await button.trigger('click')

    const item = wrapper.findAll('nav a')[3]
    // The screen it opens, loaded first so that the navigation does not wait on a module import (IFALink-2xo).
    await preloadRoutes(item?.attributes('href') ?? '')
    const navigated = nextNavigation(router)
    await item?.trigger('click')

    await navigated
    await flushPromises()
    expect(button.attributes('aria-expanded')).toBe('false')
  })

  it('AppBanner_BrandingApplied_ShowsTenantLabelAndLogo', async () => {
    const { wrapper, pinia } = await mountBanner()
    setActivePinia(pinia)

    useBrandingStore().apply({
      name: 'Example Brokers',
      productLabel: 'Example Admin',
      logoUrl: 'https://example.org/logo.png',
    })
    await flushPromises()

    expect(wrapper.get('.banner__name').text()).toBe('Example Admin')
    expect(wrapper.get('img').attributes('src')).toBe('https://example.org/logo.png')
    expect(wrapper.get('img').attributes('alt')).toBe('Example Brokers')
  })

  it('AppBanner_NoLogo_ShowsInitialsMark', async () => {
    const { wrapper } = await mountBanner()

    expect(wrapper.get('.banner__mark').text()).toBe('IF')
  })

  it('AppBanner_BrandSlot_HasTheSameBoxWithTheMarkAndWithTheLogo', async () => {
    const { wrapper, pinia } = await mountBanner()
    setActivePinia(pinia)
    expect(wrapper.find('.banner__slot .banner__mark').exists()).toBe(true)

    useBrandingStore().apply({ productLabel: 'Example Admin', logoUrl: 'https://example.org/logo.png' })
    await flushPromises()

    expect(wrapper.find('.banner__slot img.banner__logo').exists()).toBe(true)
    expect(wrapper.find('.banner__slot .banner__mark').exists()).toBe(false)
    // jsdom has no layout: the contract is the one rule that fixes the slot's size, whatever it holds (geometry is in Playwright).
    const source = readFileSync('src/components/AppBanner.vue', 'utf8')
    expect(source).toMatch(/\.banner__slot\s*\{[^}]*flex:\s*none;[^}]*width:\s*8rem;[^}]*height:\s*2rem;/)
  })

  it('AppBanner_LimitedPermissions_ShowsOnlyPermittedMenuItems', async () => {
    const { wrapper } = await mountBanner('/', sampleMe({ permissions: ['system.access', 'content.view', 'reports.view'] }))

    const labels = wrapper.findAll('nav[aria-label="Main"] a').map((link) => link.text())
    expect(labels).toEqual(['Cases', 'Tasks', 'Policies', 'Brokers', 'Reports'])
  })

  it('FR01_3a_59l_GeneralUser_HasNoDashboardInTheMenu', async () => {
    // The General User's codes (02-roles-and-permissions section 3): no dashboard, no Commissions, no Administration.
    const { wrapper } = await mountBanner('/reports', sampleMe({ roles: ['GeneralUser'], permissions: ['system.access', 'content.view', 'reports.view'] }))

    const labels = wrapper.findAll('nav[aria-label="Main"] a').map((link) => link.text())
    expect(labels).toEqual(['Cases', 'Tasks', 'Policies', 'Brokers', 'Reports'])
  })

  it.each(['dashboard.progress.view', 'dashboard.executive.view'])('FR01_3a_EitherDashboardCode_%s_ShowsDashboard', async (code) => {
    const { wrapper } = await mountBanner('/reports', sampleMe({ permissions: ['system.access', 'reports.view', code] }))

    const labels = wrapper.findAll('nav[aria-label="Main"] a').map((link) => link.text())
    expect(labels).toEqual(['Dashboard', 'Reports'])
  })

  it('AppBanner_AdministrationGrantedByAnyConfigPermission_ShowsAdministration', async () => {
    const { wrapper } = await mountBanner('/', sampleMe({ permissions: ['system.access', 'config.branding.manage'] }))

    const labels = wrapper.findAll('nav[aria-label="Main"] a').map((link) => link.text())
    expect(labels).toEqual(['Administration'])
  })

  it('AppBanner_AccountMenuSignOut_EmitsSignOut', async () => {
    const { wrapper } = await mountBanner()

    await wrapper.get('button.account__button').trigger('click')
    await wrapper.findAll('#account-panel button').find((button) => button.text() === 'Sign out')?.trigger('click')

    expect(wrapper.emitted('signOut')).toHaveLength(1)
  })

  it('AppBanner_UnreadNotifications_NamesCountOnBell', async () => {
    const { wrapper } = await mountBanner()
    const store = useNotificationsStore()
    store.unreadCount = 3
    await flushPromises()

    const bell = wrapper.get('button[aria-controls="notifications-panel"]')
    expect(bell.attributes('aria-label')).toBe('Notifications, 3 unread')
    expect(bell.text()).toBe('3')
  })

  it('AppBanner_MoreUnreadThanOnePage_ShowsPlus', async () => {
    const { wrapper } = await mountBanner()
    const store = useNotificationsStore()
    store.unreadCount = 200
    store.unreadMore = true
    await flushPromises()

    expect(wrapper.get('button[aria-controls="notifications-panel"]').attributes('aria-label')).toBe('Notifications, 200+ unread')
  })
})

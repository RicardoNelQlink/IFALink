import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory } from 'vue-router'
import { afterEach, describe, expect, it } from 'vitest'
import { shortcutsHelpOpen } from '../composables/useShortcuts'
import { createAppRouter } from '../router'
import AccountMenu from './AccountMenu.vue'

async function mountMenu() {
  const router = createAppRouter(createMemoryHistory())
  await router.push('/cases')
  await router.isReady()
  const wrapper = mount(AccountMenu, {
    props: { initials: 'AE', displayName: 'Ada Example', email: 'ada.example@example.org' },
    attachTo: document.body,
    global: { plugins: [router] },
  })
  return { wrapper, router }
}

describe('AccountMenu', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('AccountMenu_Closed_ShowsInitialsAndCollapsedState', async () => {
    const { wrapper } = await mountMenu()

    const button = wrapper.get('button.account__button')
    expect(button.text()).toBe('AE')
    expect(button.attributes('aria-expanded')).toBe('false')
    expect(wrapper.get('#account-panel').isVisible()).toBe(false)
  })

  it('AccountMenu_Opened_ShowsNameEmailPreferenceAndSignOut', async () => {
    const { wrapper } = await mountMenu()

    await wrapper.get('button.account__button').trigger('click')

    const panel = wrapper.get('#account-panel')
    expect(panel.isVisible()).toBe(true)
    expect(panel.text()).toContain('Ada Example')
    expect(panel.text()).toContain('ada.example@example.org')
    expect(panel.get('a').text()).toBe('Landing screen preference')
    expect(panel.get('a').attributes('href')).toBe('/account')
    expect(panel.findAll('button').map((item) => item.text())).toEqual(['Keyboard shortcuts', 'Sign out'])
  })

  it('AccountMenu_KeyboardShortcutsChosen_OpensTheHelpPanelAndClosesTheMenu', async () => {
    shortcutsHelpOpen.value = false
    const { wrapper } = await mountMenu()
    await wrapper.get('button.account__button').trigger('click')

    await wrapper.findAll('#account-panel button').find((item) => item.text() === 'Keyboard shortcuts')?.trigger('click')

    expect(shortcutsHelpOpen.value).toBe(true)
    expect(wrapper.get('button.account__button').attributes('aria-expanded')).toBe('false')
    shortcutsHelpOpen.value = false
  })

  it('AccountMenu_Escape_ClosesAndReturnsFocus', async () => {
    const { wrapper } = await mountMenu()
    const button = wrapper.get('button.account__button')
    await button.trigger('click')

    await wrapper.get('#account-panel button').trigger('keydown', { key: 'Escape' })
    await flushPromises()

    expect(button.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(button.element)
  })

  it('AccountMenu_ClickOutside_Closes', async () => {
    const { wrapper } = await mountMenu()
    await wrapper.get('button.account__button').trigger('click')

    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await flushPromises()

    expect(wrapper.get('button.account__button').attributes('aria-expanded')).toBe('false')
  })

  it('AccountMenu_SignOut_EmitsAndCloses', async () => {
    const { wrapper } = await mountMenu()
    await wrapper.get('button.account__button').trigger('click')

    await wrapper.findAll('#account-panel button').find((item) => item.text() === 'Sign out')?.trigger('click')

    expect(wrapper.emitted('signOut')).toHaveLength(1)
    expect(wrapper.get('button.account__button').attributes('aria-expanded')).toBe('false')
  })
})

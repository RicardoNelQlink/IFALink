import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { stubMatchMedia } from '../test/matchMedia'
import ThemeToggle from './ThemeToggle.vue'

describe('ThemeToggle', () => {
  it('ThemeToggle_Light_OffersDarkModeAndSwitchesOnClick', async () => {
    const wrapper = mount(ThemeToggle, { global: { plugins: [createPinia()] } })

    expect(wrapper.text()).toBe('Dark mode')
    await wrapper.get('button').trigger('click')

    expect(document.documentElement.dataset['theme']).toBe('dark')
    expect(wrapper.text()).toBe('Light mode')
    expect(wrapper.get('button').attributes('aria-label')).toBe('Switch to light mode')
  })

  it('ThemeToggle_DarkSystem_OffersLightMode', () => {
    stubMatchMedia(true)

    const wrapper = mount(ThemeToggle, { global: { plugins: [createPinia()] } })

    expect(wrapper.text()).toBe('Light mode')
  })
})

import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { stubMatchMedia } from '../test/matchMedia'
import { THEME_STORAGE_KEY, useThemeStore } from './theme'

describe('useThemeStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('ThemeStore_NoChoiceAndLightSystem_UsesLightWithoutAttribute', () => {
    const store = useThemeStore()

    expect(store.effective).toBe('light')
    expect(store.choice).toBeNull()
    expect(document.documentElement.dataset['theme']).toBeUndefined()
  })

  it('ThemeStore_NoChoiceAndDarkSystem_UsesDark', () => {
    stubMatchMedia(true)

    expect(useThemeStore().effective).toBe('dark')
  })

  it('ThemeStore_Toggle_SwitchesThemeAttributeAndStoresChoice', async () => {
    const store = useThemeStore()

    store.toggle()
    await Promise.resolve()

    expect(store.effective).toBe('dark')
    expect(document.documentElement.dataset['theme']).toBe('dark')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    store.toggle()
    await Promise.resolve()

    expect(document.documentElement.dataset['theme']).toBe('light')
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('light')
  })

  it('ThemeStore_ToggleWithDarkSystem_ChoosesLight', () => {
    stubMatchMedia(true)
    const store = useThemeStore()

    store.toggle()

    expect(store.choice).toBe('light')
  })

  it('ThemeStore_StoredChoice_IsRestored', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dark')

    const store = useThemeStore()

    expect(store.choice).toBe('dark')
    expect(document.documentElement.dataset['theme']).toBe('dark')
  })

  it('ThemeStore_UnrecognisedStoredValue_IsIgnored', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'purple')

    expect(useThemeStore().choice).toBeNull()
  })
})

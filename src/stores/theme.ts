import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'

export type ThemeChoice = 'light' | 'dark'

/** The only thing stored in the browser: a presentation preference, never tokens or user data. */
export const THEME_STORAGE_KEY = 'ifalink.theme'

const DARK_QUERY = '(prefers-color-scheme: dark)'

function readStoredChoice(): ThemeChoice | null {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY)
    return stored === 'light' || stored === 'dark' ? stored : null
  } catch {
    return null
  }
}

function writeStoredChoice(choice: ThemeChoice): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice)
  } catch {
    // Storage may be unavailable (private browsing); the choice then lasts for the session only.
  }
}

export const useThemeStore = defineStore('theme', () => {
  const choice = ref<ThemeChoice | null>(readStoredChoice())

  const query = window.matchMedia(DARK_QUERY)
  const systemDark = ref(query.matches)
  query.addEventListener('change', (event) => {
    systemDark.value = event.matches
  })

  const effective = computed<ThemeChoice>(() => choice.value ?? (systemDark.value ? 'dark' : 'light'))

  function apply(): void {
    const root = document.documentElement
    if (choice.value === null) {
      delete root.dataset['theme']
    } else {
      root.dataset['theme'] = choice.value
    }
  }

  function set(next: ThemeChoice): void {
    choice.value = next
    writeStoredChoice(next)
  }

  function toggle(): void {
    set(effective.value === 'dark' ? 'light' : 'dark')
  }

  watch(choice, apply, { immediate: true })

  return { choice, effective, set, toggle }
})

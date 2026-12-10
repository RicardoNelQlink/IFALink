import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface IssuedLink {
  userId: string
  activationLink: string
  expiresAt: string
}

/**
 * The activation link of an invitation just issued (E01-R14). The API returns it once, so it is
 * held in memory only (never in the URL, storage or history state) for the user's screen to show
 * for copying, and dropped when dismissed or when the tab is closed.
 */
export const useIssuedLinkStore = defineStore('issuedLink', () => {
  const link = ref<IssuedLink | null>(null)

  function set(value: IssuedLink): void {
    link.value = value
  }

  function clear(): void {
    link.value = null
  }

  return { link, set, clear }
})

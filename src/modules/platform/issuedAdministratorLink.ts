import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface IssuedAdministratorLink {
  tenantId: string
  tenantName: string
  email: string
  activationLink: string
  expiresAt: string
}

/**
 * The activation link of a first System Administrator's invitation just issued (E01-R14). The API
 * returns it once, so it is held in memory only (never in the URL, storage or history state) and
 * dropped when dismissed, replaced, or the tab is closed.
 */
export const useIssuedAdministratorLinkStore = defineStore('issuedAdministratorLink', () => {
  const link = ref<IssuedAdministratorLink | null>(null)

  function set(value: IssuedAdministratorLink): void {
    link.value = value
  }

  function clear(): void {
    link.value = null
  }

  return { link, set, clear }
})

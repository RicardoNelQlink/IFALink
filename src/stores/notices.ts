import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface Notice {
  tone: 'success' | 'warning' | 'danger'
  text: string
}

/**
 * A message for the screen the user lands on next (for example, a save that had already been recorded). It is held in memory
 * only (never in the URL or storage), shown once by the screen that reads it, and dropped when dismissed or on sign-out.
 */
export const useNoticeStore = defineStore('notice', () => {
  const notice = ref<Notice | null>(null)

  function set(value: Notice): void {
    notice.value = value
  }

  function clear(): void {
    notice.value = null
  }

  return { notice, set, clear }
})

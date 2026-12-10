import { defineStore } from 'pinia'
import { ref } from 'vue'
import { listNotifications, NOTIFICATION_PAGE_LIMIT } from './notificationsApi'

/**
 * The unread count behind the banner bell. A pushed notification is only a hint to read again
 * (ADR-0022): the API's list stays the source of truth. A failed read keeps the last count and
 * never interrupts the page.
 */
export const useNotificationsStore = defineStore('notifications', () => {
  const unreadCount = ref(0)
  /** True when more unread notifications exist than one page holds, so the count is a minimum. */
  const unreadMore = ref(false)
  /** Bumped after every refresh, so an open notification centre reads its list again. */
  const revision = ref(0)

  let generation = 0

  async function refresh(): Promise<void> {
    const mine = generation
    try {
      const page = await listNotifications({ unreadOnly: true, limit: NOTIFICATION_PAGE_LIMIT })
      if (mine !== generation) {
        return
      }
      unreadCount.value = page.items.length
      unreadMore.value = page.nextCursor !== null
    } catch {
      // The bell keeps what it showed; the notification centre shows its own error state.
    }
    if (mine === generation) {
      revision.value += 1
    }
  }

  /** Forgets everything (sign-out), and drops any read still in flight. */
  function reset(): void {
    generation += 1
    unreadCount.value = 0
    unreadMore.value = false
    revision.value = 0
  }

  return { unreadCount, unreadMore, revision, refresh, reset }
})

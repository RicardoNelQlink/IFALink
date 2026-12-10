import { nextTick, onScopeDispose, ref, watch, type Ref } from 'vue'
import { useLiveUpdatesStore, type LiveRecordType } from '../stores/liveUpdates'
import type { KeysetList } from './useKeysetList'

/** How long a row stays marked after a live update (ADR-0065: about two seconds). */
export const LIVE_HIGHLIGHT_MS = 2000

export interface LiveList {
  /** True for a row to mark: the record a notification linked to, in the page just read. */
  highlighted: (row: { id: string }) => boolean
  /** The text for the polite live region; empty until there is something to say. */
  announcement: Readonly<Ref<string>>
  /** True when the user has loaded more pages and new items wait behind "Refresh". */
  newItems: Readonly<Ref<boolean>>
  /** Reads the first page again, replacing the pages on screen. */
  refresh: () => void
}

/**
 * ADR-0065 (IFALink-qe04): while the list is on screen it reads its first page again, in place, when a notification links a
 * record of its type. With more pages loaded it reads nothing and offers "Refresh" instead, so the pages the user loaded are
 * never discarded. Rows always come from the API; the notification only names which row to mark.
 */
export function useLiveList(list: KeysetList<{ id: string }>, type: LiveRecordType): LiveList {
  const store = useLiveUpdatesStore()
  const marked = ref<ReadonlySet<string>>(new Set())
  const announcement = ref('')
  const newItems = ref(false)
  let markTimer: ReturnType<typeof setTimeout> | null = null
  let active = true

  function clearMark(): void {
    if (markTimer !== null) {
      clearTimeout(markTimer)
      markTimer = null
    }
    marked.value = new Set()
  }

  async function say(text: string): Promise<void> {
    // Emptied first, so that the same words are announced again.
    announcement.value = ''
    await nextTick()
    if (active) {
      announcement.value = text
    }
  }

  async function readAgain(ids: ReadonlySet<string>): Promise<void> {
    await list.reload()
    if (!active || list.error.value !== null) {
      return
    }
    const found = new Set(list.items.value.filter((item) => ids.has(item.id)).map((item) => item.id))
    clearMark()
    if (found.size > 0) {
      marked.value = found
      markTimer = setTimeout(clearMark, LIVE_HIGHLIGHT_MS)
    }
    await say('The list has been updated.')
  }

  const stop = store.subscribe((update) => {
    if (!update.types.has(type)) {
      return
    }
    if (list.morePagesLoaded.value) {
      newItems.value = true
      void say('New items are available. Choose Refresh to show them.')
      return
    }
    void readAgain(update.ids)
  })

  // Reading the first page by any other means (a filter, a sort) shows the new items already.
  watch(list.morePagesLoaded, (loaded) => {
    if (!loaded) {
      newItems.value = false
    }
  })

  onScopeDispose(() => {
    active = false
    stop()
    clearMark()
  })

  return {
    highlighted: (row) => marked.value.has(row.id),
    announcement,
    newItems,
    refresh: () => {
      newItems.value = false
      void list.reload()
    },
  }
}

import { computed, ref, type Ref, type WatchSource } from 'vue'
import { markInlineRefusal, type ApiError } from '../api/client'
import type { ViewStateName } from '../components/ViewState.vue'
import { useListCacheStore, type ListCacheTicket } from '../stores/listCache'
import { asApiError, useApiQuery } from './useApiQuery'

export interface KeysetPage<T, S = unknown> {
  items: T[]
  nextCursor: string | null
  /** What else the first page tells the screen (a total, the view counts); kept with the page in the list cache. */
  side?: S
}

/** ADR-0064: the list's last first page is kept in memory and shown at once when the list opens again, while it is read again. */
export interface KeysetListCache<S> {
  /** The list's name in the cache; a list of another record type never shares it. */
  list: string
  /** The filters and sort the first page is read with, now. */
  filters: () => object
  /** Puts the kept page's side data back on screen; called while the list is set up, before its first render. */
  restore?: (side: S) => void
}

/** True when the request was abandoned because the list was left or read again, not because it failed. */
function abandoned(signal: AbortSignal, caught: unknown): boolean {
  return signal.aborted && asApiError(caught).status === 0
}

export interface KeysetList<T> {
  items: Ref<T[]>
  state: Readonly<Ref<ViewStateName>>
  /** True while the first page is read again over the rows on screen. */
  refreshing: Readonly<Ref<boolean>>
  error: Readonly<Ref<ApiError | null>>
  /** The error of the last "Load more", shown beside the rows already loaded. */
  moreError: Ref<ApiError | null>
  hasMore: Readonly<Ref<boolean>>
  /** True once "Load more" has added a page after the first one; false again when the first page is read. */
  morePagesLoaded: Readonly<Ref<boolean>>
  loadingMore: Ref<boolean>
  reload: () => Promise<void>
  loadMore: () => Promise<void>
}

/**
 * A list read page by page with the API's keyset cursor: the first page loads again whenever a
 * watched filter changes, and "Load more" appends the page the last cursor points to.
 */
export function useKeysetList<T, S = unknown>(
  fetchPage: (cursor: string | null, signal: AbortSignal) => Promise<KeysetPage<T, S>>,
  watchSources: WatchSource[] = [],
  options: {
    refusal?: 'inline'
    /** True for a list whose watched sources are filters or a sort: the rows stay on screen while the new first page loads. A list read by an identifier shows the loading state again. */
    keepOnWatch?: boolean
    /** Keeps the first page in the list cache (ADR-0064). Without it the list loads as it always has. */
    cache?: KeysetListCache<S>
  } = {},
): KeysetList<T> {
  const items = ref<T[]>([]) as Ref<T[]>
  const cursor = ref<string | null>(null)
  const loadingMore = ref(false)
  const morePagesLoaded = ref(false)
  const moreError = ref<ApiError | null>(null)
  const cache = options.cache
  const store = cache === undefined ? null : useListCacheStore()

  let moreController: AbortController | null = null
  /** The newest first-page request: only its answer is kept. */
  let latest = 0

  // The kept first page for the user, tenant and filters of now, if any; a kept empty page is never shown.
  const kept = cache === undefined || store === null ? null : store.read(store.ticket(cache.list, cache.filters()))
  const initial = kept === null || kept.items.length === 0 ? undefined : (kept as KeysetPage<T, S>)
  if (initial !== undefined) {
    items.value = [...initial.items]
    if (initial.side !== undefined) {
      cache?.restore?.(initial.side)
    }
  }

  function stopMore(): void {
    moreController?.abort()
    moreController = null
    loadingMore.value = false
  }

  /**
   * ADR-0064: a refused or failed read forgets the list's kept pages, whether or not the list is still on screen. True when
   * the read failed (it was not abandoned).
   */
  function forget(ticket: ListCacheTicket | null, signal: AbortSignal, caught: unknown): boolean {
    if (abandoned(signal, caught)) {
      return false
    }
    if (ticket !== null && store !== null) {
      store.remove(ticket)
    }
    return true
  }

  const query = useApiQuery(
    async (signal) => {
      // A new first page supersedes any "Load more" in flight: its page belongs to the previous cursor.
      stopMore()
      cursor.value = null
      latest += 1
      const mine = latest
      const ticket = cache === undefined || store === null ? null : store.ticket(cache.list, cache.filters())
      let page: KeysetPage<T, S>
      try {
        page = await fetchPage(null, signal)
      } catch (caught) {
        if (forget(ticket, signal, caught) && mine === latest && cache !== undefined) {
          // The rows may be the kept ones, which are not current: nothing behind the error state may act on them (select,
          // bulk actions). A list without the cache keeps its rows, as before.
          stopMore()
          items.value = []
          cursor.value = null
        }
        throw caught
      }
      if (ticket !== null && store !== null && mine === latest) {
        store.write(ticket, page)
      }
      // A "Load more" asked while this page was read belongs to the rows it replaces.
      stopMore()
      items.value = page.items
      cursor.value = page.nextCursor
      morePagesLoaded.value = false
      moreError.value = null
      return page
    },
    {
      watch: watchSources,
      keepOnWatch: options.keepOnWatch === true,
      isEmpty: (page) => page.items.length === 0,
      ...(options.refusal === undefined ? {} : { refusal: options.refusal }),
      ...(initial === undefined ? {} : { initial }),
    },
  )

  async function loadMore(): Promise<void> {
    // While the first page is read again, the cursor on screen may be one the answer replaces.
    if (cursor.value === null || loadingMore.value || query.loading.value) {
      return
    }
    loadingMore.value = true
    moreError.value = null
    const controller = new AbortController()
    moreController = controller
    if (options.refusal === 'inline') {
      markInlineRefusal(controller.signal)
    }
    const ticket = cache === undefined || store === null ? null : store.ticket(cache.list, cache.filters())
    try {
      const page = await fetchPage(cursor.value, controller.signal)
      if (moreController === controller) {
        items.value = [...items.value, ...page.items]
        cursor.value = page.nextCursor
        morePagesLoaded.value = true
      }
    } catch (caught) {
      forget(ticket, controller.signal, caught)
      if (moreController === controller) {
        moreError.value = asApiError(caught)
      }
    } finally {
      if (moreController === controller) {
        loadingMore.value = false
        moreController = null
      }
    }
  }

  return {
    items,
    state: query.state,
    refreshing: computed(() => query.loading.value && query.state.value !== 'loading'),
    error: query.error,
    moreError,
    hasMore: computed(() => cursor.value !== null),
    morePagesLoaded,
    loadingMore,
    reload: query.reload,
    loadMore,
  }
}

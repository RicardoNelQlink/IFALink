import { computed, onBeforeUnmount, ref, shallowRef, watch, type ComputedRef, type Ref, type ShallowRef, type WatchSource } from 'vue'
import { ApiError, markInlineRefusal } from '../api/client'
import type { ViewStateName } from '../components/ViewState.vue'

export interface ApiQueryOptions<T> {
  /** Sources whose change loads again (the filters of a list). */
  watch?: WatchSource[]
  /** True when the loaded data has nothing to show; the empty state then replaces the data state. */
  isEmpty?: (data: T) => boolean
  /**
   * `'inline'` for a panel that reads a sub-resource of the page (a tab, a section): a refusal (403) is shown in the
   * panel, and the rest of the page stays. The page's own primary read keeps the default.
   */
  refusal?: 'inline'
  /**
   * True when a change of a watched source loads again in place, keeping what is on screen until the new data arrives
   * (the sort and filters of a list). Without it a watched change shows the loading state, so that a panel that reads
   * by an identifier is rebuilt for the new record. A call to `reload` always keeps what is on screen.
   */
  keepOnWatch?: boolean
  /**
   * Data already known when the view opens (a list's kept first page, ADR-0064): it is shown at once in the data state
   * while the first load runs in place, as a `reload` does, and the answer replaces it. A failed load shows the error state.
   */
  initial?: T
}

export interface ApiQuery<T> {
  data: ShallowRef<T | null>
  error: ShallowRef<ApiError | null>
  state: ComputedRef<ViewStateName>
  loading: Ref<boolean>
  reload: () => Promise<void>
}

/** Anything a loader throws becomes an {@link ApiError}, so views show one kind of failure. */
export function asApiError(caught: unknown): ApiError {
  return caught instanceof ApiError
    ? caught
    : new ApiError({ status: 0, code: '', title: 'Something went wrong. Try again in a moment.', correlationId: null })
}

/**
 * Loads data for a view and exposes the four view states (loading, error, empty, data). The
 * newest request wins: a slower, older response never replaces a newer one, and nothing is
 * applied after the view has gone.
 */
export function useApiQuery<T>(load: (signal: AbortSignal) => Promise<T>, options: ApiQueryOptions<T> = {}): ApiQuery<T> {
  const data = shallowRef<T | null>(options.initial ?? null)
  const error = shallowRef<ApiError | null>(null)
  const loading = ref(true)
  let generation = 0
  let controller: AbortController | null = null
  /** True while a load runs over data already on screen: the view updates in place, without its loading state. */
  const refreshing = ref(false)

  async function run(keep: boolean): Promise<void> {
    generation += 1
    const mine = generation
    controller?.abort()
    controller = new AbortController()
    if (options.refusal === 'inline') {
      markInlineRefusal(controller.signal)
    }
    refreshing.value = keep && data.value !== null && error.value === null
    loading.value = true
    error.value = null
    try {
      const result = await load(controller.signal)
      if (mine === generation) {
        data.value = result
      }
    } catch (caught) {
      if (mine === generation) {
        data.value = null
        error.value = asApiError(caught)
      }
    } finally {
      if (mine === generation) {
        loading.value = false
        refreshing.value = false
      }
    }
  }

  const state = computed<ViewStateName>(() => {
    if (loading.value && !refreshing.value) {
      return 'loading'
    }
    if (error.value !== null) {
      return 'error'
    }
    if (data.value === null || options.isEmpty?.(data.value) === true) {
      return 'empty'
    }
    return 'data'
  })

  if (options.watch !== undefined && options.watch.length > 0) {
    watch(options.watch, () => void run(options.keepOnWatch === true))
  }
  void run(options.initial !== undefined)

  onBeforeUnmount(() => {
    generation += 1
    controller?.abort()
  })

  return { data, error, state, loading, reload: () => run(true) }
}

import { computed, onBeforeUnmount, ref, shallowRef, type ComputedRef, type Ref, type ShallowRef } from 'vue'
import type { ApiError } from '../../api/client'
import { asApiError, useApiQuery, type ApiQuery } from '../../composables/useApiQuery'
import { useSessionStore } from '../../stores/session'
import { fetchReportFreshness, REFRESH_LIMITED_CODE, REPORTS_REFRESH_PERMISSION, requestReportRefresh, type ReportFreshness } from './reportsApi'

/** How often a requested refresh is checked for, and for how long (the refresh is targeted to finish within two minutes). */
export const REFRESH_POLL_MS = 15_000
export const REFRESH_POLL_LIMIT = 20

/** Where "Refresh report" stands: nothing asked, a refresh under way, or the organisation's hourly limit reached. */
export type RefreshPhase = 'idle' | 'refreshing' | 'limited'

export interface ReportFreshnessState {
  query: ApiQuery<ReportFreshness>
  /** True when the user may ask for a refresh (`reports.refresh`); the API enforces it again. */
  mayRefresh: ComputedRef<boolean>
  phase: Ref<RefreshPhase>
  /** When the refresh under way was asked for. */
  startedAt: Ref<string | null>
  /** When the organisation may refresh again, once the limit is reached. */
  retryAt: Ref<string | null>
  /** The organisation's refreshes an hour, from the limit's answer. */
  refreshesPerHour: Ref<number | null>
  /** A refusal of the refresh other than the limit, shown beside the report. */
  refreshError: ShallowRef<ApiError | null>
  refresh: () => Promise<void>
}

/**
 * "Data as at", the out-of-date notice and "Refresh report" of a report screen (ADR-0060 decisions 2 and 3, frames 59n to 59q).
 * The freshness is read from the API; a refresh is asked for, then the freshness is read again every 15 seconds until the
 * figures are newer, when `onRefreshed` reloads the report. Over the organisation's hourly limit the button waits until the
 * time the API gives.
 */
export function useReportFreshness(onRefreshed: () => void): ReportFreshnessState {
  const session = useSessionStore()
  const query = useApiQuery<ReportFreshness>((signal) => fetchReportFreshness(signal), { refusal: 'inline' })
  const mayRefresh = computed(() => session.hasAnyPermission(REPORTS_REFRESH_PERMISSION))
  const phase = ref<RefreshPhase>('idle')
  const startedAt = ref<string | null>(null)
  const retryAt = ref<string | null>(null)
  const refreshesPerHour = ref<number | null>(null)
  const refreshError = shallowRef<ApiError | null>(null)
  let timer: ReturnType<typeof setTimeout> | null = null
  let gone = false

  function stop(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  function poll(before: string | null, remaining: number): void {
    timer = setTimeout(() => {
      timer = null
      void (async () => {
        await query.reload()
        if (gone) {
          return
        }
        const now = query.data.value?.figuresAsAt ?? null
        if (now !== null && now !== before) {
          phase.value = 'idle'
          startedAt.value = null
          onRefreshed()
        } else if (remaining > 1) {
          poll(before, remaining - 1)
        } else {
          // The refresh has not finished in the time it is targeted to: stop waiting; the figures update on the next visit.
          phase.value = 'idle'
          startedAt.value = null
        }
      })()
    }, REFRESH_POLL_MS)
  }

  function waitForLimit(until: string): void {
    // The limit is per hour, so the wait is never longer (and a timer's delay must stay within its 32-bit range).
    const delay = Math.min(Math.max(0, new Date(until).getTime() - Date.now()), 3_600_000)
    timer = setTimeout(() => {
      timer = null
      phase.value = 'idle'
      retryAt.value = null
    }, delay)
  }

  async function refresh(): Promise<void> {
    if (phase.value !== 'idle' || !mayRefresh.value) {
      return
    }
    stop()
    refreshError.value = null
    const before = query.data.value?.figuresAsAt ?? null
    phase.value = 'refreshing'
    startedAt.value = new Date().toISOString()
    try {
      const accepted = await requestReportRefresh()
      startedAt.value = accepted.requestedAt
      poll(before, REFRESH_POLL_LIMIT)
    } catch (caught) {
      const error = asApiError(caught)
      startedAt.value = null
      if (error.code === REFRESH_LIMITED_CODE) {
        const at = error.problem['retryAt']
        const perHour = error.problem['refreshesPerHour']
        retryAt.value = typeof at === 'string' ? at : null
        refreshesPerHour.value = typeof perHour === 'number' ? perHour : null
        phase.value = 'limited'
        if (retryAt.value !== null) {
          waitForLimit(retryAt.value)
        }
      } else {
        phase.value = 'idle'
        refreshError.value = error
      }
    }
  }

  onBeforeUnmount(() => {
    gone = true
    stop()
  })

  return { query, mayRefresh, phase, startedAt, retryAt, refreshesPerHour, refreshError, refresh }
}

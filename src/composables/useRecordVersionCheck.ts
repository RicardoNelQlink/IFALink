import { onScopeDispose, ref, watch, type Ref } from 'vue'
import { markInlineRefusal, type ApiError } from '../api/client'
import { useSessionStore } from '../stores/session'
import { asApiError } from './useApiQuery'

/** How often an open record is read again while its tab is visible (ADR-0065 decision 3). */
export const RECORD_CHECK_MS = 60_000

interface Versioned {
  version: number
  lastUpdatedByUserId?: string | null
}

/** The part of a history entry that names who made a change. */
export interface HistoryActor {
  actorUserId: string | null
  actorName: string | null
}

export interface RecordVersionCheckOptions<T extends Versioned> {
  /** The identifier of the open record; a check that finishes after it changed is dropped. */
  id: () => string
  /** The record as the screen shows it; null while none is shown. */
  shown: () => T | null
  /** Reads the record through its existing endpoint, as the screen does: a refusal is the client's normal one. */
  read: (signal: AbortSignal) => Promise<T>
  /** The first page of the record's history, newest first. Its signal is marked: a refusal here never leaves the screen. */
  readHistory: (signal: AbortSignal) => Promise<HistoryActor[]>
  /** A 401, 403 or 404 on the background read of the record, to show as any read of the record would. */
  onRefused: (error: ApiError) => void
}

export interface RecordVersionCheck {
  /** "Updated by <name> just now" or "Updated just now" while the record has moved on; null otherwise. */
  notice: Readonly<Ref<string | null>>
}

/**
 * ADR-0065 (IFALink-qe04): while a record is open, the tab is visible and the user is signed in, the record is read again
 * every minute and at once when the tab becomes visible. If its version has moved and the last change was not the user's own,
 * a notice is offered; the screen keeps showing what it has. One background read is in flight at most. Nothing here reports
 * user activity: the idle monitor listens to the page's own events, and a read is none of them.
 */
export function useRecordVersionCheck<T extends Versioned>(options: RecordVersionCheckOptions<T>): RecordVersionCheck {
  const session = useSessionStore()
  const notice = ref<string | null>(null)
  /** The version the notice is about, so that one change reads the history once. */
  let noticeVersion: number | null = null
  let inFlight = false
  let controller: AbortController | null = null
  let timer: ReturnType<typeof setInterval> | null = null
  let active = true

  function running(): boolean {
    return active && session.me !== null && document.visibilityState !== 'hidden'
  }

  function clearNotice(): void {
    notice.value = null
    noticeVersion = null
  }

  /** The name of the user who made the last change, from the newest history entry of that user; null when not known. */
  async function nameOf(userId: string | null | undefined): Promise<string | null> {
    if (userId === null || userId === undefined) {
      return null
    }
    const own = new AbortController()
    markInlineRefusal(own.signal)
    controller = own
    try {
      const entries = await options.readHistory(own.signal)
      const name = entries.find((entry) => entry.actorUserId === userId)?.actorName ?? null
      return name === null || name.trim() === '' ? null : name
    } catch {
      return null
    }
  }

  async function check(): Promise<void> {
    if (inFlight || !running() || options.shown() === null) {
      return
    }
    inFlight = true
    const id = options.id()
    const own = new AbortController()
    controller = own
    try {
      let latest: T
      try {
        latest = await options.read(own.signal)
      } catch (caught) {
        const error = asApiError(caught)
        if (!own.signal.aborted && active && id === options.id() && (error.status === 401 || error.status === 403 || error.status === 404)) {
          options.onRefused(error)
        }
        return
      }
      const shown = options.shown()
      if (!running() || shown === null || id !== options.id() || latest.version <= shown.version) {
        return
      }
      if (latest.lastUpdatedByUserId === session.me?.userId || noticeVersion === latest.version) {
        return
      }
      const name = await nameOf(latest.lastUpdatedByUserId)
      if (running() && id === options.id() && options.shown()?.version === shown.version) {
        noticeVersion = latest.version
        notice.value = name === null ? 'Updated just now' : `Updated by ${name} just now`
      }
    } finally {
      inFlight = false
      controller = null
    }
  }

  function stop(): void {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  function start(): void {
    stop()
    if (running()) {
      timer = setInterval(() => {
        void check()
      }, RECORD_CHECK_MS)
    }
  }

  function onVisibility(): void {
    if (document.visibilityState === 'hidden') {
      stop()
      return
    }
    if (running()) {
      void check()
      start()
    }
  }

  document.addEventListener('visibilitychange', onVisibility)
  start()

  watch(
    () => session.me === null,
    (signedOut) => {
      if (signedOut) {
        stop()
        controller?.abort()
      } else {
        start()
      }
    },
  )
  // What the screen shows has moved on (the user chose to see the changes, or saved): the notice is out of date.
  watch(
    () => [options.id(), options.shown()?.version] as const,
    () => {
      clearNotice()
    },
  )

  onScopeDispose(() => {
    active = false
    stop()
    controller?.abort()
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return { notice }
}

import { defineStore } from 'pinia'
import type { NotificationView } from '../modules/notifications/notificationsApi'
import { useListCacheStore } from './listCache'

/**
 * ADR-0065 (IFALink-qe04): the notifications the hub already pushes to the signed-in user tell the lists on screen to read
 * again. Only the type and identifier of the linked record are kept from a notification: no screen builds a row from it, and
 * every row still comes from the API, which applies permissions and scope as always.
 */

/** How long after the first notification the lists wait, so that several notifications cause one read. */
export const LIVE_UPDATE_SETTLE_MS = 1000

/** The record types a notification can link to that a main list or the dashboard shows. */
export type LiveRecordType = 'Case' | 'Task'

/** What changed, once the settle window has closed: the record types and the identifiers the notifications linked to. */
export interface LiveUpdate {
  types: ReadonlySet<LiveRecordType>
  ids: ReadonlySet<string>
}

function recordTypeOf(linkEntityType: string): LiveRecordType | null {
  return linkEntityType === 'Case' || linkEntityType === 'Task' ? linkEntityType : null
}

export const useLiveUpdatesStore = defineStore('liveUpdates', () => {
  const listeners = new Set<(update: LiveUpdate) => void>()
  let types = new Set<LiveRecordType>()
  let ids = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | null = null
  /** True when the window closed while the tab was hidden: the update is delivered once, when the tab is visible again. */
  let held = false

  function tabVisible(): boolean {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden'
  }

  function deliver(): void {
    held = false
    if (types.size === 0) {
      return
    }
    const update: LiveUpdate = { types, ids }
    types = new Set<LiveRecordType>()
    ids = new Set<string>()
    for (const listener of [...listeners]) {
      listener(update)
    }
  }

  function close(): void {
    timer = null
    if (tabVisible()) {
      deliver()
    } else {
      held = true
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (held && tabVisible()) {
        deliver()
      }
    })
  }

  /** A pushed notification. One that links a case or a task forgets the kept lists at once and opens the settle window. */
  function received(notification: NotificationView): void {
    const type = recordTypeOf(notification.linkEntityType)
    if (type === null) {
      return
    }
    // The kept pages may not hold the new row, and an answer requested before this is not kept either.
    useListCacheStore().clear()
    types.add(type)
    ids.add(notification.linkEntityId)
    if (timer === null && !held) {
      timer = setTimeout(close, LIVE_UPDATE_SETTLE_MS)
    }
  }

  /** Listens for updates while a screen is on view; returns the function that stops listening. */
  function subscribe(listener: (update: LiveUpdate) => void): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  return { received, subscribe }
})

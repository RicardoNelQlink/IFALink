import { onBeforeUnmount, watch, type Ref } from 'vue'
import { getDocument, type DocumentView } from './documentsApi'

/** The waits between reads of a document still being scanned: short at first, then every 15 seconds. */
export const SCAN_WATCH_DELAYS_MS = [2_000, 3_000, 5_000, 8_000, 10_000, 15_000] as const

/** How long a scan is watched for; after that the row keeps "Still being scanned" until the list is opened again. */
export const SCAN_WATCH_LIMIT_MS = 180_000

/**
 * Keeps the scan status of the listed documents up to date (end-to-end defect D5): while any document is Pending, each pending
 * one is read again after a growing wait and its row is replaced in place, so the rows already loaded (including those added
 * with "Load more") stay. `onScanned` is told of each document whose scan finished. Stops when nothing is pending, after
 * SCAN_WATCH_LIMIT_MS, and when the component is unmounted.
 */
export function useScanWatch(items: Ref<DocumentView[]>, onScanned: (document: DocumentView) => void): void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let controller: AbortController | null = null
  let attempt = 0
  let startedAt = 0

  const pending = (): DocumentView[] => items.value.filter((document) => document.scanStatus === 'Pending')

  function stop(): void {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    controller?.abort()
    controller = null
  }

  function schedule(): void {
    if (timer !== null || pending().length === 0) {
      return
    }
    if (attempt === 0) {
      startedAt = Date.now()
    } else if (Date.now() - startedAt >= SCAN_WATCH_LIMIT_MS) {
      return
    }
    const delay = SCAN_WATCH_DELAYS_MS[Math.min(attempt, SCAN_WATCH_DELAYS_MS.length - 1)] ?? 15_000
    timer = setTimeout(() => {
      timer = null
      void check()
    }, delay)
  }

  async function check(): Promise<void> {
    attempt += 1
    controller = new AbortController()
    const signal = controller.signal
    for (const document of pending()) {
      try {
        const current = await getDocument(document.id, signal)
        if (signal.aborted) {
          return
        }
        if (current.scanStatus !== 'Pending') {
          items.value = items.value.map((item) => (item.id === current.id ? current : item))
          onScanned(current)
        }
      } catch {
        // A read that fails is tried again at the next wait; the row keeps "Still being scanned".
        if (signal.aborted) {
          return
        }
      }
    }
    controller = null
    schedule()
  }

  // A new list (first load, reload, a new upload) starts the watch afresh when something is pending.
  watch(
    () => pending().map((document) => document.id).join(','),
    (ids, previous) => {
      if (ids !== '' && ids !== previous && timer === null && controller === null) {
        attempt = 0
        schedule()
      }
    },
    { immediate: true },
  )

  onBeforeUnmount(stop)
}

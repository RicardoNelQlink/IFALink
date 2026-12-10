import type { DownloadedFile } from '../../api/client'
import { saveFile } from '../dashboards/dashboardsApi'

/**
 * The types a browser shows itself in a tab (E10-R06: a document opens in a new tab). Every other accepted type (Word,
 * Excel, Outlook .msg) is saved instead, as the browser would do with it anyway. The API sends the type it verified from
 * the content at upload (E10-R04), so the choice rests on that and not on the file name.
 */
const VIEWABLE_TYPES: ReadonlySet<string> = new Set(['application/pdf', 'image/png', 'image/jpeg', 'text/plain'])

/** How long an object URL may stay alive if the tab never reports that it loaded it. */
export const OBJECT_URL_LIFETIME_MS = 60_000

/** True when a browser shows a file of this content type itself rather than saving it. */
export function isViewable(contentType: string): boolean {
  return VIEWABLE_TYPES.has(contentType.split(';')[0]?.trim().toLowerCase() ?? '')
}

/**
 * Opens a document in a new tab through the API (ADR-0063 decision 6). The tab is opened synchronously, inside the click,
 * so that pop-up blockers allow it, and cut off from this window; the file is then fetched with the user's bearer token
 * like any other API call and given to the tab as an object URL, which is revoked once the tab has loaded it. No storage
 * URL reaches the browser. A type the browser does not show itself is saved under its file name instead, and the held
 * tab closed. When the browser blocked the tab, the file is saved. A refusal closes the tab and is thrown to the caller,
 * which says why.
 *
 * Call it from the click handler itself, before any `await`.
 */
export async function openInNewTab(load: () => Promise<DownloadedFile>, fallbackName: string): Promise<void> {
  const tab = window.open('', '_blank')
  if (tab !== null) {
    tab.opener = null
  }
  let file: DownloadedFile
  try {
    file = await load()
  } catch (caught) {
    tab?.close()
    throw caught
  }
  if (tab === null || tab.closed || !isViewable(file.blob.type)) {
    tab?.close()
    saveFile(file, fallbackName)
    return
  }
  const url = URL.createObjectURL(file.blob)
  let revoked = false
  const revoke = (): void => {
    if (!revoked) {
      revoked = true
      URL.revokeObjectURL(url)
    }
  }
  // The blank page the tab was opened with may report its own load late; only the file's load revokes the URL.
  const onLoad = (): void => {
    let loaded = false
    try {
      loaded = tab.location.href === url
    } catch {
      loaded = true
    }
    if (loaded) {
      tab.removeEventListener('load', onLoad)
      revoke()
    }
  }
  tab.addEventListener('load', onLoad)
  window.setTimeout(revoke, OBJECT_URL_LIFETIME_MS)
  tab.location.href = url
}

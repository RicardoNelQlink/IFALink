import { vi, type Mock } from 'vitest'
import type { DownloadedFile } from '../api/client'

/** The tab `window.open('', '_blank')` returns, as far as the document open uses it (ADR-0063). */
export interface FakeTab {
  opener: unknown
  closed: boolean
  close: Mock<() => void>
  location: { href: string }
  addEventListener: Mock<(type: string, listener: () => void) => void>
  removeEventListener: Mock<(type: string, listener: () => void) => void>
  /** Runs the tab's load listeners, as the browser does once the tab has loaded the file. */
  load: () => void
}

export function fakeTab(): FakeTab {
  const listeners = new Set<() => void>()
  const tab: FakeTab = {
    opener: window,
    closed: false,
    close: vi.fn(() => {
      tab.closed = true
    }),
    location: { href: 'about:blank' },
    addEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === 'load') {
        listeners.add(listener)
      }
    }),
    removeEventListener: vi.fn((type: string, listener: () => void) => {
      if (type === 'load') {
        listeners.delete(listener)
      }
    }),
    load: () => {
      for (const listener of [...listeners]) {
        listener()
      }
    },
  }
  return tab
}

/** Spies on `window.open`, answering with `tab` (null: the browser blocked the tab). */
export function holdTab(tab: FakeTab | null) {
  return vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window | null)
}

/** Object URLs, which jsdom does not make: each file gets `blob:test/<n>`. Restore with `vi.unstubAllGlobals()`. */
export function stubObjectUrls(): { create: Mock<(blob: Blob) => string>; revoke: Mock<(url: string) => void> } {
  let next = 0
  const create = vi.fn<(blob: Blob) => string>(() => `blob:test/${String(++next)}`)
  const revoke = vi.fn<(url: string) => void>()
  vi.stubGlobal('URL', Object.assign(Object.create(URL) as typeof URL, { createObjectURL: create, revokeObjectURL: revoke }))
  return { create, revoke }
}

/** A file as the API's content endpoints answer it: its bytes with the stored content type, and the suggested name. */
export function contentFile(contentType: string, fileName: string | null = null, body = 'file content'): DownloadedFile {
  return { blob: new Blob([body], { type: contentType }), fileName }
}

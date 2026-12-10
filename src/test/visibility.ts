/**
 * jsdom always reports a visible tab. Tests choose the state with this, and it is announced as the browser announces it,
 * with `visibilitychange` on the document. Set it back to visible after each test that hides the tab.
 */
export function setTabVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => state === 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
}

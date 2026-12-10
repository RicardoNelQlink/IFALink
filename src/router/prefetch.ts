import type { RouteComponent, RouteLocationMatched, Router } from 'vue-router'

/**
 * IFALink-qe01: when the pointer enters, or keyboard focus reaches, a link to a screen of the application, the code of that
 * screen starts downloading, so that the click finds it ready. One listener for the whole document; code only (no API
 * request, no navigation guard), each screen at most once, and nothing when the browser asks to save data. A failed
 * download is silent: the navigation loads the screen itself, as it always has.
 */

type LazyComponent = () => Promise<unknown>

/** A route component still to be loaded: a function that is not itself a (functional) component. */
function isLazy(component: RouteComponent | LazyComponent): component is LazyComponent {
  return typeof component === 'function' && !('displayName' in component) && !('props' in component) && !('__vccOpts' in component)
}

function savesData(): boolean {
  const connection: unknown = Reflect.get(navigator, 'connection')
  return typeof connection === 'object' && connection !== null && Reflect.get(connection, 'saveData') === true
}

export function installRoutePrefetch(router: Router): () => void {
  const started = new WeakSet<LazyComponent>()

  function prefetch(event: Event): void {
    const target = event.target
    if (!(target instanceof Element) || savesData()) {
      return
    }
    const link = target.closest('a[href]')
    if (!(link instanceof HTMLAnchorElement)) {
      return
    }
    let url: URL
    try {
      url = new URL(link.href, window.location.href)
    } catch {
      return
    }
    if (url.origin !== window.location.origin) {
      return
    }
    let matched: RouteLocationMatched[]
    try {
      matched = router.resolve(`${url.pathname}${url.search}${url.hash}`).matched
    } catch {
      return
    }
    for (const record of matched) {
      for (const component of Object.values(record.components ?? {})) {
        if (!isLazy(component) || started.has(component)) {
          continue
        }
        started.add(component)
        try {
          void Promise.resolve(component()).catch(() => undefined)
        } catch {
          // A loader that fails at once is as silent as one that rejects.
        }
      }
    }
  }

  document.addEventListener('pointerover', prefetch, { passive: true })
  // Focus does not bubble; it is caught on its way down to the link.
  document.addEventListener('focus', prefetch, { capture: true, passive: true })
  return () => {
    document.removeEventListener('pointerover', prefetch)
    document.removeEventListener('focus', prefetch, { capture: true })
  }
}

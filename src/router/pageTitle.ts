import { nextTick, ref } from 'vue'
import { START_LOCATION, type RouteLocationNormalized, type Router } from 'vue-router'

const PRODUCT_NAME = 'IFALink'

/** The new page's title, for the shell's polite live region (WCAG 2.4.2, 4.1.3); empty until a page change. */
export const pageAnnouncement = ref('')

/** "Tasks - IFALink": the route's `meta.title` and the product name. A route without a title is the product name alone. */
export function pageTitleOf(route: Pick<RouteLocationNormalized, 'meta'>): string {
  const title = route.meta.title?.trim() ?? ''
  return title === '' ? PRODUCT_NAME : `${title} - ${PRODUCT_NAME}`
}

/**
 * After every navigation: sets `document.title`. After a change of page (not the first load, not a change of the query
 * string or hash alone): announces the new title in the shell's live region and moves focus to the `main` landmark, so a
 * keyboard or screen reader user starts at the new page and not on the menu link they used. A view that has already
 * put focus somewhere inside the page keeps it.
 */
export function installPageTitle(router: Router, doc: Document = document): void {
  router.afterEach((to, from, failure) => {
    if (failure !== undefined) {
      return
    }
    const title = pageTitleOf(to)
    doc.title = title
    if (from === START_LOCATION || to.path === from.path) {
      return
    }
    const before = doc.activeElement
    pageAnnouncement.value = ''
    void nextTick(() => {
      pageAnnouncement.value = title
      const main = doc.querySelector<HTMLElement>('main')
      const active = doc.activeElement
      const viewMovedFocus = main !== null && active !== before && active !== null && active !== doc.body && main.contains(active)
      if (main !== null && !viewMovedFocus) {
        main.focus({ preventScroll: true })
      }
    })
  })
}

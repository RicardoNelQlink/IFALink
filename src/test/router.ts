import { createMemoryHistory, loadRouteLocation, type RouteLocationNormalized, type Router } from 'vue-router'
import { createAppRouter } from '../router'

/**
 * Loads the screens of the given addresses ahead of the test, so that a navigation to them during the test does not
 * wait on a module import. Every route is lazy-loaded, and on a loaded machine the first import of a screen can take
 * longer than any fixed wait; once loaded, the module is shared by every router the test file creates.
 */
export async function preloadRoutes(...paths: string[]): Promise<void> {
  const router = createAppRouter(createMemoryHistory())
  await Promise.all(paths.map((path) => loadRouteLocation(router.resolve(path))))
}

/**
 * The router's next completed navigation. Take it before the action that navigates and await it afterwards, instead of
 * polling the current route: it resolves when the navigation has finished (its lazy screen loaded and the route
 * changed), however long that takes, with the location it arrived at. A navigation that fails (cancelled, aborted or
 * duplicated) is not the one awaited; a redirect is followed to where it lands.
 */
export function nextNavigation(router: Router): Promise<RouteLocationNormalized> {
  return new Promise((resolve) => {
    const remove = router.afterEach((to, _from, failure) => {
      if (failure === undefined) {
        remove()
        resolve(to)
      }
    })
  })
}

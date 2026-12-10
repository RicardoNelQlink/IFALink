import type { NavigationGuardReturn, RouteLocationNormalized, Router } from 'vue-router'
import { safeReturnPath, type AuthService } from '../auth/auth'
import { reportAdminPortalRefusal, TENANT_MANAGE } from '../modules/platform/platformApi'
import { clearReauthentication } from '../session/signOut'
import type { useSessionStore } from '../stores/session'

type SessionStore = ReturnType<typeof useSessionStore>

export interface SessionGuardDependencies {
  auth: AuthService
  session: SessionStore
}

function firstQueryValue(value: unknown): string | null {
  if (Array.isArray(value)) {
    return firstQueryValue(value[0])
  }
  return typeof value === 'string' ? value : null
}

/**
 * Every route except the public ones needs a signed-in tab and the profile from `GET /api/me`.
 * A route with `meta.permission` also needs one of its codes; without it the not-permitted view
 * shows. This only decides what the browser shows: the API checks every request again. A refused Admin
 * Portal screen (`tenant.manage`) is also reported to the API, which audits the attempt (E01-R32).
 */
export function sessionGuard(deps: SessionGuardDependencies) {
  return async (to: RouteLocationNormalized): Promise<NavigationGuardReturn> => {
    if (to.meta.public === true) {
      if (to.name === 'sign-in' && deps.auth.isSignedIn()) {
        return safeReturnPath(firstQueryValue(to.query['returnTo']))
      }
      if (to.meta.bare !== true && deps.auth.isSignedIn()) {
        // A public page in the shell (not found) shows the banner when the tab is signed in.
        await deps.session.ensureLoaded()
      }
      return true
    }

    if (!deps.auth.isSignedIn()) {
      return { name: 'sign-in', query: to.fullPath === '/' ? {} : { returnTo: to.fullPath }, replace: true }
    }

    await deps.session.ensureLoaded()
    if (deps.session.status !== 'ready') {
      if (deps.session.accessRefused) {
        return to.name === 'not-permitted' ? true : { name: 'not-permitted', replace: true }
      }
      // A refusal the client has acted on is already navigating elsewhere; any other failure
      // lets the navigation finish so the application shows the error with a retry.
      return deps.session.error?.handled === true ? false : true
    }
    clearReauthentication()

    const landing = deps.session.takeLanding()
    if (landing !== null && to.path === '/' && landing !== '/') {
      // A landing screen may name a view in its query (the Case/Task dashboard's view=own or view=manager, E11-R06).
      const [path = landing, search] = landing.split('?')
      return search === undefined ? { path, replace: true } : { path, query: Object.fromEntries(new URLSearchParams(search)), replace: true }
    }

    if (!deps.session.hasAnyPermission(to.meta.permission)) {
      if (to.meta.permission?.includes(TENANT_MANAGE) === true) {
        await reportAdminPortalRefusal()
        // Frame 01g: the refusal names the Admin Portal and leads back to IFALink.
        return { name: 'not-permitted', query: { area: 'admin-portal' }, replace: true }
      }
      return { name: 'not-permitted', replace: true }
    }
    return true
  }
}

export function installSessionGuard(router: Router, deps: SessionGuardDependencies): void {
  router.beforeEach(sessionGuard(deps))
}

import type { Router } from 'vue-router'
import type { ApiError, ApiRequest } from '../api/client'
import { ACTIVATION_KEY } from '../auth/activation'
import { RETURN_TO_KEY, type AuthService } from '../auth/auth'
import { clearFormDrafts } from '../stores/formDrafts'
import { useListCacheStore } from '../stores/listCache'
import { endTenantSelection, type useSessionStore } from '../stores/session'

/**
 * Why the user is looking at the sign-in page. Kept in session storage across the sign-out redirect
 * (Entra only returns to the registered address, so it cannot travel in the URL) and read once.
 */
export type SignInNotice = 'idle' | 'signed-out' | 'expired' | 'inactive' | 'suspended' | 'deactivated' | 'unknown' | 'failed'

export const SIGN_IN_NOTICE_KEY = 'ifalink.signInNotice'

/** When the last sign-in after a token refusal started, so a refusal right after it cannot loop. */
export const REAUTHENTICATION_KEY = 'ifalink.reauthenticatedAt'

const REAUTHENTICATION_WINDOW_MS = 2 * 60 * 1000

const NOTICES: readonly SignInNotice[] = ['idle', 'signed-out', 'expired', 'inactive', 'suspended', 'deactivated', 'unknown', 'failed']

/**
 * Forgets the sign-in state this tab keeps between redirects: a pending activation, the page to
 * return to and the reauthentication loop guard. Called on every sign-out and when an activation
 * has reached its final outcome.
 */
export function clearSignInState(storage: Storage = window.sessionStorage): void {
  for (const key of [ACTIVATION_KEY, RETURN_TO_KEY, REAUTHENTICATION_KEY]) {
    try {
      storage.removeItem(key)
    } catch {
      // Nothing to clear.
    }
  }
}

export function rememberNotice(notice: SignInNotice, storage: Storage = window.sessionStorage): void {
  try {
    storage.setItem(SIGN_IN_NOTICE_KEY, notice)
  } catch {
    // Without storage the sign-in page shows no notice.
  }
}

export function takeNotice(storage: Storage = window.sessionStorage): SignInNotice | null {
  try {
    const value = storage.getItem(SIGN_IN_NOTICE_KEY)
    storage.removeItem(SIGN_IN_NOTICE_KEY)
    return NOTICES.find((notice) => notice === value) ?? null
  } catch {
    return null
  }
}

type SessionStore = ReturnType<typeof useSessionStore>

export interface SessionActions {
  /** Signs out of Entra and every tab: the account menu and the idle timeout. */
  signOut(notice: 'idle' | 'signed-out'): Promise<void>
  /** Ends the session in this tab only and shows the sign-in page with the notice. */
  endLocally(notice: SignInNotice): Promise<void>
  /** The API client's refusal handler (401 and 403). */
  onRefusal(error: ApiError, request: ApiRequest): Promise<void>
}

export interface SessionActionDependencies {
  auth: AuthService
  router: Router
  session: SessionStore
  /** Tells the other tabs (the idle monitor's channel). */
  announceSignOut: (reason: 'idle' | 'signed-out') => void
  /** The path to return to after a new sign-in: the navigation in progress, else the current route. */
  currentPath: () => string
  storage?: Storage
  now?: () => number
}

export function createSessionActions(deps: SessionActionDependencies): SessionActions {
  const storage = deps.storage ?? window.sessionStorage
  const now = deps.now ?? (() => Date.now())

  async function endLocally(notice: SignInNotice): Promise<void> {
    deps.session.clear()
    clearSignInState(storage)
    await deps.auth.forget()
    rememberNotice(notice, storage)
    await deps.router.replace({ name: 'sign-in' })
  }

  async function signOut(notice: 'idle' | 'signed-out'): Promise<void> {
    if (deps.session.crossTenant !== null) {
      // ADR-0037: signing out ends a Super User's view of a tenant. Best effort: it expires within the hour regardless.
      try {
        await endTenantSelection('SignedOut')
      } catch {
        // The sign-out goes ahead.
      }
    }
    deps.announceSignOut(notice)
    deps.session.clear()
    clearSignInState(storage)
    rememberNotice(notice, storage)
    await deps.auth.signOut()
  }

  function recentlyReauthenticated(): boolean {
    try {
      const at = Number(storage.getItem(REAUTHENTICATION_KEY))
      return Number.isFinite(at) && at > 0 && now() - at < REAUTHENTICATION_WINDOW_MS
    } catch {
      return false
    }
  }

  /**
   * Signs in again once. A second refusal within the window (a token the API keeps refusing, a
   * token without `auth_time`, a skewed clock) ends the session with the notice instead of
   * redirecting again, so the browser can never loop between the API and Entra.
   */
  async function reauthenticate(error: ApiError, prompt: 'login' | undefined, notice: SignInNotice): Promise<void> {
    error.handled = true
    // ADR-0064: the session is sent to sign in again (session.expired among others) without clearing the session store.
    useListCacheStore().clear()
    // ADR-0067: the session has expired, so every unsaved form draft goes with it.
    clearFormDrafts()
    if (recentlyReauthenticated()) {
      await endLocally(notice)
      return
    }
    try {
      storage.setItem(REAUTHENTICATION_KEY, String(now()))
    } catch {
      // Without storage the loop guard cannot work; end the session instead of risking a loop.
      await endLocally(notice)
      return
    }
    await deps.auth.signIn({ returnTo: deps.currentPath(), ...(prompt === undefined ? {} : { prompt }) })
  }

  async function onRefusal(error: ApiError, request: ApiRequest): Promise<void> {
    switch (error.code) {
      case 'session.expired':
        // E01-R30: the 12-hour limit from auth_time. A silent renewal keeps auth_time, so ask again.
        await reauthenticate(error, 'login', 'expired')
        return
      case 'identity.unknown':
        error.handled = true
        await endLocally('unknown')
        return
      case 'user.inactive':
        error.handled = true
        await endLocally('inactive')
        return
      case 'tenant.suspended':
        error.handled = true
        await endLocally('suspended')
        return
      case 'tenant.deactivated':
        // E01-R05, E01-R33: refused like a suspended tenant, with its own notice.
        error.handled = true
        await endLocally('deactivated')
        return
      default:
        break
    }
    if (error.status === 401) {
      await reauthenticate(error, undefined, 'failed')
      return
    }
    // 403 for a permission: a screen that could not load shows the not-permitted view; a refused
    // action stays on its screen, which shows the message.
    // The profile requests are left to the session store, which tries the platform profile after a refusal, and to
    // the guard, which reports a refused Admin Portal screen through the platform profile (E01-R32).
    // A read that asked for `refusal: 'inline'` (a secondary read: the assignee pickers, a choice that is disabled
    // without its permission) is left to its caller, which shows the refusal where it was made.
    if (request.method === 'GET' && request.path !== '/api/me' && request.path !== '/api/platform/me' && request.refusal !== 'inline') {
      error.handled = true
      await deps.router.replace({ name: 'not-permitted' })
    }
  }

  return { signOut, endLocally, onRefusal }
}

/** Clears the loop guard once the profile has loaded with a new token. */
export function clearReauthentication(storage: Storage = window.sessionStorage): void {
  try {
    storage.removeItem(REAUTHENTICATION_KEY)
  } catch {
    // Nothing to clear.
  }
}

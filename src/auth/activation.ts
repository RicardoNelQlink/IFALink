/**
 * The invitation link (E01-R14, E01-R15) is `/activate#token=...`: the token is in the fragment,
 * which browsers never send to a server. It is taken out of the address at once (so it stays out
 * of history and of the sign-in redirect), held in this tab's session storage while the user signs
 * in through Entra, posted in the body of `POST /api/activation`, and removed as soon as the API
 * has decided. It is never logged.
 */

export const ACTIVATION_KEY = 'ifalink.activation'

export const ACTIVATION_PATH = '/activate'

export interface PendingActivation {
  token: string
  /** True once the user chose to continue: after the sign-in returns, activation proceeds. */
  confirmed: boolean
}

/** Tokens are opaque URL-safe text; anything else is ignored. */
const TOKEN = /^[A-Za-z0-9_-]{16,512}$/

export function readPendingActivation(storage: Storage = window.sessionStorage): PendingActivation | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(ACTIVATION_KEY) ?? 'null')
    if (typeof value !== 'object' || value === null) {
      return null
    }
    const record = value as Record<string, unknown>
    const token = record['token']
    return typeof token === 'string' && TOKEN.test(token) ? { token, confirmed: record['confirmed'] === true } : null
  } catch {
    return null
  }
}

export function writePendingActivation(activation: PendingActivation, storage: Storage = window.sessionStorage): void {
  try {
    storage.setItem(ACTIVATION_KEY, JSON.stringify(activation))
  } catch {
    // Without storage the link cannot survive the sign-in; the page says so.
  }
}

export function clearPendingActivation(storage: Storage = window.sessionStorage): void {
  try {
    storage.removeItem(ACTIVATION_KEY)
  } catch {
    // Nothing to clear.
  }
}

/**
 * On the activation page, moves a token from the fragment into session storage and removes the
 * fragment from the address. A new link replaces any earlier pending one. Returns true when a
 * token was taken.
 */
export function captureActivationToken(location: Location = window.location, history: History = window.history, storage: Storage = window.sessionStorage): boolean {
  if (location.pathname !== ACTIVATION_PATH || location.hash === '') {
    return false
  }
  const token = new URLSearchParams(location.hash.slice(1)).get('token')
  history.replaceState(history.state, '', `${location.pathname}${location.search}`)
  if (token === null || !TOKEN.test(token)) {
    return false
  }
  writePendingActivation({ token, confirmed: false }, storage)
  return true
}

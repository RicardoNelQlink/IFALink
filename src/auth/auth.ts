import {
  BrowserCacheLocation,
  InteractionRequiredAuthError,
  PublicClientApplication,
  type AccountInfo,
  type Configuration,
  type IPublicClientApplication,
} from '@azure/msal-browser'
import type { AuthConfig } from './config'

/**
 * Sign-in through Microsoft Entra External ID (E01-R09, ADR-0005): MSAL for the browser, the
 * authorisation code flow with PKCE, full-page redirects. The MSAL cache lives in session storage,
 * so it ends with the tab and never reaches local storage. Tokens are only ever handed to the API
 * client; nothing here writes them anywhere else or logs them.
 */

/** Where the application goes after a sign-in redirect returns; kept for the tab only. */
export const RETURN_TO_KEY = 'ifalink.returnTo'

export type SignInPrompt = 'login' | 'select_account'

export interface SignInRequest {
  /** The in-application path to open after sign-in. */
  returnTo?: string
  /**
   * `login` forces the user to authenticate again, which gives a new `auth_time` (a silent renewal
   * keeps the old one, so an expired session cannot be renewed silently). `select_account` lets the
   * user choose another account.
   */
  prompt?: SignInPrompt
}

export interface SignedInAccount {
  name: string | null
  username: string | null
}

export interface AuthService {
  /** True when this tab holds a signed-in account. */
  isSignedIn(): boolean
  account(): SignedInAccount | null
  /** Starts the sign-in redirect; the page navigates away. */
  signIn(request?: SignInRequest): Promise<void>
  /**
   * An access token for the API, renewed silently when needed. When renewal needs the user, a
   * sign-in redirect starts and the promise rejects with {@link SignInRedirectError}.
   */
  acquireToken(): Promise<string>
  /** Ends the Entra session and this tab's cache, then returns to the sign-in page. */
  signOut(): Promise<void>
  /** Clears this tab's cache without contacting Entra (another tab has signed out). */
  forget(): Promise<void>
}

/** No account is signed in in this tab. */
export class SignInRequiredError extends Error {
  constructor() {
    super('Sign in to continue.')
    this.name = 'SignInRequiredError'
  }
}

/** A sign-in redirect has started; the page is navigating away. */
export class SignInRedirectError extends Error {
  constructor() {
    super('Signing in again.')
    this.name = 'SignInRedirectError'
  }
}

export type RedirectOutcome =
  | { kind: 'none' }
  | { kind: 'signed-in'; returnTo: string }
  | { kind: 'failed' }

/** The part of MSAL the application uses; tests provide a fake of exactly this. */
export type MsalClient = Pick<
  IPublicClientApplication,
  | 'initialize'
  | 'handleRedirectPromise'
  | 'getAllAccounts'
  | 'getActiveAccount'
  | 'setActiveAccount'
  | 'loginRedirect'
  | 'acquireTokenSilent'
  | 'acquireTokenRedirect'
  | 'logoutRedirect'
  | 'clearCache'
>

/** Paths that must never be the destination after sign-in. */
const PUBLIC_ENTRY_PATHS = ['/sign-in', '/signed-in']

/** Control characters, which browsers strip or reinterpret inside addresses. */
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/

/**
 * A path inside this application, or `/` when the value is anything else. The value must be a
 * path with a single leading `/`, contain no backslash or control character, and resolve to this
 * site's origin, so a crafted value (`//host`, `/\\host`, `/\t/host`, `javascript:`) cannot send
 * the user to another site. The sign-in pages themselves are never a destination.
 */
export function safeReturnPath(value: string | null | undefined, origin: string = window.location.origin): string {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    CONTROL_CHARACTER.test(value)
  ) {
    return '/'
  }
  let url: URL
  try {
    url = new URL(value, origin)
  } catch {
    return '/'
  }
  if (url.origin !== origin || !url.pathname.startsWith('/') || url.pathname.startsWith('//')) {
    return '/'
  }
  return PUBLIC_ENTRY_PATHS.includes(url.pathname) ? '/' : `${url.pathname}${url.search}${url.hash}`
}

function readReturnTo(storage: Storage): string {
  try {
    const value = storage.getItem(RETURN_TO_KEY)
    storage.removeItem(RETURN_TO_KEY)
    return safeReturnPath(value)
  } catch {
    return '/'
  }
}

function writeReturnTo(storage: Storage, value: string | undefined): void {
  try {
    storage.setItem(RETURN_TO_KEY, safeReturnPath(value ?? '/'))
  } catch {
    // Without storage the user simply lands on the home page after signing in.
  }
}

export function msalConfiguration(config: AuthConfig): Configuration {
  return {
    auth: {
      clientId: config.clientId,
      authority: config.authority,
      knownAuthorities: config.knownAuthorities,
      redirectUri: config.redirectUri,
      postLogoutRedirectUri: config.postLogoutRedirectUri,
    },
    cache: { cacheLocation: BrowserCacheLocation.SessionStorage },
  }
}

class MsalAuth implements AuthService {
  constructor(
    private readonly client: MsalClient,
    private readonly config: AuthConfig,
    private readonly storage: Storage,
  ) {}

  private get scopes(): string[] {
    return [this.config.apiScope]
  }

  isSignedIn(): boolean {
    return this.client.getActiveAccount() !== null
  }

  account(): SignedInAccount | null {
    const account = this.client.getActiveAccount()
    return account === null ? null : { name: account.name ?? null, username: account.username || null }
  }

  async signIn(request: SignInRequest = {}): Promise<void> {
    writeReturnTo(this.storage, request.returnTo)
    const account = this.client.getActiveAccount()
    await this.client.loginRedirect({
      scopes: this.scopes,
      ...(request.prompt === undefined ? {} : { prompt: request.prompt }),
      ...(request.prompt === 'login' && account?.username ? { loginHint: account.username } : {}),
    })
  }

  async acquireToken(): Promise<string> {
    const account = this.client.getActiveAccount()
    if (account === null) {
      throw new SignInRequiredError()
    }
    try {
      const result = await this.client.acquireTokenSilent({ scopes: this.scopes, account })
      return result.accessToken
    } catch (error) {
      if (error instanceof InteractionRequiredAuthError) {
        writeReturnTo(this.storage, currentPath())
        await this.client.acquireTokenRedirect({ scopes: this.scopes, account })
        throw new SignInRedirectError()
      }
      throw error
    }
  }

  async signOut(): Promise<void> {
    const account = this.client.getActiveAccount()
    await this.client.logoutRedirect({
      ...(account === null ? {} : { account }),
      postLogoutRedirectUri: this.config.postLogoutRedirectUri,
    })
  }

  async forget(): Promise<void> {
    await this.client.clearCache()
    this.client.setActiveAccount(null)
  }
}

function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`
}

function pickAccount(client: MsalClient, fromRedirect: AccountInfo | null): AccountInfo | null {
  if (fromRedirect !== null) {
    return fromRedirect
  }
  const active = client.getActiveAccount()
  if (active !== null) {
    return active
  }
  // One account per tab: with several (which this application never creates) none is chosen.
  const all = client.getAllAccounts()
  return all.length === 1 ? (all[0] ?? null) : null
}

/**
 * Initialises MSAL and completes a sign-in redirect if this page load is its return. Called once,
 * before the router starts, so the first navigation already knows whether the tab is signed in.
 */
export async function startAuth(
  config: AuthConfig,
  client: MsalClient = new PublicClientApplication(msalConfiguration(config)),
  storage: Storage = window.sessionStorage,
): Promise<{ auth: AuthService; outcome: RedirectOutcome }> {
  await client.initialize()
  const auth = new MsalAuth(client, config, storage)
  let outcome: RedirectOutcome = { kind: 'none' }
  try {
    const result = await client.handleRedirectPromise({ navigateToLoginRequestUrl: false })
    if (result !== null) {
      outcome = { kind: 'signed-in', returnTo: readReturnTo(storage) }
    }
    client.setActiveAccount(pickAccount(client, result?.account ?? null))
  } catch {
    // A cancelled or refused sign-in. The details stay with MSAL: they are not shown or logged.
    client.setActiveAccount(null)
    outcome = { kind: 'failed' }
  }
  return { auth, outcome }
}

let current: AuthService | null = null

export function setAuth(auth: AuthService | null): void {
  current = auth
}

/** The application's auth service; set once at start-up (and by tests). */
export function useAuth(): AuthService {
  if (current === null) {
    throw new Error('Sign-in is not configured.')
  }
  return current
}

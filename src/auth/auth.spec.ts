import { InteractionRequiredAuthError, type AccountInfo, type AuthenticationResult } from '@azure/msal-browser'
import { describe, expect, it, vi } from 'vitest'
import {
  msalConfiguration,
  RETURN_TO_KEY,
  safeReturnPath,
  SignInRedirectError,
  SignInRequiredError,
  startAuth,
  type MsalClient,
} from './auth'
import type { AuthConfig } from './config'

const config: AuthConfig = {
  authority: 'https://login.example.test/00000000-0000-4000-8000-0000000000aa/',
  knownAuthorities: ['login.example.test'],
  clientId: '00000000-0000-4000-8000-0000000000c1',
  apiScope: 'api://00000000-0000-4000-8000-0000000000c2/access',
  apiBaseUrl: '',
  redirectUri: 'https://admin.example.test/signed-in',
  postLogoutRedirectUri: 'https://admin.example.test/sign-in',
  idleTimeoutSeconds: 1800,
  idleWarningSeconds: 120,
}

const account = { homeAccountId: 'fake.home', username: 'ada.example@example.org', name: 'Ada Example' } as AccountInfo

function fakeMsal(overrides: Partial<MsalClient> = {}): MsalClient {
  let active: AccountInfo | null = null
  return {
    initialize: vi.fn(() => Promise.resolve()),
    handleRedirectPromise: vi.fn(() => Promise.resolve(null)),
    getAllAccounts: vi.fn(() => []),
    getActiveAccount: vi.fn(() => active),
    setActiveAccount: vi.fn((value: AccountInfo | null) => {
      active = value
    }),
    loginRedirect: vi.fn(() => Promise.resolve()),
    acquireTokenSilent: vi.fn(() => Promise.resolve({ accessToken: 'fake-access-token' } as AuthenticationResult)),
    acquireTokenRedirect: vi.fn(() => Promise.resolve()),
    logoutRedirect: vi.fn(() => Promise.resolve()),
    clearCache: vi.fn(() => Promise.resolve()),
    ...overrides,
  }
}

describe('auth', () => {
  it('Configuration_CacheIsSessionStorageNeverLocalStorage', () => {
    const configuration = msalConfiguration(config)

    expect(configuration.cache?.cacheLocation).toBe('sessionStorage')
    expect(configuration.auth.redirectUri).toBe(config.redirectUri)
    expect(configuration.auth.knownAuthorities).toEqual(['login.example.test'])
  })

  it.each([
    ['/cases?status=open', '/cases?status=open'],
    ['/cases/42#notes', '/cases/42#notes'],
    ['https://elsewhere.example.test/', '/'],
    ['//elsewhere.example.test/', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
    ['/\t/evil.example', '/'],
    ['/\n/evil.example', '/'],
    ['/cases\u0000', '/'],
    ['/cases\u007f', '/'],
    ['javascript:alert(1)', '/'],
    ['/javascript:alert(1)', '/javascript:alert(1)'],
    ['cases', '/'],
    ['/sign-in?returnTo=/cases', '/'],
    ['/signed-in', '/'],
    [null, '/'],
  ])('SafeReturnPath_%j_Gives%s', (value, expected) => {
    expect(safeReturnPath(value, 'https://admin.example.test')).toBe(expected)
  })

  it('Start_NoRedirectAndNoAccount_IsSignedOut', async () => {
    const client = fakeMsal()

    const { auth, outcome } = await startAuth(config, client, window.sessionStorage)

    expect(client.initialize).toHaveBeenCalled()
    expect(client.handleRedirectPromise).toHaveBeenCalledWith({ navigateToLoginRequestUrl: false })
    expect(outcome).toEqual({ kind: 'none' })
    expect(auth.isSignedIn()).toBe(false)
  })

  it('Start_RedirectReturned_SetsAccountAndGivesStoredReturnPath', async () => {
    window.sessionStorage.setItem(RETURN_TO_KEY, '/policies')
    const client = fakeMsal({ handleRedirectPromise: vi.fn(() => Promise.resolve({ account } as AuthenticationResult)) })

    const { auth, outcome } = await startAuth(config, client, window.sessionStorage)

    expect(outcome).toEqual({ kind: 'signed-in', returnTo: '/policies' })
    expect(auth.account()).toEqual({ name: 'Ada Example', username: 'ada.example@example.org' })
    expect(window.sessionStorage.getItem(RETURN_TO_KEY)).toBeNull()
  })

  it('Start_RedirectFailed_IsSignedOutWithFailedOutcome', async () => {
    const client = fakeMsal({ handleRedirectPromise: vi.fn(() => Promise.reject(new Error('access_denied'))) })

    const { auth, outcome } = await startAuth(config, client, window.sessionStorage)

    expect(outcome).toEqual({ kind: 'failed' })
    expect(auth.isSignedIn()).toBe(false)
  })

  it('Start_OneCachedAccount_IsSignedIn', async () => {
    const client = fakeMsal({ getAllAccounts: vi.fn(() => [account]) })

    const { auth } = await startAuth(config, client, window.sessionStorage)

    expect(auth.isSignedIn()).toBe(true)
  })

  it('SignIn_RequestsApiScopeAndStoresSafeReturnPath', async () => {
    const client = fakeMsal()
    const { auth } = await startAuth(config, client, window.sessionStorage)

    await auth.signIn({ returnTo: 'https://elsewhere.example.test/' })

    expect(client.loginRedirect).toHaveBeenCalledWith({ scopes: [config.apiScope] })
    expect(window.sessionStorage.getItem(RETURN_TO_KEY)).toBe('/')
  })

  it('SignIn_PromptLogin_PassesPromptAndAccountHint', async () => {
    const client = fakeMsal({ getAllAccounts: vi.fn(() => [account]) })
    const { auth } = await startAuth(config, client, window.sessionStorage)

    await auth.signIn({ returnTo: '/cases', prompt: 'login' })

    expect(client.loginRedirect).toHaveBeenCalledWith({
      scopes: [config.apiScope],
      prompt: 'login',
      loginHint: 'ada.example@example.org',
    })
  })

  it('AcquireToken_Silent_ReturnsAccessToken', async () => {
    const client = fakeMsal({ getAllAccounts: vi.fn(() => [account]) })
    const { auth } = await startAuth(config, client, window.sessionStorage)

    await expect(auth.acquireToken()).resolves.toBe('fake-access-token')
    expect(client.acquireTokenSilent).toHaveBeenCalledWith({ scopes: [config.apiScope], account })
  })

  it('AcquireToken_NoAccount_RejectsWithSignInRequired', async () => {
    const { auth } = await startAuth(config, fakeMsal(), window.sessionStorage)

    await expect(auth.acquireToken()).rejects.toBeInstanceOf(SignInRequiredError)
  })

  it('AcquireToken_InteractionRequired_RedirectsAndRejects', async () => {
    const client = fakeMsal({
      getAllAccounts: vi.fn(() => [account]),
      acquireTokenSilent: vi.fn(() => Promise.reject(new InteractionRequiredAuthError('login_required', 'fake-correlation'))),
    })
    const { auth } = await startAuth(config, client, window.sessionStorage)

    await expect(auth.acquireToken()).rejects.toBeInstanceOf(SignInRedirectError)
    expect(client.acquireTokenRedirect).toHaveBeenCalledWith({ scopes: [config.apiScope], account })
  })

  it('AcquireToken_OtherFailure_IsRethrownWithoutRedirect', async () => {
    const failure = new Error('network')
    const client = fakeMsal({ getAllAccounts: vi.fn(() => [account]), acquireTokenSilent: vi.fn(() => Promise.reject(failure)) })
    const { auth } = await startAuth(config, client, window.sessionStorage)

    await expect(auth.acquireToken()).rejects.toBe(failure)
    expect(client.acquireTokenRedirect).not.toHaveBeenCalled()
  })

  it('SignOut_LogsOutAccountAndReturnsToSignInPage', async () => {
    const client = fakeMsal({ getAllAccounts: vi.fn(() => [account]) })
    const { auth } = await startAuth(config, client, window.sessionStorage)

    await auth.signOut()

    expect(client.logoutRedirect).toHaveBeenCalledWith({ account, postLogoutRedirectUri: config.postLogoutRedirectUri })
  })

  it('Forget_ClearsCacheAndAccountWithoutContactingEntra', async () => {
    const client = fakeMsal({ getAllAccounts: vi.fn(() => [account]) })
    const { auth } = await startAuth(config, client, window.sessionStorage)

    await auth.forget()

    expect(client.clearCache).toHaveBeenCalled()
    expect(client.logoutRedirect).not.toHaveBeenCalled()
    expect(auth.isSignedIn()).toBe(false)
  })

  it('Tokens_AreNeverWrittenToLocalStorage', async () => {
    const client = fakeMsal({ getAllAccounts: vi.fn(() => [account]) })
    const { auth } = await startAuth(config, client, window.sessionStorage)

    await auth.acquireToken()
    await auth.signIn({ returnTo: '/cases' })

    expect(window.localStorage.length).toBe(0)
  })
})

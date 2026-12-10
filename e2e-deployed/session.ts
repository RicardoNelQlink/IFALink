/**
 * The saved session of a test account, and calls to the API from inside the signed-in page.
 *
 * MSAL keeps its tokens in sessionStorage (src/auth/auth.ts), which Playwright's storage state does not hold, so the login
 * step saves sessionStorage beside the storage state and each test puts it back before the application starts. The saved
 * files hold the account's tokens and the identity provider's session cookies: they are written only under the state folder
 * (IFALINK_SMOKE_STATE_DIR, default .smoke-auth/, ignored by Git) and must never be committed or shared.
 *
 * API calls are made by the page itself, with the application's own access token, from the web application's origin: they
 * cross the same CORS policy, Cloudflare and origin lock as the application's calls do.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { expect, type BrowserContext, type Page } from '@playwright/test'
import { statePath, type SmokeAccount } from './environment'

interface SavedSession {
  storageState: Awaited<ReturnType<BrowserContext['storageState']>>
  sessionStorage: Record<string, string>
}

export function hasSession(account: SmokeAccount): boolean {
  return existsSync(statePath(account))
}

export async function saveSession(page: Page, account: SmokeAccount): Promise<string> {
  const path = statePath(account)
  const saved: SavedSession = {
    storageState: await page.context().storageState(),
    sessionStorage: await page.evaluate(() => {
      const copy: Record<string, string> = {}
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i)
        if (key !== null) {
          copy[key] = window.sessionStorage.getItem(key) ?? ''
        }
      }
      return copy
    }),
  }
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  writeFileSync(path, JSON.stringify(saved), { mode: 0o600 })
  return path
}

function readSession(account: SmokeAccount): SavedSession {
  return JSON.parse(readFileSync(statePath(account), 'utf8')) as SavedSession
}

/** The storage state (cookies and local storage) of the account, for a new browser context. */
export function storageStateOf(account: SmokeAccount): SavedSession['storageState'] {
  return readSession(account).storageState
}

/** Puts the account's sessionStorage back on the application's origin before any of its scripts run. */
export async function restoreSessionStorage(context: BrowserContext, account: SmokeAccount, origin: string): Promise<void> {
  const saved = readSession(account).sessionStorage
  await context.addInitScript(
    ({ entries, appOrigin }) => {
      if (window.location.origin !== appOrigin || window.sessionStorage.length > 0) {
        return
      }
      for (const [key, item] of Object.entries(entries)) {
        window.sessionStorage.setItem(key, item)
      }
    },
    { entries: saved, appOrigin: origin },
  )
}

/** Opens the application and waits until it has read the signed-in user (GET /api/me answered 200). */
export async function openSignedIn(page: Page, path = '/'): Promise<void> {
  const me = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/me' && response.request().method() === 'GET')
  await page.goto(path)
  const response = await me
  expect(response.status(), 'GET /api/me after sign-in').toBe(200)
}

export interface ApiAnswer {
  status: number
  contentType: string | null
  contentDisposition: string | null
  correlationId: string | null
  body: unknown
  size: number
}

/**
 * Calls the API from the page with the application's access token. Content-Disposition and X-Correlation-Id are read as the
 * browser exposes them cross-origin (IFA-006): null when the ingress does not expose them.
 */
export async function callApi(page: Page, method: string, path: string, body?: unknown): Promise<ApiAnswer> {
  return page.evaluate(
    async ({ requestMethod, requestPath, requestBody }) => {
      // apiBaseUrl is empty when the API is on the web's own origin (docker/runtime-config.sh, "same-origin").
      const config = (await (await fetch('/config.json')).json()) as { apiBaseUrl?: string; apiScope: string }
      const scope = config.apiScope.toLowerCase()
      let token: string | null = null
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const key = window.sessionStorage.key(i) ?? ''
        if (!key.toLowerCase().includes('accesstoken')) {
          continue
        }
        try {
          const entry = JSON.parse(window.sessionStorage.getItem(key) ?? '{}') as { credentialType?: string; secret?: string; target?: string; expiresOn?: string }
          const fresh = entry.expiresOn === undefined || Number(entry.expiresOn) * 1000 > Date.now()
          if (entry.credentialType === 'AccessToken' && entry.secret !== undefined && fresh && (entry.target ?? '').toLowerCase().includes(scope)) {
            token = entry.secret
          }
        } catch {
          // Not an MSAL entry.
        }
      }
      if (token === null) {
        throw new Error('No access token for the API in the session: sign in again with the login step.')
      }
      const response = await fetch(`${config.apiBaseUrl ?? ''}${requestPath}`, {
        method: requestMethod,
        headers: { Authorization: `Bearer ${token}`, ...(requestBody === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: requestBody === undefined ? undefined : JSON.stringify(requestBody),
      })
      const contentType = response.headers.get('Content-Type')
      const bytes = await response.arrayBuffer()
      let parsed: unknown = null
      if (contentType?.includes('json') === true && bytes.byteLength > 0) {
        parsed = JSON.parse(new TextDecoder().decode(bytes))
      }
      return {
        status: response.status,
        contentType,
        contentDisposition: response.headers.get('Content-Disposition'),
        correlationId: response.headers.get('X-Correlation-Id'),
        body: parsed,
        size: bytes.byteLength,
      }
    },
    { requestMethod: method, requestPath: path, requestBody: body },
  )
}

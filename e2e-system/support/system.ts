import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, request, type APIRequestContext, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test'

/**
 * The end-to-end system tests (e2e-test-plan.md in the meta repository) run the production build of the web application against
 * the real API in its test host (IFALink-Api, tests/Support/E2eHost). Nothing the application does is mocked. The one stand-in is
 * the identity provider: the browser's sign-in redirect is answered here, and the access token it receives is a real signed token
 * from the host's test issuer, which the API validates with its production token validation (plan, section 3.2).
 */

export const API_URL = process.env['E2E_API_URL'] ?? 'http://localhost:5180'
export const CONTROL_URL = process.env['E2E_CONTROL_URL'] ?? 'http://127.0.0.1:5181'
export const WEB_URL = process.env['E2E_WEB_URL'] ?? 'http://localhost:4174'

const AUTHORITY_HOST = 'login.e2e.example.test'
const DIRECTORY = '7a1d3c52-0000-4000-8000-00000000a001'
const AUTHORITY = `https://${AUTHORITY_HOST}/${DIRECTORY}/`
const WEB_CLIENT_ID = '7a1d3c52-0000-4000-8000-00000000c0ee'
const API_SCOPE = 'api://7a1d3c52-0000-4000-8000-00000000c001/access_as_user'

/** A test user: the identity the test issuer puts in its token (plan, section 5.2). */
export interface Persona {
  key: string
  objectId: string
  email: string
  displayName: string
}

export const PLATFORM_SUPPORT: Persona = {
  key: 'platform-support',
  objectId: 'e2e00000-0000-4000-8000-000000000001',
  email: 'e2e.platform.support@example.test',
  displayName: 'E2E Platform Support',
}

/** A persona with a fixed object identifier, so the runs compare (plan, section 5.1). */
export function persona(key: string, index: number, displayName: string): Persona {
  return {
    key,
    objectId: `e2e00000-0000-4000-8000-${(0xa00 + index).toString(16).padStart(12, '0')}`,
    email: `${key}.e2e@example.test`,
    displayName,
  }
}

export type TokenVariant = 'expired' | 'untrusted-key' | 'unsigned' | 'wrong-audience' | 'no-scope'

/** A signed access token for the persona from the host's test issuer. */
export async function tokenFor(who: Persona, variant?: TokenVariant): Promise<string> {
  const control = await request.newContext()
  try {
    const response = await control.post(`${CONTROL_URL}/token`, { data: { objectId: who.objectId, email: who.email, variant: variant ?? null } })
    expect(response.ok(), 'the test issuer answers').toBe(true)
    return ((await response.json()) as { accessToken: string }).accessToken
  } finally {
    await control.dispose()
  }
}

/** An API client signed in as the persona, for arranging data and for the API-level negative cases. */
export async function apiAs(who: Persona | null, variant?: TokenVariant): Promise<APIRequestContext> {
  const headers: Record<string, string> = {}
  if (who !== null) {
    headers['Authorization'] = `Bearer ${await tokenFor(who, variant)}`
  }
  return request.newContext({ baseURL: API_URL, extraHTTPHeaders: headers })
}

/** Asks the host to run the worker's scan step now (an upload is recorded as clean, plan section 3.3). */
export async function runScans(): Promise<void> {
  const control = await request.newContext()
  try {
    expect((await control.post(`${CONTROL_URL}/worker/scan`)).ok()).toBe(true)
  } finally {
    await control.dispose()
  }
}

/** Asks the host to refresh every tenant's reporting tables now. */
export async function refreshReporting(): Promise<void> {
  const control = await request.newContext({ timeout: 120_000 })
  try {
    expect((await control.post(`${CONTROL_URL}/worker/reporting-refresh`)).ok()).toBe(true)
  } finally {
    await control.dispose()
  }
}

function base64Url(value: string): string {
  return Buffer.from(value).toString('base64url')
}

function idToken(who: Persona, nonce: string): string {
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'none', typ: 'JWT' }))
  const payload = base64Url(
    JSON.stringify({
      aud: WEB_CLIENT_ID,
      iss: `https://${AUTHORITY_HOST}/${DIRECTORY}/v2.0`,
      iat: now,
      nbf: now,
      exp: now + 3600,
      auth_time: now,
      nonce,
      oid: who.objectId,
      sub: who.objectId,
      tid: DIRECTORY,
      name: who.displayName,
      preferred_username: who.email,
      ver: '2.0',
    }),
  )
  return `${header}.${payload}.`
}

function clientInfo(who: Persona): string {
  return base64Url(JSON.stringify({ uid: who.objectId, utid: DIRECTORY }))
}

async function answerAuthority(route: Route, who: Persona): Promise<void> {
  const url = new URL(route.request().url())
  const path = url.pathname
  const base = `https://${AUTHORITY_HOST}/${DIRECTORY}`
  if (path.endsWith('/.well-known/openid-configuration')) {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        issuer: `${base}/v2.0`,
        authorization_endpoint: `${base}/oauth2/v2.0/authorize`,
        token_endpoint: `${base}/oauth2/v2.0/token`,
        end_session_endpoint: `${base}/oauth2/v2.0/logout`,
        jwks_uri: `${base}/discovery/v2.0/keys`,
        response_modes_supported: ['query', 'fragment', 'form_post'],
        scopes_supported: ['openid', 'profile', 'offline_access'],
      }),
    })
    return
  }
  if (path.endsWith('/oauth2/v2.0/authorize')) {
    const redirect = url.searchParams.get('redirect_uri') ?? ''
    const state = url.searchParams.get('state') ?? ''
    const nonce = url.searchParams.get('nonce') ?? ''
    const code = base64Url(JSON.stringify({ nonce }))
    await route.fulfill({ status: 302, headers: { location: `${redirect}#code=${code}&state=${encodeURIComponent(state)}&client_info=${clientInfo(who)}` } })
    return
  }
  if (path.endsWith('/oauth2/v2.0/token')) {
    const form = new URLSearchParams(route.request().postData() ?? '')
    const code = form.get('code')
    const nonce = code === null ? '' : (JSON.parse(Buffer.from(code, 'base64url').toString()) as { nonce: string }).nonce
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        token_type: 'Bearer',
        scope: `${API_SCOPE} openid profile offline_access`,
        expires_in: 3600,
        ext_expires_in: 3600,
        access_token: await tokenFor(who),
        refresh_token: 'e2e-refresh-token-not-a-real-token',
        id_token: idToken(who, nonce),
        client_info: clientInfo(who),
      }),
    })
    return
  }
  if (path.endsWith('/oauth2/v2.0/logout')) {
    await route.fulfill({ status: 302, headers: { location: url.searchParams.get('post_logout_redirect_uri') ?? '/' } })
    return
  }
  await route.fulfill({ status: 404, body: '' })
}

/** A browser context whose sign-in returns the persona's token. Nothing else is intercepted: every API call reaches the API. */
export async function contextFor(browser: Browser, who: Persona): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL: WEB_URL, viewport: { width: 1440, height: 900 }, timezoneId: 'Africa/Johannesburg', locale: 'en-ZA' })
  await context.route('**/config.json', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ authority: AUTHORITY, clientId: WEB_CLIENT_ID, apiScope: API_SCOPE }) }),
  )
  await context.route(`https://${AUTHORITY_HOST}/**`, (route) => answerAuthority(route, who))
  await context.route('https://login.microsoftonline.com/**', (route) => route.abort())
  return context
}

/** Opens the application as the persona and signs in through the sign-in page; returns the page on the landing screen. */
export async function signIn(browser: Browser, who: Persona, path = '/'): Promise<Page> {
  const context = await contextFor(browser, who)
  const page = await context.newPage()
  await page.goto(path)
  await expect(page).toHaveURL(/\/sign-in/)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).not.toHaveURL(/\/sign-in/)
  return page
}

/** Asks the host to run every tenant's nightly reporting run now, as the worker does at night: the refresh, then the reconciliation. */
export async function runNightlyReporting(): Promise<void> {
  const control = await request.newContext({ timeout: 120_000 })
  try {
    expect((await control.post(`${CONTROL_URL}/worker/reporting-nightly`)).ok()).toBe(true)
  } finally {
    await control.dispose()
  }
}

// --- The baseline the setup project creates (plan, section 5.3), shared with the test projects through a file. ---

const here = dirname(fileURLToPath(import.meta.url))
const STATE_FILE = process.env['E2E_STATE_FILE'] ?? join(here, '..', '.state', 'baseline.json')

export interface Baseline {
  seedVersion: string
  tenants: Record<string, { id: string; code: string; name: string; hostname: string }>
  personas: Record<string, Persona & { userId: string; tenant: string }>
  records: Record<string, string>
}

export function saveBaseline(baseline: Baseline): void {
  mkdirSync(dirname(STATE_FILE), { recursive: true })
  writeFileSync(STATE_FILE, JSON.stringify(baseline, null, 2))
}

export function baseline(): Baseline {
  if (!existsSync(STATE_FILE)) {
    throw new Error(`The baseline was not created: ${STATE_FILE} is missing. Run the setup project first.`)
  }
  return JSON.parse(readFileSync(STATE_FILE, 'utf8')) as Baseline
}

/** A persona of the baseline by its key (plan, section 5.2). */
export function who(key: string): Persona {
  const found = baseline().personas[key]
  if (found === undefined) {
    throw new Error(`No persona ${key} in the baseline.`)
  }
  return found
}

/** A record of the baseline by its key. */
export function record(key: string): string {
  const found = baseline().records[key]
  if (found === undefined) {
    throw new Error(`No record ${key} in the baseline.`)
  }
  return found
}

/** A short suffix unique to this run, so a case that creates a record can run again on the same baseline. */
export function unique(): string {
  return Date.now().toString(36).slice(-5).toUpperCase()
}

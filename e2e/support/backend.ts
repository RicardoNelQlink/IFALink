import type { BrowserContext, Page, Request, Route } from '@playwright/test'

/**
 * Entra External ID and the IFALink API, mocked at the network layer: no real identity provider or
 * API is called. Every identifier is an obviously fake GUID; the "tokens" are unsigned test values
 * that only this mock accepts.
 */

export const FAKE_TENANT_DIRECTORY = '00000000-0000-4000-8000-0000000000aa'
export const FAKE_CLIENT_ID = '00000000-0000-4000-8000-0000000000c1'
export const FAKE_OBJECT_ID = '00000000-0000-4000-8000-000000000001'
export const AUTHORITY_HOST = 'login.example.test'
export const AUTHORITY = `https://${AUTHORITY_HOST}/${FAKE_TENANT_DIRECTORY}/`
export const API_SCOPE = `api://${FAKE_CLIENT_ID}/access`
export const ACCESS_TOKEN = 'e2e-access-token-not-a-real-token'

const BASE = `https://${AUTHORITY_HOST}/${FAKE_TENANT_DIRECTORY}`

export interface MeOptions {
  displayName?: string
  email?: string
  permissions?: string[]
  landingScreen?: string
  branding?: { productName: string; primaryColour: string; accentColour: string } | null
}

export interface BackendOptions {
  me?: MeOptions
  /** Returned by the anonymous sign-in page branding; null answers 404. */
  hostBranding?: { productName: string; primaryColour: string; accentColour: string } | null
  idleTimeoutSeconds?: number
  idleWarningSeconds?: number
  /** Serve no /config.json at all. */
  noConfig?: boolean
  /**
   * Answers the module endpoints the test cares about (after the token check); return undefined to
   * fall through to 404. The body is sent as JSON, or as an empty response when undefined.
   */
  api?: (request: { method: string; path: string; search: string; body: unknown }) => { status: number; body?: unknown; file?: MockFile } | undefined
  /** Problems to return from /api/me, one per call, before it succeeds. */
  meRefusals?: { status: number; code: string; title: string }[]
  /** Answers /api/me when it returns a value, after the refusals: for a test whose profile changes. */
  meHandler?: () => { status: number; body: unknown } | undefined
}

/**
 * A file as the API's content endpoints stream it (ADR-0063): the stored content type, the bytes, and the name sent in
 * Content-Disposition with the headers the API sets.
 */
export interface MockFile {
  contentType: string
  fileName: string
  content: string
}

export interface BackendRecord {
  authorizeRequests: URL[]
  logoutRequests: URL[]
  apiRequests: { url: string; authorization: string | null }[]
}

const ALL_PERMISSIONS = [
  'system.access',
  'content.view',
  'dashboard.progress.view',
  'dashboard.executive.view',
  'reports.view',
  'commission.reference.manage',
  'admin.users',
  'audit.view',
  'config.branding.manage',
]

function base64Url(value: string): string {
  return Buffer.from(value).toString('base64url')
}

function idToken(nonce: string): string {
  const now = Math.floor(Date.now() / 1000)
  const header = base64Url(JSON.stringify({ alg: 'none', typ: 'JWT' }))
  const payload = base64Url(
    JSON.stringify({
      aud: FAKE_CLIENT_ID,
      iss: `${BASE}/v2.0`,
      iat: now,
      nbf: now,
      exp: now + 3600,
      auth_time: now,
      nonce,
      oid: FAKE_OBJECT_ID,
      sub: FAKE_OBJECT_ID,
      tid: FAKE_TENANT_DIRECTORY,
      name: 'Ada Example',
      preferred_username: 'ada.example@example.org',
      ver: '2.0',
    }),
  )
  return `${header}.${payload}.`
}

/** A request body as the mocked API sees it: parsed JSON, or the raw text of a body that is not JSON (a multipart upload). */
function bodyOf(text: string | null): unknown {
  if (text === null) {
    return undefined
  }
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

function json(route: Route, status: number, body: unknown, contentType = 'application/json'): Promise<void> {
  return route.fulfill({ status, contentType, body: JSON.stringify(body) })
}

/** The profile `GET /api/me` answers with. */
export function meView(options: MeOptions = {}) {
  return {
    userId: FAKE_OBJECT_ID,
    tenantId: FAKE_TENANT_DIRECTORY,
    email: options.email ?? 'ada.example@example.org',
    displayName: options.displayName ?? 'Ada Example',
    roles: ['SystemAdministrator'],
    permissions: options.permissions ?? ALL_PERMISSIONS,
    scope: {
      tenantWide: true,
      tenantWideForAdministration: true,
      national: false,
      tenantWideForReporting: true,
      branchIds: [],
      regionIds: [],
      brokerageIds: [],
      providerIds: [],
      teamBranchIds: [],
    },
    landingScreen: options.landingScreen ?? 'home',
    landingScreenPreference: null,
    landingScreenOptions: [options.landingScreen ?? 'home'],
    branding:
      options.branding === undefined || options.branding === null
        ? null
        : { ...options.branding, hasLogo: false, hasFavicon: false, version: 1 },
  }
}

async function handleAuthority(route: Route, request: Request, record: BackendRecord): Promise<void> {
  const url = new URL(request.url())
  const path = url.pathname
  if (path.endsWith('/.well-known/openid-configuration')) {
    await json(route, 200, {
      issuer: `${BASE}/v2.0`,
      authorization_endpoint: `${BASE}/oauth2/v2.0/authorize`,
      token_endpoint: `${BASE}/oauth2/v2.0/token`,
      end_session_endpoint: `${BASE}/oauth2/v2.0/logout`,
      jwks_uri: `${BASE}/discovery/v2.0/keys`,
      response_modes_supported: ['query', 'fragment', 'form_post'],
      scopes_supported: ['openid', 'profile', 'offline_access'],
    })
    return
  }
  if (path.endsWith('/oauth2/v2.0/authorize')) {
    record.authorizeRequests.push(url)
    const redirect = url.searchParams.get('redirect_uri') ?? ''
    const state = url.searchParams.get('state') ?? ''
    const nonce = url.searchParams.get('nonce') ?? ''
    const code = base64Url(JSON.stringify({ nonce }))
    await route.fulfill({ status: 302, headers: { location: `${redirect}#code=${code}&state=${encodeURIComponent(state)}&client_info=${clientInfo()}` } })
    return
  }
  if (path.endsWith('/oauth2/v2.0/token')) {
    const form = new URLSearchParams(request.postData() ?? '')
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
        access_token: ACCESS_TOKEN,
        refresh_token: 'e2e-refresh-token-not-a-real-token',
        id_token: idToken(nonce),
        client_info: clientInfo(),
      }),
    })
    return
  }
  if (path.endsWith('/oauth2/v2.0/logout')) {
    record.logoutRequests.push(url)
    const back = url.searchParams.get('post_logout_redirect_uri') ?? '/'
    await route.fulfill({ status: 302, headers: { location: back } })
    return
  }
  await route.fulfill({ status: 404, body: '' })
}

function clientInfo(): string {
  return base64Url(JSON.stringify({ uid: FAKE_OBJECT_ID, utid: FAKE_TENANT_DIRECTORY }))
}

/** Installs the mocks on the browser context, so every tab of a test shares them. */
export async function mockBackend(target: Page | BrowserContext, options: BackendOptions = {}): Promise<BackendRecord> {
  const context = 'context' in target ? target.context() : target
  const record: BackendRecord = { authorizeRequests: [], logoutRequests: [], apiRequests: [] }
  const refusals = [...(options.meRefusals ?? [])]

  await context.route('**/config.json', (route) =>
    options.noConfig === true
      ? route.fulfill({ status: 404, body: '' })
      : json(route, 200, {
          authority: AUTHORITY,
          clientId: FAKE_CLIENT_ID,
          apiScope: API_SCOPE,
          ...(options.idleTimeoutSeconds === undefined ? {} : { idleTimeoutSeconds: options.idleTimeoutSeconds }),
          ...(options.idleWarningSeconds === undefined ? {} : { idleWarningSeconds: options.idleWarningSeconds }),
        }),
  )

  await context.route(`https://${AUTHORITY_HOST}/**`, (route, request) => handleAuthority(route, request, record))
  // Instance discovery is skipped for a known authority; anything else leaving for Microsoft fails the test.
  await context.route('https://login.microsoftonline.com/**', (route) => route.abort())

  await context.route('**/api/**', async (route, request) => {
    const url = new URL(request.url())
    const authorization = request.headers()['authorization'] ?? null
    record.apiRequests.push({ url: url.pathname + url.search, authorization })

    if (url.pathname === '/api/branding') {
      if (options.hostBranding === undefined || options.hostBranding === null) {
        await json(route, 404, { status: 404, title: 'No branding is configured for this host name.', code: 'branding.not-found' }, 'application/problem+json')
      } else {
        await json(route, 200, options.hostBranding)
      }
      return
    }
    if (authorization !== `Bearer ${ACCESS_TOKEN}`) {
      await json(route, 401, { status: 401, title: 'Sign in to continue.', code: 'authentication.required' }, 'application/problem+json')
      return
    }
    if (url.pathname === '/api/me') {
      const refusal = refusals.shift()
      if (refusal !== undefined) {
        await json(route, refusal.status, { ...refusal, correlationId: 'e2e-correlation' }, 'application/problem+json')
        return
      }
      const handled = options.meHandler?.()
      if (handled !== undefined) {
        await json(route, handled.status, handled.body, handled.status >= 400 ? 'application/problem+json' : 'application/json')
        return
      }
      await json(route, 200, meView(options.me))
      return
    }
    const answer = options.api?.({
      method: request.method(),
      path: url.pathname,
      search: url.search,
      body: bodyOf(request.postData()),
    })
    if (answer !== undefined) {
      if (answer.file !== undefined) {
        await route.fulfill({
          status: answer.status,
          contentType: answer.file.contentType,
          headers: {
            'Content-Disposition': `attachment; filename="${answer.file.fileName.replace(/[^\x20-\x7e]|"/g, '_')}"; filename*=UTF-8''${encodeURIComponent(answer.file.fileName)}`,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': 'sandbox',
          },
          body: answer.file.content,
        })
      } else if (answer.body === undefined) {
        await route.fulfill({ status: answer.status })
      } else {
        await json(route, answer.status, answer.body, answer.status >= 400 ? 'application/problem+json' : 'application/json')
      }
      return
    }
    await json(route, 404, { status: 404, title: 'Not found.', code: 'not-found' }, 'application/problem+json')
  })

  return record
}

/** Signs in through the mocked Entra redirect and waits for the signed-in shell. */
export async function signIn(page: Page, path = '/'): Promise<void> {
  await page.goto(path)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('banner').getByRole('button', { name: /account/i }).waitFor()
}

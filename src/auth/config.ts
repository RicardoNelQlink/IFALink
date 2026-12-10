/**
 * Sign-in configuration, read at start-up. Nothing here is secret: a single-page application has
 * no client secret. The values are supplied per environment, never written into the source:
 *
 * 1. `/config.json`, served next to `index.html` and written at deployment (preferred: one image
 *    serves every environment);
 * 2. otherwise the `VITE_AUTH_*` variables given to the build.
 *
 * A setting in `/config.json` wins over the build variable of the same name. Incomplete or invalid
 * configuration is refused: the application shows the configuration error screen and never starts
 * a sign-in it could not complete safely (fail closed).
 */

/** E01-R30, E14-R16: a session ends after 30 minutes without activity. Configuration may shorten it, never lengthen it. */
export const MAXIMUM_IDLE_TIMEOUT_SECONDS = 30 * 60

/** The warning is shown this long before the idle sign-out (at 28 minutes of 30). */
export const DEFAULT_IDLE_WARNING_SECONDS = 2 * 60

export interface AuthConfig {
  /** The Entra External ID authority, for example `https://<subdomain>.ciamlogin.com/<directory id>/`. */
  authority: string
  /** Host names MSAL may trust as authorities (defaults to the authority's host). */
  knownAuthorities: string[]
  /** The application (client) identifier of the web application registration. */
  clientId: string
  /** The delegated scope the API exposes, requested for every API call. */
  apiScope: string
  /** Where the API is served; empty for the same origin as the web application. */
  apiBaseUrl: string
  /** The registered redirect URI that receives the sign-in response. */
  redirectUri: string
  /** Where Entra returns after sign-out. */
  postLogoutRedirectUri: string
  /** Seconds without activity after which the session ends (E01-R30). */
  idleTimeoutSeconds: number
  /** Seconds before the idle sign-out at which the warning is shown. */
  idleWarningSeconds: number
}

/** The settings as supplied, before validation. Every field is optional here. */
export interface RawAuthConfig {
  authority?: unknown
  knownAuthorities?: unknown
  clientId?: unknown
  apiScope?: unknown
  apiBaseUrl?: unknown
  redirectUri?: unknown
  postLogoutRedirectUri?: unknown
  idleTimeoutSeconds?: unknown
  idleWarningSeconds?: unknown
}

export type ConfigResult = { ok: true; config: AuthConfig } | { ok: false; problems: string[] }

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1'
}

/** An absolute https address; plain http is accepted only for a local development host. */
function parseSecureUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.trim() === '') {
    return null
  }
  try {
    const url = new URL(value.trim())
    if (url.protocol === 'https:' || (url.protocol === 'http:' && isLocalHost(url.hostname))) {
      return url
    }
    return null
  } catch {
    return null
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

function wholeSeconds(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return Number(value.trim())
  }
  return null
}

/**
 * Checks the supplied settings. The problems name the setting, never its value, so the error
 * screen can show them without disclosing anything.
 */
export function validateAuthConfig(raw: RawAuthConfig, origin: string): ConfigResult {
  const problems: string[] = []

  const authority = parseSecureUrl(raw.authority)
  if (authority === null) {
    problems.push('authority: required, an https address')
  }

  const clientId = text(raw.clientId)
  if (clientId === null || !GUID.test(clientId)) {
    problems.push('clientId: required, the application (client) identifier')
  }

  const apiScope = text(raw.apiScope)
  if (apiScope === null || /\s/.test(apiScope)) {
    problems.push('apiScope: required, the single API scope to request')
  }

  let apiBaseUrl = ''
  if (raw.apiBaseUrl !== undefined && raw.apiBaseUrl !== '') {
    const parsed = parseSecureUrl(raw.apiBaseUrl)
    if (parsed === null || parsed.pathname !== '/' || parsed.search !== '' || parsed.hash !== '') {
      problems.push('apiBaseUrl: an https origin without a path, or empty for this site')
    } else {
      apiBaseUrl = parsed.origin
    }
  }

  let redirectUri = `${origin}/signed-in`
  if (raw.redirectUri !== undefined) {
    const parsed = parseSecureUrl(raw.redirectUri)
    if (parsed?.origin !== origin) {
      problems.push('redirectUri: an address on this site')
    } else {
      redirectUri = parsed.href
    }
  }

  let postLogoutRedirectUri = `${origin}/sign-in`
  if (raw.postLogoutRedirectUri !== undefined) {
    const parsed = parseSecureUrl(raw.postLogoutRedirectUri)
    if (parsed?.origin !== origin) {
      problems.push('postLogoutRedirectUri: an address on this site')
    } else {
      postLogoutRedirectUri = parsed.href
    }
  }

  let knownAuthorities: string[] = authority === null ? [] : [authority.host]
  if (raw.knownAuthorities !== undefined) {
    const list = Array.isArray(raw.knownAuthorities) ? raw.knownAuthorities.map(text) : [null]
    if (list.length === 0 || list.some((item) => item === null)) {
      problems.push('knownAuthorities: a list of host names')
    } else {
      knownAuthorities = list.filter((item): item is string => item !== null)
    }
  }

  let idleTimeoutSeconds = MAXIMUM_IDLE_TIMEOUT_SECONDS
  if (raw.idleTimeoutSeconds !== undefined) {
    const value = wholeSeconds(raw.idleTimeoutSeconds)
    if (value === null || value < 2 || value > MAXIMUM_IDLE_TIMEOUT_SECONDS) {
      problems.push(`idleTimeoutSeconds: whole seconds from 2 to ${String(MAXIMUM_IDLE_TIMEOUT_SECONDS)}`)
    } else {
      idleTimeoutSeconds = value
    }
  }

  let idleWarningSeconds = Math.min(DEFAULT_IDLE_WARNING_SECONDS, Math.floor(idleTimeoutSeconds / 2))
  if (raw.idleWarningSeconds !== undefined) {
    const value = wholeSeconds(raw.idleWarningSeconds)
    if (value === null || value < 1 || value >= idleTimeoutSeconds) {
      problems.push('idleWarningSeconds: whole seconds, at least 1 and less than idleTimeoutSeconds')
    } else {
      idleWarningSeconds = value
    }
  }

  if (problems.length > 0 || authority === null || clientId === null || apiScope === null) {
    return { ok: false, problems }
  }

  return {
    ok: true,
    config: {
      authority: authority.href,
      knownAuthorities,
      clientId,
      apiScope,
      apiBaseUrl,
      redirectUri,
      postLogoutRedirectUri,
      idleTimeoutSeconds,
      idleWarningSeconds,
    },
  }
}

/** The build-time settings; unset variables are left out so `/config.json` can supply them. */
export function configFromBuild(env: Partial<Record<string, string | boolean | undefined>>): RawAuthConfig {
  const raw: RawAuthConfig = {}
  const read = (name: string): string | undefined => {
    const value = env[name]
    return typeof value === 'string' && value.trim() !== '' ? value : undefined
  }
  const entries: [keyof RawAuthConfig, string][] = [
    ['authority', 'VITE_AUTH_AUTHORITY'],
    ['clientId', 'VITE_AUTH_CLIENT_ID'],
    ['apiScope', 'VITE_AUTH_API_SCOPE'],
    ['apiBaseUrl', 'VITE_API_BASE_URL'],
    ['redirectUri', 'VITE_AUTH_REDIRECT_URI'],
    ['postLogoutRedirectUri', 'VITE_AUTH_POST_LOGOUT_REDIRECT_URI'],
  ]
  for (const [key, name] of entries) {
    const value = read(name)
    if (value !== undefined) {
      raw[key] = value
    }
  }
  const known = read('VITE_AUTH_KNOWN_AUTHORITIES')
  if (known !== undefined) {
    raw.knownAuthorities = known.split(',').map((item) => item.trim())
  }
  return raw
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Reads `/config.json` (absent is allowed: the build settings are then used alone) and merges it
 * over the build settings. A file that exists but cannot be read as a JSON object is refused.
 */
export async function loadAuthConfig(
  fetcher: typeof fetch = (input, init) => window.fetch(input, init),
  env: Partial<Record<string, string | boolean | undefined>> = import.meta.env,
  origin: string = window.location.origin,
): Promise<ConfigResult> {
  let fromFile: RawAuthConfig = {}
  try {
    const response = await fetcher('/config.json', { cache: 'no-store', headers: { Accept: 'application/json' } })
    if (response.ok) {
      const body: unknown = await response.json()
      if (!isRecord(body)) {
        return { ok: false, problems: ['config.json: not a JSON object'] }
      }
      fromFile = body
    } else if (response.status !== 404) {
      return { ok: false, problems: [`config.json: could not be read (status ${String(response.status)})`] }
    }
  } catch {
    return { ok: false, problems: ['config.json: could not be read'] }
  }
  return validateAuthConfig({ ...configFromBuild(env), ...fromFile }, origin)
}

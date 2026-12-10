import { describe, expect, it, vi } from 'vitest'
import { configFromBuild, loadAuthConfig, MAXIMUM_IDLE_TIMEOUT_SECONDS, validateAuthConfig, type RawAuthConfig } from './config'

const ORIGIN = 'https://admin.example.test'

const complete: RawAuthConfig = {
  authority: 'https://login.example.test/00000000-0000-4000-8000-0000000000aa/',
  clientId: '00000000-0000-4000-8000-0000000000c1',
  apiScope: 'api://00000000-0000-4000-8000-0000000000c2/access',
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('auth configuration', () => {
  it('Validate_CompleteSettings_AppliesDefaultsForTheRest', () => {
    const result = validateAuthConfig(complete, ORIGIN)

    expect(result).toEqual({
      ok: true,
      config: {
        authority: complete.authority,
        knownAuthorities: ['login.example.test'],
        clientId: complete.clientId,
        apiScope: complete.apiScope,
        apiBaseUrl: '',
        redirectUri: `${ORIGIN}/signed-in`,
        postLogoutRedirectUri: `${ORIGIN}/sign-in`,
        idleTimeoutSeconds: MAXIMUM_IDLE_TIMEOUT_SECONDS,
        idleWarningSeconds: 120,
      },
    })
  })

  it('Validate_NothingSupplied_ListsEveryRequiredSettingWithoutValues', () => {
    const result = validateAuthConfig({}, ORIGIN)

    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.problems.map((problem) => problem.split(':')[0])).toEqual(['authority', 'clientId', 'apiScope'])
    }
  })

  it.each([
    ['plain http authority', { authority: 'http://login.example.test/' }],
    ['client id that is not a GUID', { clientId: 'web-app' }],
    ['scope with spaces', { apiScope: 'a b' }],
    ['API address with a path', { apiBaseUrl: 'https://api.example.test/v1' }],
    ['redirect to another site', { redirectUri: 'https://elsewhere.example.test/signed-in' }],
    ['idle timeout above 30 minutes', { idleTimeoutSeconds: 3600 }],
    ['warning not shorter than the timeout', { idleTimeoutSeconds: 60, idleWarningSeconds: 60 }],
  ])('Validate_%s_IsRefused', (_name, override) => {
    expect(validateAuthConfig({ ...complete, ...override }, ORIGIN).ok).toBe(false)
  })

  it('Validate_ShortenedIdleDurations_AreAccepted', () => {
    const result = validateAuthConfig({ ...complete, idleTimeoutSeconds: 6, idleWarningSeconds: '3' }, ORIGIN)

    expect(result.ok && result.config.idleTimeoutSeconds).toBe(6)
    expect(result.ok && result.config.idleWarningSeconds).toBe(3)
  })

  it('Validate_ApiOrigin_IsNormalised', () => {
    const result = validateAuthConfig({ ...complete, apiBaseUrl: 'https://api.example.test/' }, ORIGIN)

    expect(result.ok && result.config.apiBaseUrl).toBe('https://api.example.test')
  })

  it('FromBuild_ReadsOnlySetVariables', () => {
    expect(
      configFromBuild({
        VITE_AUTH_AUTHORITY: complete.authority as string,
        VITE_AUTH_CLIENT_ID: '',
        VITE_AUTH_KNOWN_AUTHORITIES: 'a.example.test, b.example.test',
      }),
    ).toEqual({ authority: complete.authority, knownAuthorities: ['a.example.test', 'b.example.test'] })
  })

  it('Load_ConfigFile_WinsOverBuildSettings', async () => {
    const fetcher = vi.fn(() => Promise.resolve(jsonResponse(200, { ...complete, apiScope: 'api://file/access' })))

    const result = await loadAuthConfig(fetcher, { VITE_AUTH_API_SCOPE: 'api://build/access' }, ORIGIN)

    expect(fetcher).toHaveBeenCalledWith('/config.json', expect.objectContaining({ cache: 'no-store' }))
    expect(result.ok && result.config.apiScope).toBe('api://file/access')
  })

  it('Load_NoConfigFile_UsesBuildSettings', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response('', { status: 404 })))

    const result = await loadAuthConfig(
      fetcher,
      { VITE_AUTH_AUTHORITY: complete.authority as string, VITE_AUTH_CLIENT_ID: complete.clientId as string, VITE_AUTH_API_SCOPE: complete.apiScope as string },
      ORIGIN,
    )

    expect(result.ok).toBe(true)
  })

  it('Load_NothingConfigured_FailsClosed', async () => {
    const fetcher = vi.fn(() => Promise.resolve(new Response('', { status: 404 })))

    expect((await loadAuthConfig(fetcher, {}, ORIGIN)).ok).toBe(false)
  })

  it('Load_ConfigFileNotAnObject_FailsClosed', async () => {
    const fetcher = vi.fn(() => Promise.resolve(jsonResponse(200, ['not', 'an', 'object'])))

    expect(await loadAuthConfig(fetcher, {}, ORIGIN)).toEqual({ ok: false, problems: ['config.json: not a JSON object'] })
  })

  it('Load_ConfigFileUnreachable_FailsClosed', async () => {
    const fetcher = vi.fn(() => Promise.reject(new TypeError('offline')))

    expect((await loadAuthConfig(fetcher, {}, ORIGIN)).ok).toBe(false)
  })
})

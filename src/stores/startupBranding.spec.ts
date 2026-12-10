import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useBrandingStore } from './branding'
import { useSessionStore } from './session'
import { applyStartupBranding, hostBrandingPath, readHostBranding, STARTUP_BRANDING_WAIT_MS } from './startupBranding'
import type { TenantBrandingView } from './tenantBranding'

const TENANT: TenantBrandingView = { productName: 'Example Admin', primaryColour: '#1f3864', accentColour: '#2f5aa8' }

function answer(status: number, body: string): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'application/json' } })
}

describe('readHostBranding', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('StartupBranding_Read_AsksForThisHostNameWithoutAToken', async () => {
    const fetcher = vi.fn(() => Promise.resolve(answer(200, JSON.stringify(TENANT))))
    vi.stubGlobal('fetch', fetcher)

    const view = await readHostBranding('https://api.example.test')

    expect(view).toEqual(TENANT)
    const calls = fetcher.mock.calls as unknown as [string, RequestInit][]
    expect(calls[0]?.[0]).toBe(`https://api.example.test${hostBrandingPath(window.location.hostname)}`)
    expect(hostBrandingPath('a b.example')).toBe('/api/branding?hostname=a%20b.example')
    expect(calls[0]?.[1].credentials).toBe('omit')
    expect(new Headers(calls[0]?.[1].headers).has('Authorization')).toBe(false)
  })

  it('StartupBranding_NetworkFailure_ReturnsNull', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('network'))))
    expect(await readHostBranding('')).toBeNull()
  })

  it('StartupBranding_NoTenantForTheHost_ReturnsNull', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(answer(404, '{"code":"branding.not-found"}'))))
    expect(await readHostBranding('')).toBeNull()
  })

  it('StartupBranding_AnswerIsNotJson_ReturnsNull', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(answer(200, '<html></html>'))))
    expect(await readHostBranding('')).toBeNull()
  })
})

describe('applyStartupBranding', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  function lateAnswer(after: number, view: TenantBrandingView | null = TENANT): Promise<TenantBrandingView | null> {
    return new Promise((resolve) => setTimeout(() => {
        resolve(view)
      }, after))
  }

  it('StartupBranding_AnswerInTime_IsAppliedBeforeTheCallReturns', async () => {
    const done = applyStartupBranding(lateAnswer(100))
    await vi.advanceTimersByTimeAsync(100)
    await done

    expect(useBrandingStore().productLabel).toBe('Example Admin')
    expect(useBrandingStore().lightColours['bg-nav']).toBe('#1f3864')
  })

  it('StartupBranding_NoAnswer_ReleasesTheCallAtTheCapAndNotLater', async () => {
    let released = false
    void applyStartupBranding(lateAnswer(5000)).then(() => {
      released = true
    })

    await vi.advanceTimersByTimeAsync(STARTUP_BRANDING_WAIT_MS - 1)
    expect(released).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(released).toBe(true)
    expect(STARTUP_BRANDING_WAIT_MS).toBe(500)
    expect(useBrandingStore().productLabel).toBe('IFALink')
  })

  it('StartupBranding_NullAnswer_ChangesNothing', async () => {
    const done = applyStartupBranding(Promise.resolve(null))
    await vi.advanceTimersByTimeAsync(0)
    await done

    expect(useBrandingStore().productLabel).toBe('IFALink')
    expect(useBrandingStore().lightColours).toEqual({})
  })

  it('StartupBranding_LateAnswer_IsAppliedWhenTheProfileHasNotAnswered', async () => {
    const done = applyStartupBranding(lateAnswer(2000))
    await vi.advanceTimersByTimeAsync(STARTUP_BRANDING_WAIT_MS)
    await done
    expect(useBrandingStore().productLabel).toBe('IFALink')

    await vi.advanceTimersByTimeAsync(2000)

    expect(useBrandingStore().productLabel).toBe('Example Admin')
  })

  it('StartupBranding_LateAnswerAfterTheProfile_IsIgnored', async () => {
    const done = applyStartupBranding(lateAnswer(2000))
    await vi.advanceTimersByTimeAsync(STARTUP_BRANDING_WAIT_MS)
    await done
    useSessionStore().profileBrandingApplied = true
    useBrandingStore().apply({ productLabel: 'From profile' })

    await vi.advanceTimersByTimeAsync(2000)

    expect(useBrandingStore().productLabel).toBe('From profile')
  })

  it('StartupBranding_LateAnswerInAPlatformSession_IsIgnored', async () => {
    const done = applyStartupBranding(lateAnswer(2000))
    await vi.advanceTimersByTimeAsync(STARTUP_BRANDING_WAIT_MS)
    await done
    useSessionStore().isPlatform = true

    await vi.advanceTimersByTimeAsync(2000)

    expect(useBrandingStore().productLabel).toBe('IFALink')
  })
})

import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, setApiClient, type ApiClient } from '../api/client'
import { currentTenantTimeZone, formatInstantDay, TENANT_TIME_ZONE } from '../modules/admin/format'
import { sampleMe } from '../test/session'
import { useBrandingStore } from './branding'
import { useNoticeStore } from './notices'
import { initialsOf, useSessionStore, type MeView } from './session'

function apiReturning(get: ApiClient['get']): ApiClient {
  const unused = vi.fn(() => Promise.reject(new Error('not used')))
  return { get, post: unused, postForm: unused, put: unused, delete: unused, getBlob: unused, download: unused, downloadPost: unused }
}

describe('session store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('Load_Success_HoldsProfilePermissionsAsSetAndAppliesBranding', async () => {
    const me = sampleMe({
      permissions: ['system.access', 'content.view'],
      landingScreen: 'reporting',
      branding: { productName: 'IFAnet Admin', primaryColour: '#000099', accentColour: '#2f5aa8', hasLogo: false, hasFavicon: false, version: 1 },
    })
    const get = vi.fn(() => Promise.resolve(me))
    setApiClient(apiReturning(get as ApiClient['get']))
    const session = useSessionStore()

    await session.load()

    expect(get).toHaveBeenCalledWith('/api/me')
    expect(session.status).toBe('ready')
    expect(session.permissions).toBeInstanceOf(Set)
    expect(session.hasAnyPermission(['content.view'])).toBe(true)
    expect(session.hasAnyPermission(['admin.users', 'audit.view'])).toBe(false)
    expect(session.hasAnyPermission(undefined)).toBe(true)
    expect(session.displayName).toBe('Ada Example')
    expect(session.initials).toBe('AE')
    expect(session.landingRoute).toBe('/reports')
    expect(useBrandingStore().productLabel).toBe('IFAnet Admin')
  })

  it('Load_Success_RecordsThatTheProfileHasAppliedBranding', async () => {
    setApiClient(apiReturning(vi.fn(() => Promise.resolve(sampleMe())) as ApiClient['get']))
    const session = useSessionStore()
    expect(session.profileBrandingApplied).toBe(false)

    await session.load()

    expect(session.profileBrandingApplied).toBe(true)
  })

  it.each([
    ['my-cases-dashboard', '/dashboards/case-task?view=own'],
    ['team-cases-dashboard', '/dashboards/case-task?view=manager'],
  ])('Load_CaseTaskLanding_%s_OpensItsView', async (landingScreen, route) => {
    setApiClient(apiReturning(vi.fn(() => Promise.resolve(sampleMe({ landingScreen }))) as ApiClient['get']))
    const session = useSessionStore()

    await session.load()

    expect(session.landingRoute).toBe(route)
  })

  it('Load_ProfileWithATimeZone_TimesFollowItUntilSignOut', async () => {
    setApiClient(apiReturning(vi.fn(() => Promise.resolve(sampleMe({ timeZone: 'Pacific/Auckland' }))) as ApiClient['get']))
    const session = useSessionStore()
    expect(currentTenantTimeZone()).toBe(TENANT_TIME_ZONE)

    await session.load()

    expect(currentTenantTimeZone()).toBe('Pacific/Auckland')
    expect(formatInstantDay('2026-03-01T12:00:00Z')).toBe('02 Mar 2026')

    session.clear()

    expect(currentTenantTimeZone()).toBe(TENANT_TIME_ZONE)
  })

  it('Load_ProfileWithoutATimeZone_KeepsTheFallback', async () => {
    setApiClient(apiReturning(vi.fn(() => Promise.resolve(sampleMe())) as ApiClient['get']))

    await useSessionStore().load()

    expect(currentTenantTimeZone()).toBe(TENANT_TIME_ZONE)
  })

  it('Load_ConcurrentCalls_ShareOneRequest', async () => {
    const get = vi.fn(() => Promise.resolve(sampleMe()))
    setApiClient(apiReturning(get as ApiClient['get']))
    const session = useSessionStore()

    await Promise.all([session.load(), session.ensureLoaded(), session.load()])

    expect(get).toHaveBeenCalledTimes(1)
  })

  it('Load_FailureAfterAProfileWithAZone_ReturnsToTheFallbackZone', async () => {
    const get = vi.fn()
    get.mockResolvedValueOnce(sampleMe({ timeZone: 'Pacific/Auckland' }))
    get.mockRejectedValueOnce(new ApiError({ status: 500, code: '', title: 'Something went wrong.', correlationId: 'c1' }))
    setApiClient(apiReturning(get as ApiClient['get']))
    const session = useSessionStore()
    await session.load()
    expect(currentTenantTimeZone()).toBe('Pacific/Auckland')

    await session.load()

    expect(session.status).toBe('error')
    expect(currentTenantTimeZone()).toBe(TENANT_TIME_ZONE)
  })

  it('Load_Failure_KeepsErrorForRetry', async () => {
    const failure = new ApiError({ status: 500, code: '', title: 'Something went wrong.', correlationId: 'c1' })
    setApiClient(apiReturning(vi.fn(() => Promise.reject(failure))))
    const session = useSessionStore()

    await session.load()

    expect(session.status).toBe('error')
    expect(session.error).toBe(failure)
    expect(session.me).toBeNull()
  })

  it('Load_ClearedWhileLoading_DropsLateProfile', async () => {
    let resolve: (value: MeView) => void = () => undefined
    setApiClient(apiReturning((() => new Promise<MeView>((done) => (resolve = done))) as ApiClient['get']))
    const session = useSessionStore()

    const loading = session.load()
    session.clear()
    resolve(sampleMe())
    await loading

    expect(session.status).toBe('signed-out')
    expect(session.me).toBeNull()
  })

  it('TakeLanding_OnlyOnceAfterSignIn', async () => {
    setApiClient(apiReturning((() => Promise.resolve(sampleMe({ landingScreen: 'reporting' }))) as ApiClient['get']))
    const session = useSessionStore()
    await session.load()
    expect(session.takeLanding()).toBeNull()

    session.expectLanding()

    expect(session.takeLanding()).toBe('/reports')
    expect(session.takeLanding()).toBeNull()
  })

  it('Clear_ForgetsUserAndBranding', async () => {
    setApiClient(apiReturning((() => Promise.resolve(sampleMe({ branding: { productName: 'Tenant', primaryColour: '#000099', accentColour: '#000099' } }))) as ApiClient['get']))
    const session = useSessionStore()
    await session.load()

    await nextTick()
    expect(document.documentElement.style.getPropertyValue('--bg-nav')).toBe('#000099')
    session.clear()
    await nextTick()

    expect(session.status).toBe('signed-out')
    expect(session.me).toBeNull()
    expect(session.permissions.size).toBe(0)
    expect(useBrandingStore().productLabel).toBe('IFALink')
    expect(document.documentElement.style.getPropertyValue('--bg-nav')).toBe('')
  })

  it('Clear_DropsAPendingNotice', () => {
    const notices = useNoticeStore()
    notices.set({ tone: 'warning', text: 'Already recorded.' })

    useSessionStore().clear()

    expect(notices.notice).toBeNull()
  })

  it.each([
    ['Ada Example', 'ada@example.org', 'AE'],
    ['Ada Lovelace Example', 'ada@example.org', 'AE'],
    ['ada', 'ada@example.org', 'A'],
    ['  ', 'ben@example.org', 'B'],
  ])('InitialsOf_%s_Gives%s', (name, email, expected) => {
    expect(initialsOf(name, email)).toBe(expected)
  })

  describe('platform fallback', () => {
    const platformMe = {
      userId: '00000000-0000-4000-8000-0000000000e1',
      permissions: ['tenant.manage'],
      isPlatformUser: true,
      landingScreen: 'platform',
    }
    const refused = () => new ApiError({ status: 403, code: 'permission.not-granted', title: 'Not permitted.', correlationId: 'c1' })

    it('Load_ProfileRefused_PlatformProfileMakesAPlatformSession', async () => {
      const get = vi.fn((path: string) => (path === '/api/me' ? Promise.reject(refused()) : Promise.resolve(platformMe)))
      setApiClient(apiReturning(get as ApiClient['get']))
      const session = useSessionStore()

      await session.load()

      expect(get.mock.calls.map(([path]) => path)).toEqual(['/api/me', '/api/platform/me'])
      expect(session.status).toBe('ready')
      expect(session.isPlatform).toBe(true)
      expect(session.hasAnyPermission(['tenant.manage'])).toBe(true)
      expect(session.hasAnyPermission(['system.access'])).toBe(false)
      expect(session.landingRoute).toBe('/platform')
      expect(session.displayName).toBe('Platform administrator')
      expect(session.me?.branding).toBeNull()
    })

    it('Load_TenantUser_NeverAsksForThePlatformProfile', async () => {
      const get = vi.fn(() => Promise.resolve(sampleMe()))
      setApiClient(apiReturning(get as ApiClient['get']))
      const session = useSessionStore()

      await session.load()

      expect(get).toHaveBeenCalledTimes(1)
      expect(session.isPlatform).toBe(false)
    })

    it('Load_BothRefused_KeepsTheRefusalAndMarksAccessRefused', async () => {
      const get = vi.fn(() => Promise.reject(refused()))
      setApiClient(apiReturning(get))
      const session = useSessionStore()

      await session.load()

      expect(session.status).toBe('error')
      expect(session.isPlatform).toBe(false)
      expect(session.accessRefused).toBe(true)
      expect(session.error?.status).toBe(403)
      expect(session.error?.handled).toBe(true)
    })

    it('Load_ServerErrorOnProfile_DoesNotTryThePlatformProfile', async () => {
      const get = vi.fn(() => Promise.reject(new ApiError({ status: 500, code: '', title: 'Failed.', correlationId: null })))
      setApiClient(apiReturning(get))
      const session = useSessionStore()

      await session.load()

      expect(get).toHaveBeenCalledTimes(1)
      expect(session.accessRefused).toBe(false)
    })

    it('Load_CrossTenantView_HoldsTheReadCodesWithTheAdminPortal_AndAppliesTheTenantsBranding', async () => {
      const viewing = sampleMe({
        userId: '00000000-0000-4000-8000-0000000000e1',
        email: '',
        displayName: '',
        roles: [],
        permissions: ['audit.view', 'content.view'],
        branding: { productName: 'Alpha Admin', primaryColour: '#000099', accentColour: '#2f5aa8', hasLogo: false, hasFavicon: false, version: 1 },
        isCrossTenant: true,
        crossTenant: {
          selectionId: '00000000-0000-4000-8000-0000000000f1',
          tenantId: '00000000-0000-4000-8000-0000000000c1',
          tenantCode: 'ALPHA',
          tenantName: 'Alpha Brokers',
          expiresAt: '2026-11-05T09:00:00Z',
        },
      })
      const get = vi.fn((path: string) => Promise.resolve(path === '/api/me' ? viewing : platformMe))
      setApiClient(apiReturning(get as ApiClient['get']))
      const session = useSessionStore()

      await session.load()

      expect(get.mock.calls.map(([path]) => path)).toEqual(['/api/me', '/api/platform/me'])
      expect(session.isPlatform).toBe(true)
      expect(session.crossTenant?.tenantName).toBe('Alpha Brokers')
      expect(session.hasAnyPermission(['content.view'])).toBe(true)
      expect(session.hasAnyPermission(['tenant.manage'])).toBe(true)
      expect(session.hasAnyPermission(['case.update', 'system.access'])).toBe(false)
      expect(session.displayName).toBe('Platform administrator')
      expect(useBrandingStore().productLabel).toBe('Alpha Admin')
    })

    it('Load_AfterTheViewEnds_DropsTheTenantAndItsBranding', async () => {
      let viewing = true
      const get = vi.fn((path: string) => {
        if (path === '/api/me') {
          return viewing
            ? Promise.resolve(
                sampleMe({
                  permissions: ['content.view'],
                  branding: { productName: 'Alpha Admin', primaryColour: '#000099', accentColour: '#2f5aa8', hasLogo: false, hasFavicon: false, version: 1 },
                  isCrossTenant: true,
                  crossTenant: { selectionId: 's', tenantId: 't', tenantCode: 'ALPHA', tenantName: 'Alpha Brokers', expiresAt: '2026-11-05T09:00:00Z' },
                }),
              )
            : Promise.reject(refused())
        }
        return Promise.resolve(platformMe)
      })
      setApiClient(apiReturning(get as ApiClient['get']))
      const session = useSessionStore()
      await session.load()

      viewing = false
      await session.load()

      expect(session.crossTenant).toBeNull()
      expect(session.isPlatform).toBe(true)
      expect(session.hasAnyPermission(['content.view'])).toBe(false)
      expect(useBrandingStore().productLabel).not.toBe('Alpha Admin')
    })

    it('Clear_PlatformSession_ForgetsIt', async () => {
      const get = vi.fn((path: string) => (path === '/api/me' ? Promise.reject(refused()) : Promise.resolve(platformMe)))
      setApiClient(apiReturning(get as ApiClient['get']))
      const session = useSessionStore()
      await session.load()

      session.clear()

      expect(session.isPlatform).toBe(false)
      expect(session.status).toBe('signed-out')
    })
  })
})

import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, setApiClient, type ApiClient } from '../api/client'
import type { AuthService } from '../auth/auth'
import { REAUTHENTICATION_KEY } from '../session/signOut'
import { useSessionStore, type MeView } from '../stores/session'
import { fakeAuth, sampleMe } from '../test/session'
import { installSessionGuard } from './guard'
import { createAppRouter } from './index'

function api(get: () => Promise<unknown>): ApiClient {
  const unused = vi.fn(() => Promise.reject(new Error('not used')))
  return { get: get as ApiClient['get'], post: unused, postForm: unused, put: unused, delete: unused, getBlob: unused, download: unused, downloadPost: unused }
}

function setup(options: { auth?: AuthService; me?: MeView; get?: () => Promise<unknown> } = {}) {
  const auth = options.auth ?? fakeAuth()
  const get = vi.fn(options.get ?? (() => Promise.resolve(options.me ?? sampleMe())))
  setApiClient(api(get))
  const session = useSessionStore()
  const router = createAppRouter(createMemoryHistory())
  installSessionGuard(router, { auth, session })
  return { router, session, get }
}

describe('session guard', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('Guard_NotSignedIn_GoesToSignInWithReturnPath', async () => {
    const { router, get } = setup({ auth: fakeAuth({ isSignedIn: () => false }) })

    await router.push('/cases?status=open')

    expect(router.currentRoute.value.name).toBe('sign-in')
    expect(router.currentRoute.value.query['returnTo']).toBe('/cases?status=open')
    expect(get).not.toHaveBeenCalled()
  })

  it.each(['/sign-in', '/activate', '/no/such/page'])('Guard_PublicRoute_%s_OpensWithoutSignIn', async (path) => {
    const { router, get } = setup({ auth: fakeAuth({ isSignedIn: () => false }) })

    await router.push(path)

    expect(router.currentRoute.value.path).toBe(path)
    expect(get).not.toHaveBeenCalled()
  })

  it('Guard_SignedInOpensSignIn_GoesToReturnPath', async () => {
    const { router } = setup()

    await router.push('/sign-in?returnTo=/policies')

    expect(router.currentRoute.value.path).toBe('/policies')
  })

  it('Guard_SignedIn_LoadsProfileOnceAndOpensRoute', async () => {
    const { router, get } = setup()

    await router.push('/cases')
    await router.push('/tasks')

    expect(router.currentRoute.value.name).toBe('tasks')
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('Guard_MissingPermission_ShowsNotPermitted', async () => {
    const { router } = setup({ me: sampleMe({ permissions: ['system.access', 'content.view'] }) })

    await router.push('/admin')

    expect(router.currentRoute.value.name).toBe('not-permitted')
  })

  it('E01_R32_Guard_TenantUserOpensTheAdminPortal_ShowsNotPermittedAndReportsTheAttemptToTheApi', async () => {
    const refused = new ApiError({ status: 403, code: 'permission.not-granted', title: 'Not permitted.', correlationId: 'c1' })
    const me = sampleMe({ permissions: ['system.access', 'admin.users'] })
    const { router, get } = setup({ get: () => Promise.resolve(me) })
    get.mockImplementation((path?: unknown) => (path === '/api/platform/me' ? Promise.reject(refused) : Promise.resolve(me)))

    await router.push('/platform')

    expect(router.currentRoute.value.name).toBe('not-permitted')
    expect(router.currentRoute.value.query['area']).toBe('admin-portal')
    expect(get).toHaveBeenCalledWith('/api/platform/me')
  })

  it('E01_R32_Guard_MissingAnotherPermission_DoesNotCallThePlatformProfile', async () => {
    const { router, get } = setup({ me: sampleMe({ permissions: ['system.access', 'content.view'] }) })

    await router.push('/admin')

    expect(router.currentRoute.value.name).toBe('not-permitted')
    expect(router.currentRoute.value.query['area']).toBeUndefined()
    expect(get).not.toHaveBeenCalledWith('/api/platform/me')
  })

  it('Guard_NewCaseWithoutCaseCreate_ShowsNotPermitted', async () => {
    const { router } = setup({ me: sampleMe({ permissions: ['system.access', 'content.view'] }) })

    await router.push('/cases/new')

    expect(router.currentRoute.value.name).toBe('not-permitted')
  })

  it('Guard_NewCaseWithCaseCreate_OpensTheWizard', async () => {
    const { router } = setup({ me: sampleMe({ permissions: ['system.access', 'content.view', 'case.create'] }) })

    await router.push('/cases/new')

    expect(router.currentRoute.value.name).toBe('case-new')
  })

  it.each(['/admin/users', '/admin/users/new', '/admin/users/00000000-0000-4000-8000-0000000000a1'])(
    'Guard_UserAdministrationWithoutAdminUsers_%s_ShowsNotPermitted',
    async (path) => {
      const { router } = setup({ me: sampleMe({ permissions: ['system.access', 'audit.view'] }) })

      await router.push(path)

      expect(router.currentRoute.value.name).toBe('not-permitted')
    },
  )

  it.each([
    ['/admin', 'administration'],
    ['/admin/users', 'admin-users'],
    ['/admin/users/new', 'admin-user-new'],
    ['/admin/users/00000000-0000-4000-8000-0000000000a1', 'admin-user'],
  ])('Guard_UserAdministrationWithAdminUsers_%s_Opens', async (path, name) => {
    const { router } = setup({ me: sampleMe({ permissions: ['system.access', 'admin.users'] }) })

    await router.push(path)

    expect(router.currentRoute.value.name).toBe(name)
  })

  it('Guard_FirstArrivalAtHome_RedirectsToLandingScreenOnce', async () => {
    const { router, session } = setup({ me: sampleMe({ landingScreen: 'reporting' }) })
    session.expectLanding()

    await router.push('/')
    expect(router.currentRoute.value.path).toBe('/reports')

    await router.push('/')
    expect(router.currentRoute.value.path).toBe('/')
  })

  it('Guard_CaseTaskLanding_OpensItsViewWithTheQuery', async () => {
    const { router, session } = setup({ me: sampleMe({ landingScreen: 'my-cases-dashboard', permissions: ['system.access', 'dashboard.progress.view'] }) })
    session.expectLanding()

    await router.push('/')

    expect(router.currentRoute.value.path).toBe('/dashboards/case-task')
    expect(router.currentRoute.value.query).toEqual({ view: 'own' })
  })

  it('Guard_FirstArrivalElsewhere_KeepsRequestedPage', async () => {
    const { router, session } = setup({ me: sampleMe({ landingScreen: 'reporting' }) })
    session.expectLanding()

    await router.push('/cases')

    expect(router.currentRoute.value.path).toBe('/cases')
  })

  it('Guard_ReloadAtHomeWithoutNewSignIn_OpensDashboard', async () => {
    const { router } = setup({ me: sampleMe({ landingScreen: 'reporting' }) })

    await router.push('/')

    expect(router.currentRoute.value.path).toBe('/')
  })

  it('Guard_NotFoundWhileSignedIn_LoadsProfileForBanner', async () => {
    const { router, session } = setup()

    await router.push('/no/such/page')

    expect(router.currentRoute.value.name).toBe('not-found')
    expect(session.status).toBe('ready')
  })

  it('Guard_ProfileFailed_LetsAppShowRetryableError', async () => {
    const { router, session } = setup({ get: () => Promise.reject(new ApiError({ status: 500, code: '', title: 'x', correlationId: null })) })

    await router.push('/cases')

    expect(router.currentRoute.value.name).toBe('cases')
    expect(session.status).toBe('error')
  })

  it('Guard_RefusalAlreadyHandled_AbortsNavigation', async () => {
    const refused = new ApiError({ status: 401, code: 'session.expired', title: 'x', correlationId: null })
    refused.handled = true
    const { router } = setup({ get: () => Promise.reject(refused) })

    await router.push('/cases')

    expect(router.currentRoute.value.path).toBe('/')
    expect(router.currentRoute.value.name).toBeUndefined()
  })

  it('Guard_ProfileLoaded_ClearsReauthenticationLoopGuard', async () => {
    window.sessionStorage.setItem(REAUTHENTICATION_KEY, String(Date.now()))
    const { router } = setup()

    await router.push('/cases')

    expect(window.sessionStorage.getItem(REAUTHENTICATION_KEY)).toBeNull()
  })

  it.each(['/platform', '/platform/tenants/new', '/platform/tenants/00000000-0000-4000-8000-0000000000c1/catalogue'])('Guard_PlatformRoute_%s_NeedsTenantManage', async (path) => {
    const tenantUser = setup({ me: sampleMe({ permissions: ['system.access', 'admin.users'] }) })
    await tenantUser.router.push(path)
    expect(tenantUser.router.currentRoute.value.name).toBe('not-permitted')

    setActivePinia(createPinia())
    const platformUser = setup({ me: sampleMe({ permissions: ['tenant.manage'] }) })
    await platformUser.router.push(path)
    expect(platformUser.router.currentRoute.value.path).toBe(path)
  })

  it('Guard_PlatformUser_OpensPlatformAndLandsThere', async () => {
    const refused = new ApiError({ status: 403, code: 'permission.not-granted', title: 'Not permitted.', correlationId: 'c1' })
    const platformMe = { userId: 'u', permissions: ['tenant.manage'], isPlatformUser: true, landingScreen: 'platform' }
    const { router, session } = setup({ get: () => Promise.resolve(null) })
    setApiClient(api(vi.fn((path: string) => (path === '/api/me' ? Promise.reject(refused) : Promise.resolve(platformMe))) as never))
    session.expectLanding()

    await router.push('/')

    expect(router.currentRoute.value.path).toBe('/platform')
  })

  it('Guard_ProfileAndPlatformProfileRefused_ShowsNotPermitted', async () => {
    const refused = new ApiError({ status: 403, code: 'permission.not-granted', title: 'Not permitted.', correlationId: 'c1' })
    const { router } = setup({ get: () => Promise.reject(refused) })

    await router.push('/cases')

    expect(router.currentRoute.value.name).toBe('not-permitted')
  })
})

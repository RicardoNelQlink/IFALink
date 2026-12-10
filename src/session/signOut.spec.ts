import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { createAppRouter } from '../router'
import { installFakeApi, problem } from '../test/api'
import { fakeAuth, sampleMe, seedSession, type Mocked } from '../test/session'
import type { AuthService } from '../auth/auth'
import { ACTIVATION_KEY } from '../auth/activation'
import { RETURN_TO_KEY } from '../auth/auth'
import { clearSignInState, createSessionActions, REAUTHENTICATION_KEY, SIGN_IN_NOTICE_KEY, takeNotice } from './signOut'

function seedSignInState(): void {
  window.sessionStorage.setItem(ACTIVATION_KEY, '{"token":"test-activation-token-0002","confirmed":true}')
  window.sessionStorage.setItem(RETURN_TO_KEY, '/cases')
  window.sessionStorage.setItem(REAUTHENTICATION_KEY, '1')
}

function signInStateLeft(): (string | null)[] {
  return [ACTIVATION_KEY, RETURN_TO_KEY, REAUTHENTICATION_KEY].map((key) => window.sessionStorage.getItem(key)).filter((value) => value !== null)
}

function refusal(status: number, code: string): ApiError {
  return new ApiError({ status, code, title: 'Refused.', correlationId: null })
}

async function setup(auth: Mocked<AuthService> = fakeAuth(), now = () => 1_000_000) {
  const session = seedSession()
  const router = createAppRouter(createMemoryHistory())
  await router.push('/cases')
  const announceSignOut = vi.fn()
  const actions = createSessionActions({
    auth,
    router,
    session,
    announceSignOut,
    currentPath: () => '/cases/42?tab=tasks',
    now,
  })
  return { actions, auth, router, session, announceSignOut }
}

describe('session actions', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('SignOut_DuringACrossTenantView_EndsTheViewFirst', async () => {
    const api = installFakeApi(() => undefined)
    const { actions, auth, session } = await setup()
    session.me = sampleMe({
      isCrossTenant: true,
      crossTenant: { selectionId: 's1', tenantId: 't1', tenantCode: 'ALPHA', tenantName: 'Alpha Brokers', expiresAt: '2026-11-05T09:00:00Z' },
    })

    await actions.signOut('signed-out')

    expect(api.post).toHaveBeenCalledWith('/api/platform/tenant-selection/end', { reason: 'SignedOut' })
    expect(auth.signOut).toHaveBeenCalled()
  })

  it('SignOut_EndingTheViewFails_StillSignsOut', async () => {
    installFakeApi(() => {
      throw problem(500, '', 'Failed.')
    })
    const { actions, auth, session } = await setup()
    session.me = sampleMe({
      isCrossTenant: true,
      crossTenant: { selectionId: 's1', tenantId: 't1', tenantCode: 'ALPHA', tenantName: 'Alpha Brokers', expiresAt: '2026-11-05T09:00:00Z' },
    })

    await actions.signOut('signed-out')

    expect(auth.signOut).toHaveBeenCalled()
  })

  it('SignOut_TenantUser_DoesNotTouchTheSelection', async () => {
    const api = installFakeApi(() => undefined)
    const { actions } = await setup()

    await actions.signOut('signed-out')

    expect(api.post).not.toHaveBeenCalled()
  })

  it('Refusal_SessionExpired_SignsInAgainWithPromptLogin', async () => {
    const { actions, auth } = await setup()
    const error = refusal(401, 'session.expired')

    await actions.onRefusal(error, { method: 'GET', path: '/api/me' })

    expect(auth.signIn).toHaveBeenCalledWith({ returnTo: '/cases/42?tab=tasks', prompt: 'login' })
    expect(error.handled).toBe(true)
    expect(window.sessionStorage.getItem(REAUTHENTICATION_KEY)).toBe('1000000')
  })

  it('Refusal_SessionExpiredAgainRightAfterSigningIn_EndsSessionInsteadOfLooping', async () => {
    window.sessionStorage.setItem(REAUTHENTICATION_KEY, String(1_000_000 - 30_000))
    const { actions, auth, router, session } = await setup()
    const error = refusal(401, 'session.expired')

    await actions.onRefusal(error, { method: 'GET', path: '/api/me' })

    expect(auth.signIn).not.toHaveBeenCalled()
    expect(auth.forget).toHaveBeenCalled()
    expect(error.handled).toBe(true)
    expect(session.status).toBe('signed-out')
    expect(router.currentRoute.value.name).toBe('sign-in')
    expect(takeNotice()).toBe('expired')
    expect(window.sessionStorage.getItem(REAUTHENTICATION_KEY)).toBeNull()
  })

  it('Refusal_SessionExpiredAfterTheWindow_SignsInAgain', async () => {
    window.sessionStorage.setItem(REAUTHENTICATION_KEY, String(1_000_000 - 3 * 60_000))
    const { actions, auth } = await setup()

    await actions.onRefusal(refusal(401, 'session.expired'), { method: 'GET', path: '/api/me' })

    expect(auth.signIn).toHaveBeenCalledWith({ returnTo: '/cases/42?tab=tasks', prompt: 'login' })
  })

  it('Refusal_InvalidToken_SignsInAgainOnce', async () => {
    const { actions, auth } = await setup()
    const error = refusal(401, 'authentication.invalid-token')

    await actions.onRefusal(error, { method: 'GET', path: '/api/me' })

    expect(auth.signIn).toHaveBeenCalledWith({ returnTo: '/cases/42?tab=tasks' })
    expect(window.sessionStorage.getItem(REAUTHENTICATION_KEY)).toBe('1000000')
  })

  it('Refusal_InvalidTokenRightAfterSigningIn_StopsInsteadOfLooping', async () => {
    window.sessionStorage.setItem(REAUTHENTICATION_KEY, String(1_000_000 - 30_000))
    const { actions, auth, router, session } = await setup()

    await actions.onRefusal(refusal(401, 'authentication.required'), { method: 'GET', path: '/api/me' })

    expect(auth.signIn).not.toHaveBeenCalled()
    expect(auth.forget).toHaveBeenCalled()
    expect(session.status).toBe('signed-out')
    expect(router.currentRoute.value.name).toBe('sign-in')
    expect(takeNotice()).toBe('failed')
  })

  it.each([
    [401, 'identity.unknown', 'unknown'],
    [403, 'user.inactive', 'inactive'],
    [403, 'tenant.suspended', 'suspended'],
    [403, 'tenant.deactivated', 'deactivated'],
  ])('Refusal_%s_%s_EndsSessionLocallyWithNotice', async (status, code, notice) => {
    const { actions, auth, router, session } = await setup()

    await actions.onRefusal(refusal(status, code), { method: 'GET', path: '/api/me' })

    expect(auth.forget).toHaveBeenCalled()
    expect(auth.signIn).not.toHaveBeenCalled()
    expect(session.me).toBeNull()
    expect(router.currentRoute.value.name).toBe('sign-in')
    expect(window.sessionStorage.getItem(SIGN_IN_NOTICE_KEY)).toBe(notice)
  })

  it('Refusal_PermissionOnRead_ShowsNotPermitted', async () => {
    const { actions, router } = await setup()
    const error = refusal(403, 'permission.not-granted')

    await actions.onRefusal(error, { method: 'GET', path: '/api/admin/users' })

    expect(router.currentRoute.value.name).toBe('not-permitted')
    expect(error.handled).toBe(true)
  })

  it('Refusal_PermissionOnAReadThatAskedForAnInlineRefusal_StaysOnTheScreen', async () => {
    const { actions, router } = await setup()
    const error = refusal(403, 'permission.not-granted')

    await actions.onRefusal(error, { method: 'GET', path: '/api/tasks/t1/assignee-candidates?limit=25&search=Ann', refusal: 'inline' })

    expect(router.currentRoute.value.name).toBe('cases')
    expect(error.handled).toBe(false)
  })

  it('Refusal_PermissionOnProfile_IsLeftToTheSessionStore', async () => {
    const { actions, router } = await setup()
    const error = refusal(403, 'permission.not-granted')

    await actions.onRefusal(error, { method: 'GET', path: '/api/me' })

    expect(router.currentRoute.value.name).toBe('cases')
    expect(error.handled).toBe(false)
  })

  it('E01_R32_Refusal_PermissionOnPlatformProfile_IsLeftToTheCaller', async () => {
    const { actions, router } = await setup()
    const error = refusal(403, 'permission.not-granted')

    await actions.onRefusal(error, { method: 'GET', path: '/api/platform/me' })

    expect(router.currentRoute.value.name).toBe('cases')
    expect(error.handled).toBe(false)
  })

  it('Refusal_PermissionOnAction_StaysOnScreen', async () => {
    const { actions, router } = await setup()
    const error = refusal(403, 'permission.not-granted')

    await actions.onRefusal(error, { method: 'POST', path: '/api/cases' })

    expect(router.currentRoute.value.name).toBe('cases')
    expect(error.handled).toBe(false)
  })

  it('SignOut_ClearsActivationReturnPathAndLoopGuard', async () => {
    const { actions } = await setup()
    seedSignInState()

    await actions.signOut('idle')

    expect(signInStateLeft()).toEqual([])
  })

  it('EndLocally_ClearsActivationReturnPathAndLoopGuard', async () => {
    const { actions } = await setup()
    seedSignInState()

    await actions.endLocally('signed-out')

    expect(signInStateLeft()).toEqual([])
  })

  it('ClearSignInState_LeavesOtherKeys', () => {
    seedSignInState()
    window.sessionStorage.setItem(SIGN_IN_NOTICE_KEY, 'idle')

    clearSignInState()

    expect(signInStateLeft()).toEqual([])
    expect(window.sessionStorage.getItem(SIGN_IN_NOTICE_KEY)).toBe('idle')
  })

  it('SignOut_TellsOtherTabsClearsSessionAndEndsEntraSession', async () => {
    const { actions, auth, session, announceSignOut } = await setup()

    await actions.signOut('signed-out')

    expect(announceSignOut).toHaveBeenCalledWith('signed-out')
    expect(session.status).toBe('signed-out')
    expect(auth.signOut).toHaveBeenCalled()
    expect(takeNotice()).toBe('signed-out')
    expect(takeNotice()).toBeNull()
  })
})

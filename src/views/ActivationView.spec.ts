import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { ApiError, setApiClient, type ApiClient } from '../api/client'
import { readPendingActivation, writePendingActivation } from '../auth/activation'
import { RETURN_TO_KEY, setAuth, type AuthService } from '../auth/auth'
import { REAUTHENTICATION_KEY } from '../session/signOut'
import { createAppRouter } from '../router'
import { fakeAuth, type Mocked } from '../test/session'
import ActivationView from './ActivationView.vue'
import { nextNavigation, preloadRoutes } from '../test/router'

const TOKEN = 'test-activation-token-0001'

function api(post: () => Promise<unknown>) {
  const unused = vi.fn(() => Promise.reject(new Error('not used')))
  const postSpy = vi.fn(post)
  setApiClient({ get: unused, post: postSpy as ApiClient['post'], postForm: unused, put: unused, delete: unused, getBlob: unused, download: unused, downloadPost: unused })
  return postSpy
}

async function mountPage(auth: Mocked<AuthService>) {
  const pinia = createPinia()
  setActivePinia(pinia)
  setAuth(auth)
  const router = createAppRouter(createMemoryHistory())
  await router.push('/activate')
  await router.isReady()
  // The page navigates on its own once it is mounted, so the navigation is taken before it mounts.
  const navigated = nextNavigation(router)
  const wrapper = mount(ActivationView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, router, navigated }
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes('/'))

describe('ActivationView', () => {
  it('Activation_NoToken_ExplainsAndLinksToSignIn', async () => {
    const { wrapper } = await mountPage(fakeAuth({ isSignedIn: () => false }))

    expect(wrapper.text()).toContain('There is no invitation to activate')
    expect(wrapper.get('a').attributes('href')).toBe('/sign-in')
  })

  it('Activation_TokenNotConfirmed_AsksToContinueEvenWhenSignedIn', async () => {
    writePendingActivation({ token: TOKEN, confirmed: false })
    const post = api(() => Promise.resolve(undefined))

    const { wrapper } = await mountPage(fakeAuth())

    expect(post).not.toHaveBeenCalled()
    expect(wrapper.get('button').text()).toBe('Continue with Microsoft')
  })

  it('Activation_Continue_ConfirmsAndSignsInChoosingAccount', async () => {
    writePendingActivation({ token: TOKEN, confirmed: false })
    const auth = fakeAuth({ isSignedIn: () => false })
    const { wrapper } = await mountPage(auth)

    await wrapper.get('button').trigger('click')

    expect(readPendingActivation()).toEqual({ token: TOKEN, confirmed: true })
    expect(auth.signIn).toHaveBeenCalledWith({ returnTo: '/activate', prompt: 'select_account' })
  })

  it('Activation_ReturnedSignedIn_PostsTokenInBodyAndOpensHome', async () => {
    writePendingActivation({ token: TOKEN, confirmed: true })
    window.sessionStorage.setItem(RETURN_TO_KEY, '/cases')
    window.sessionStorage.setItem(REAUTHENTICATION_KEY, '1')
    const post = api(() => Promise.resolve(undefined))

    const { router, navigated } = await mountPage(fakeAuth())

    expect(post).toHaveBeenCalledWith('/api/activation', { token: TOKEN })
    expect(readPendingActivation()).toBeNull()
    expect(window.sessionStorage.getItem(RETURN_TO_KEY)).toBeNull()
    expect(window.sessionStorage.getItem(REAUTHENTICATION_KEY)).toBeNull()
    await navigated
    expect(router.currentRoute.value.path).toBe('/')
  })

  it.each([
    [409, 'activation.expired', 'This activation link has expired. Ask your administrator to send a new one.'],
    [409, 'activation.revoked', 'This activation link has been withdrawn. Ask your administrator to send a new one.'],
    [404, 'activation.invalid', 'This activation link is not valid.'],
  ])('Activation_Refused_%s_%s_ShowsMessageAndForgetsToken', async (status, code, title) => {
    writePendingActivation({ token: TOKEN, confirmed: true })
    window.sessionStorage.setItem(RETURN_TO_KEY, '/cases')
    window.sessionStorage.setItem(REAUTHENTICATION_KEY, '1')
    api(() => Promise.reject(new ApiError({ status, code, title, correlationId: null })))

    const { wrapper } = await mountPage(fakeAuth())

    expect(wrapper.get('[role="alert"]').text()).toBe(title)
    expect(readPendingActivation()).toBeNull()
    expect(window.sessionStorage.getItem(RETURN_TO_KEY)).toBeNull()
    expect(window.sessionStorage.getItem(REAUTHENTICATION_KEY)).toBeNull()
  })

  it('Activation_RateLimited_ShowsRetryAndKeepsToken', async () => {
    writePendingActivation({ token: TOKEN, confirmed: true })
    const post = api(() =>
      Promise.reject(new ApiError({ status: 429, code: 'activation.rate-limited', title: 'Too many activation attempts. Wait a minute and try again.', correlationId: 'c1' })),
    )

    const { wrapper } = await mountPage(fakeAuth())

    expect(wrapper.get('[role="alert"]').text()).toContain('Too many activation attempts')
    expect(readPendingActivation()).not.toBeNull()
    post.mockResolvedValueOnce(undefined)
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(post).toHaveBeenCalledTimes(2)
    expect(readPendingActivation()).toBeNull()
  })

  it('Activation_EmailMismatch_ShowsMessageWithoutAddressAndKeepsToken', async () => {
    writePendingActivation({ token: TOKEN, confirmed: true })
    api(() => Promise.reject(new ApiError({ status: 403, code: 'activation.email-mismatch', title: 'Refused.', correlationId: null })))

    const { wrapper } = await mountPage(fakeAuth())

    const text = wrapper.get('[role="alert"]').text()
    expect(text).toContain('sent to a different e-mail address')
    expect(text).not.toContain('@')
    expect(readPendingActivation()).toEqual({ token: TOKEN, confirmed: true })
  })

  it('Activation_EmailMismatch_SwitchAccountForgetsSignInAndChoosesAccount', async () => {
    writePendingActivation({ token: TOKEN, confirmed: true })
    api(() => Promise.reject(new ApiError({ status: 403, code: 'activation.email-mismatch', title: 'Refused.', correlationId: null })))
    const auth = fakeAuth()
    const { wrapper } = await mountPage(auth)

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(auth.forget).toHaveBeenCalled()
    expect(auth.signIn).toHaveBeenCalledWith({ returnTo: '/activate', prompt: 'select_account' })
    expect(readPendingActivation()).toEqual({ token: TOKEN, confirmed: true })
  })

  it('Activation_EmailMissing_AsksToContactAdministratorAndKeepsToken', async () => {
    writePendingActivation({ token: TOKEN, confirmed: true })
    api(() => Promise.reject(new ApiError({ status: 403, code: 'activation.email-missing', title: 'Refused.', correlationId: null })))

    const { wrapper } = await mountPage(fakeAuth())

    expect(wrapper.get('[role="alert"]').text()).toContain('did not provide an e-mail address')
    expect(wrapper.text()).toContain('Contact your administrator')
    expect(readPendingActivation()).not.toBeNull()
  })
})

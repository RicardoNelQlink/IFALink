import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, setApiClient, type ApiClient } from '../api/client'
import { setAuth } from '../auth/auth'
import { createAppRouter } from '../router'
import { rememberNotice } from '../session/signOut'
import { useBrandingStore } from '../stores/branding'
import { fakeAuth } from '../test/session'
import SignInView from './SignInView.vue'

function api(get: () => Promise<unknown>) {
  const unused = vi.fn(() => Promise.reject(new Error('not used')))
  const getSpy = vi.fn(get)
  const client: ApiClient = { get: getSpy as ApiClient['get'], post: unused, postForm: unused, put: unused, delete: unused, getBlob: unused, download: unused, downloadPost: unused }
  setApiClient(client)
  return getSpy
}

async function mountPage(path = '/sign-in') {
  const pinia = createPinia()
  setActivePinia(pinia)
  const auth = fakeAuth({ isSignedIn: () => false })
  setAuth(auth)
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const wrapper = mount(SignInView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return { wrapper, auth }
}

describe('SignInView', () => {
  it('SignIn_HostHasBranding_ShowsTenantNameAndColours', async () => {
    const get = api(() => Promise.resolve({ productName: 'IFAnet Admin', primaryColour: '#000099', accentColour: '#2f5aa8' }))

    const { wrapper } = await mountPage()

    expect(get).toHaveBeenCalledWith(`/api/branding?hostname=${window.location.hostname}`, { anonymous: true })
    expect(wrapper.get('h1').text()).toBe('Sign in to IFAnet Admin')
    expect(useBrandingStore().lightColours['bg-nav']).toBe('#000099')
  })

  it('SignIn_NoBrandingForHost_FallsBackToNeutralIfalink', async () => {
    api(() => Promise.reject(new ApiError({ status: 404, code: 'branding.not-found', title: 'x', correlationId: null })))

    const { wrapper } = await mountPage()

    expect(wrapper.get('h1').text()).toBe('Sign in to IFALink')
    expect(useBrandingStore().lightColours).toEqual({})
  })

  it('SignIn_ApiUnreachable_FallsBackToNeutralIfalink', async () => {
    api(() => Promise.reject(new ApiError({ status: 0, code: 'network.unreachable', title: 'x', correlationId: null })))

    const { wrapper } = await mountPage()

    expect(wrapper.get('h1').text()).toBe('Sign in to IFALink')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('SignIn_BrandingLoading_ShowsBusyCard', async () => {
    api(() => new Promise(() => undefined))

    const { wrapper } = await mountPage()

    expect(wrapper.get('section').attributes('aria-busy')).toBe('true')
    expect(wrapper.get('h1').text()).toBe('Sign in')
  })

  it('SignIn_ButtonClicked_StartsSignInWithReturnPath', async () => {
    api(() => Promise.reject(new Error('none')))
    const { wrapper, auth } = await mountPage('/sign-in?returnTo=/cases')

    await wrapper.get('button.sign-in__button').trigger('click')

    expect(auth.signIn).toHaveBeenCalledWith({ returnTo: '/cases' })
    expect(wrapper.get('button.sign-in__button').attributes('disabled')).toBeDefined()
  })

  it('SignIn_AfterIdleSignOut_ShowsNoticeOnce', async () => {
    api(() => Promise.reject(new Error('none')))
    rememberNotice('idle')

    const { wrapper } = await mountPage()

    expect(wrapper.get('[role="status"]').text()).toContain('no activity')
    const again = await mountPage()
    expect(again.wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('SignIn_AfterUnknownIdentity_LetsUserChooseAnotherAccount', async () => {
    api(() => Promise.reject(new Error('none')))
    rememberNotice('unknown')
    const { wrapper, auth } = await mountPage()

    await wrapper.get('button.sign-in__button').trigger('click')

    expect(auth.signIn).toHaveBeenCalledWith({ returnTo: '/', prompt: 'select_account' })
  })

  it('FR01_4b_01f_AfterUnknownIdentity_SaysAccountsAreByInvitationAndNamesTheSystemAdministrator', async () => {
    api(() => Promise.reject(new Error('none')))
    rememberNotice('unknown')

    const { wrapper } = await mountPage()

    const notice = wrapper.get('[role="status"]').text()
    expect(notice).toContain('not linked to an IFALink user')
    expect(notice).toContain('created by invitation only')
    expect(notice).toContain('ask your System Administrator to invite you')
    expect(wrapper.get('button.sign-in__button').text()).toBe('Sign in with another account')
    expect(wrapper.text()).toContain('Need help? Contact your System Administrator.')
  })

  it('FR01_4_01d_AfterInactiveAccount_NamesTheSystemAdministratorAndSaysNothingWasDeleted', async () => {
    api(() => Promise.reject(new Error('none')))
    rememberNotice('inactive')

    const { wrapper } = await mountPage()

    const notice = wrapper.get('[role="status"]').text()
    expect(notice).toContain('Your account is not active. Ask your System Administrator if you think it should be.')
    expect(notice).toContain('nothing has been deleted')
    expect(wrapper.get('button.sign-in__button').text()).toBe('Sign in with another account')
  })

  it('SignIn_NoNotice_ButtonSaysSignIn', async () => {
    api(() => Promise.reject(new Error('none')))

    const { wrapper } = await mountPage()

    expect(wrapper.get('button.sign-in__button').text()).toBe('Sign in')
  })
})

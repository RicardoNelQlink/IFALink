import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { INVITED, TENANT_A } from './fixtures'
import { useIssuedAdministratorLinkStore } from './issuedAdministratorLink'
import TenantOnboardView from './TenantOnboardView.vue'
import { nextNavigation, preloadRoutes } from '../../test/router'

const mounted: VueWrapper[] = []

async function open() {
  const router = createAppRouter(createMemoryHistory())
  await router.push('/platform/tenants/new')
  const wrapper = mount(TenantOnboardView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  mounted.push(wrapper)
  return { wrapper, router }
}

async function fill(wrapper: VueWrapper, label: string, value: string): Promise<void> {
  const field = wrapper.findAll('label').find((item) => item.text().startsWith(label))
  await wrapper.get(`#${field?.attributes('for') ?? 'missing'}`).setValue(value)
}

async function fillAll(wrapper: VueWrapper): Promise<void> {
  await fill(wrapper, 'Tenant code', 'alpha')
  await fill(wrapper, 'Tenant name', ' Alpha Brokers ')
  await fill(wrapper, 'Sign-in host name', 'Alpha.Example.org')
  await fill(wrapper, 'First name', 'Fay')
  await fill(wrapper, 'Surname', 'Example')
  await fill(wrapper, 'Email address', 'first.admin@example.org')
}

function summary(wrapper: VueWrapper) {
  return wrapper.get('.error-summary')
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes('/platform'))

describe('TenantOnboardView', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['tenant.manage'] }))
  })

  it('Onboard_EmptyForm_SendsNothing_AndTheSummaryListsEachProblemInFieldOrder_AndTakesFocus', async () => {
    const api = installFakeApi(() => ({}))
    const { wrapper } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).not.toHaveBeenCalled()
    const items = summary(wrapper).findAll('li').map((item) => item.text())
    expect(items).toEqual([
      'Enter the tenant code.',
      'Enter the tenant name.',
      'Enter the sign-in host name.',
      'Enter the first name.',
      'Enter the surname.',
      'Enter the display name.',
      'Enter the email address.',
    ])
    expect(summary(wrapper).get('h2').text()).toBe('There is a problem')
    expect(document.activeElement).toBe(summary(wrapper).element)
    // Each field is marked beside it too.
    expect(wrapper.get('#field-code').attributes('aria-invalid')).toBe('true')
  })

  it('Onboard_ASummaryLink_MovesFocusToItsField', async () => {
    installFakeApi(() => ({}))
    const { wrapper } = await open()
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const link = summary(wrapper).findAll('a').find((item) => item.text() === 'Enter the email address.')
    expect(link?.attributes('href')).toBe('#field-administrator-email')
    await link?.trigger('click')

    expect(document.activeElement).toBe(wrapper.get('#field-administrator-email').element)
  })

  it('Onboard_AFieldLeftWithAWrongValue_IsMarkedAtOnce_AndAnUntouchedEmptyFieldIsNot', async () => {
    installFakeApi(() => ({}))
    const { wrapper } = await open()

    await fill(wrapper, 'Sign-in host name', 'https://portal')
    await wrapper.get('#field-hostname').trigger('blur')
    await wrapper.get('#field-code').trigger('blur')

    expect(wrapper.text()).toContain('Enter the sign-in host name as a full host name, such as portal.ifanet.co.za, without https:// or a path.')
    expect(wrapper.get('#field-code').attributes('aria-invalid')).toBe('false')
    expect(wrapper.find('.error-summary').exists()).toBe(false)

    // Put right, the mark goes as the field is left.
    await fill(wrapper, 'Sign-in host name', 'portal.example.org')
    await wrapper.get('#field-hostname').trigger('blur')
    expect(wrapper.get('#field-hostname').attributes('aria-invalid')).toBe('false')
  })

  it('Onboard_DisplayName_FollowsTheNames_UntilTypedOver', async () => {
    installFakeApi(() => ({}))
    const { wrapper } = await open()

    await fill(wrapper, 'First name', 'Fay')
    await fill(wrapper, 'Surname', 'Example')
    expect(wrapper.get<HTMLInputElement>('#field-administrator-displayName').element.value).toBe('Fay Example')

    await fill(wrapper, 'Display name', 'Fay E.')
    await wrapper.get('#field-administrator-displayName').trigger('blur')
    await fill(wrapper, 'Surname', 'Examples')
    expect(wrapper.get<HTMLInputElement>('#field-administrator-displayName').element.value).toBe('Fay E.')
  })

  it('Onboard_TimeZone_IsAListOfZones_StartingWithJohannesburg', async () => {
    installFakeApi(() => ({}))
    const { wrapper } = await open()

    const select = wrapper.get<HTMLSelectElement>('select#field-timeZone')
    expect(select.element.value).toBe('Africa/Johannesburg')
    const options = select.findAll('option').map((option) => option.attributes('value'))
    expect(options[0]).toBe('Africa/Johannesburg')
    expect(options).toContain('Europe/London')
    expect(new Set(options).size).toBe(options.length)
  })

  it('Onboard_IsAPageOfItsOwn_InTwoGroups', async () => {
    installFakeApi(() => ({}))
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('Create tenant')
    expect(wrapper.findAll('section h2').map((heading) => heading.text())).toEqual(['Tenant', 'First System Administrator'])
  })

  it('Onboard_ValidForm_PostsNormalisedBodyStoresLinkOnceAndReturnsToList', async () => {
    const api = installFakeApi(() => ({ tenant: TENANT_A, administrator: INVITED }))
    const { wrapper, router } = await open()
    await fillAll(wrapper)

    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/platform/tenants', {
      code: 'ALPHA',
      name: 'Alpha Brokers',
      hostname: 'alpha.example.org',
      timeZone: 'Africa/Johannesburg',
      administrator: { email: 'first.admin@example.org', firstName: 'Fay', surname: 'Example', displayName: 'Fay Example' },
    })
    await navigated
    expect(router.currentRoute.value.name).toBe('platform')
    expect(useIssuedAdministratorLinkStore().link).toEqual({
      tenantId: TENANT_A.id,
      tenantName: TENANT_A.name,
      email: INVITED.email,
      activationLink: INVITED.activationLink,
      expiresAt: INVITED.activationLinkExpiresAt,
    })
  })

  it('IFALink_kd22_Onboard_UnsavedChange_IsReportedUntilRevertedOrOnboarded', async () => {
    installFakeApi(() => ({ tenant: TENANT_A, administrator: INVITED }))
    const { wrapper } = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await fill(wrapper, 'Tenant name', 'Alpha Brokers')
    expect(hasUnsavedChanges()).toBe(true)
    await fill(wrapper, 'Tenant name', '')
    expect(hasUnsavedChanges()).toBe(false)

    await fillAll(wrapper)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd22_Onboard_UnsavedChange_IsClearedByAnExplicitCancel', async () => {
    installFakeApi(() => ({}))
    const { wrapper } = await open()
    await fill(wrapper, 'Tenant name', 'Alpha Brokers')
    expect(hasUnsavedChanges()).toBe(true)

    await wrapper.findAll('a.button').find((link) => link.text() === 'Cancel')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('Onboard_SeedProfileChosen_IsSent', async () => {
    const api = installFakeApi(() => ({ tenant: TENANT_A, administrator: INVITED }))
    const { wrapper } = await open()
    await fillAll(wrapper)
    await fill(wrapper, 'Seed profile', 'ifalink')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/platform/tenants', expect.objectContaining({ seedProfile: 'ifalink' }))
  })

  it('Onboard_CodeInUse_ShowsConflictOnTheCodeField', async () => {
    installFakeApi(() => {
      throw problem(409, 'tenant.code-in-use', 'Another tenant already has this code.')
    })
    const { wrapper, router } = await open()
    await fillAll(wrapper)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    // On the code field, and in the summary with a link to it.
    expect(wrapper.get('#field-code').attributes('aria-invalid')).toBe('true')
    expect(summary(wrapper).get('a').text()).toBe('Another tenant already has this code.')
    expect(summary(wrapper).get('a').attributes('href')).toBe('#field-code')
    expect(router.currentRoute.value.name).toBe('platform-tenant-new')
    expect(useIssuedAdministratorLinkStore().link).toBeNull()
  })

  it('Onboard_HostnameInUse_ShowsConflictOnTheHostnameField', async () => {
    installFakeApi(() => {
      throw problem(409, 'tenant.hostname-in-use', 'Another tenant already has this host name.')
    })
    const { wrapper } = await open()
    await fillAll(wrapper)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Another tenant already has this host name.')
  })

  it('Onboard_ServerValidation_MapsErrorsToFields', async () => {
    installFakeApi(() => {
      throw problem(400, 'validation.failed', 'The request is not valid.', {
        timeZone: ['Time zone must be an IANA time zone name, such as Africa/Johannesburg.'],
        'administrator.email': ['Email must be a valid email address of at most 254 characters.'],
      })
    })
    const { wrapper } = await open()
    await fillAll(wrapper)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(summary(wrapper).findAll('li').map((item) => item.text())).toEqual([
      'Time zone must be an IANA time zone name, such as Africa/Johannesburg.',
      'Email must be a valid email address of at most 254 characters.',
    ])
    expect(document.activeElement).toBe(summary(wrapper).element)
  })

  it('Onboard_Unreachable_ShowsTheMessageAndKeepsTheForm', async () => {
    installFakeApi(() => {
      throw problem(500, '', 'Something went wrong. Try again in a moment.')
    })
    const { wrapper } = await open()
    await fillAll(wrapper)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(summary(wrapper).text()).toContain('Something went wrong')
    expect(summary(wrapper).findAll('li')).toHaveLength(0)
    expect(wrapper.get<HTMLInputElement>('input[type="email"]').element.value).toBe('first.admin@example.org')
  })
})

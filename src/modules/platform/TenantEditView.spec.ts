import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { TENANT_A } from './fixtures'
import TenantEditView from './TenantEditView.vue'
import { nextNavigation, preloadRoutes } from '../../test/router'

const mounted: VueWrapper[] = []

async function open(tenants = [TENANT_A]) {
  const fake = installFakeApi((path, body) => (body === undefined ? { items: tenants } : { ...TENANT_A, ...(body as object) }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/platform/tenants/${TENANT_A.id}/edit`)
  const wrapper = mount(TenantEditView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  mounted.push(wrapper)
  return { wrapper, router, fake }
}

async function fill(wrapper: VueWrapper, label: string, value: string): Promise<void> {
  const field = wrapper.findAll('label').find((item) => item.text().startsWith(label))
  await wrapper.get(`#${field?.attributes('for') ?? 'missing'}`).setValue(value)
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes('/platform'))

describe('TenantEditView', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['tenant.manage'] }))
  })

  it('Edit_Loaded_ShowsTheSettingsWithTheCodeLocked', async () => {
    const { wrapper } = await open()

    const code = wrapper.findAll('label').find((item) => item.text().startsWith('Code'))
    expect(wrapper.get(`#${code?.attributes('for') ?? 'missing'}`).attributes('disabled')).toBeDefined()
    expect(wrapper.html()).toContain(TENANT_A.name)
  })

  it('Edit_Saved_PutsTheNormalisedSettingsAndReturnsToTheList', async () => {
    const { wrapper, router, fake } = await open()
    await fill(wrapper, 'Name', ' Renamed Brokers ')
    await fill(wrapper, 'Sign-in host name', 'Renamed.Example.org')
    expect(hasUnsavedChanges()).toBe(true)

    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_A.id}`, { name: 'Renamed Brokers', hostname: 'renamed.example.org', timeZone: TENANT_A.timeZone })
    await navigated
    expect(router.currentRoute.value.name).toBe('platform')
  })

  it('Edit_InvalidHostName_ShowsTheErrorAndSendsNothing', async () => {
    const { wrapper, fake } = await open()
    await fill(wrapper, 'Sign-in host name', 'not a host')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain("Enter the tenant's sign-in host name")
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-hostname"]').text()).toContain("Enter the tenant's sign-in host name")
    expect(document.activeElement).toBe(summary.element)
  })

  it('Edit_HostNameInUse_IsShownBesideTheField', async () => {
    const { wrapper, fake } = await open()
    fake.put.mockRejectedValueOnce(problem(409, 'tenant.hostname-in-use', 'Another tenant already has this host name.'))
    await fill(wrapper, 'Name', 'Renamed')

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Another tenant already has this host name.')
    expect(wrapper.get('.error-summary a[href="#field-hostname"]').text()).toBe('Another tenant already has this host name.')
  })

  it('Edit_TenantNotInTheList_ShowsTheEmptyState', async () => {
    const { wrapper } = await open([])

    expect(wrapper.text()).toContain('This tenant no longer exists.')
  })
})

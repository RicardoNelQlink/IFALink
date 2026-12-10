import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { installFakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { POLICY_ID, policyView, SANLAM_AND_FMI } from './fixtures'
import PolicyCreateView from './PolicyCreateView.vue'
import { nextNavigation, preloadRoutes } from '../../test/router'

const mounted: VueWrapper[] = []

function input(wrapper: VueWrapper, label: string) {
  const id = wrapper.findAll('label').find((item) => item.text().startsWith(label))?.attributes('for')
  return wrapper.get(`#${id ?? 'missing'}`)
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/policies/${POLICY_ID}`))

describe('PolicyCreateView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('OI_31_TheSystemAdministrator_CreatesAPolicyWithAReason_AndTheThreePremiums', async () => {
    const fake = installFakeApi((path, body) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      return body === undefined ? [] : policyView()
    })
    seedSession(sampleMe({ permissions: ['content.view', 'config.masterdata.manage'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/policies/new')
    const wrapper = mount(PolicyCreateView, { global: { plugins: [router] }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    await input(wrapper, 'Reason for creating').setValue('Migration correction')
    await input(wrapper, 'Monthly premium').setValue('500')
    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const [path, body] = fake.post.mock.calls[0] ?? []
    expect(path).toBe('/api/policies')
    expect(body).toMatchObject({ reason: 'Migration correction', monthlyPremium: 500, annualPremium: null, singleInvestmentAmount: null, isSubmitted: false })
    await navigated
    expect(router.currentRoute.value.name).toBe('policy')
  })

  it('E03_R19_ChoosingAProvider_ReadsItsCaptureSections', async () => {
    const fake = installFakeApi((path) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [{ id: 'pv1', code: 'PV1', name: 'Sanlam GAP' }], nextCursor: null }
      }
      return path.startsWith('/api/policies/capture-fields') ? [...SANLAM_AND_FMI] : policyView()
    })
    seedSession(sampleMe({ permissions: ['content.view', 'config.masterdata.manage'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/policies/new')
    const wrapper = mount(PolicyCreateView, { global: { plugins: [router] }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    expect(wrapper.text()).not.toContain('Sanlam and FMI')
    const form = wrapper.findComponent({ name: 'PolicyForm' })
    form.vm.$emit('update:modelValue', { ...(form.props('modelValue') as Record<string, unknown>), productProviderId: 'pv1' })
    await flushPromises()

    expect(fake.get.mock.calls.map(([path]) => path)).toContain('/api/policies/capture-fields?productProviderId=pv1')
    expect(wrapper.findAll('legend').map((item) => item.text())).toContain('Sanlam and FMI')
  })

  it('IFALink_kd7_PolicyCreate_UnsavedChange_IncludesTheReason_AndClearsOnceSaved', async () => {
    installFakeApi((path, body) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      return body === undefined ? [] : policyView()
    })
    seedSession(sampleMe({ permissions: ['content.view', 'config.masterdata.manage'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/policies/new')
    const wrapper = mount(PolicyCreateView, { global: { plugins: [router] }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)

    await input(wrapper, 'Reason for creating').setValue('Migration correction')
    expect(hasUnsavedChanges()).toBe(true)
    await input(wrapper, 'Monthly premium').setValue('500')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('E03_R04_AnAmountThatIsNotANumber_IsListedInTheSummary_WhichTakesFocus', async () => {
    const fake = installFakeApi((path, body) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      return body === undefined ? [] : policyView()
    })
    seedSession(sampleMe({ permissions: ['content.view', 'config.masterdata.manage'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/policies/new')
    const wrapper = mount(PolicyCreateView, { global: { plugins: [router] }, attachTo: document.body })
    mounted.push(wrapper)
    await flushPromises()

    await input(wrapper, 'Reason for creating').setValue('Migration correction')
    await input(wrapper, 'Monthly premium').setValue('five hundred')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(fake.post).not.toHaveBeenCalled()
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-monthlyPremium"]').text()).toContain('Monthly premium must be an amount in rand')
    expect(document.activeElement).toBe(summary.element)
  })
})

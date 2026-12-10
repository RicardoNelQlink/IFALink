import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { createAppRouter } from '../router'
import { sampleMe, seedSession } from '../test/session'
import NotPermittedView from './NotPermittedView.vue'

async function mountAt(path: string) {
  const pinia = createPinia()
  setActivePinia(pinia)
  seedSession(sampleMe({ displayName: 'Lindiwe Dube', roles: ['SystemAdministrator'] }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const wrapper = mount(NotPermittedView, { global: { plugins: [pinia, router] } })
  await flushPromises()
  return wrapper
}

describe('NotPermittedView', () => {
  it('FR01_5d_01g_AdminPortalRefused_NamesTheAdminPortalTheUserAndTheAuditAndLeadsToIfalink', async () => {
    const wrapper = await mountAt('/not-permitted?area=admin-portal')

    expect(wrapper.get('h1').text()).toBe('IFALink Admin Portal')
    const alert = wrapper.get('[role="alert"]').text()
    expect(alert).toContain('You do not have access to the Admin Portal')
    expect(alert).toContain('The Admin Portal is for Super Users only.')
    expect(alert).toContain('You are signed in as Lindiwe Dube (System Administrator).')
    expect(alert).toContain('The attempt is recorded in the audit trail.')
    const link = wrapper.get('a.button--primary')
    expect(link.text()).toBe('Go to IFALink')
    expect(link.attributes('href')).toBe('/')
    expect(wrapper.text()).toContain('If you need platform administration, ask a Super User.')
    expect(wrapper.text()).not.toContain('Ask your administrator')
  })

  it('NotPermitted_AnyOtherScreen_ShowsTheGenericMessage', async () => {
    const wrapper = await mountAt('/not-permitted')

    expect(wrapper.text()).toContain('Not permitted')
    expect(wrapper.text()).toContain('You do not have permission to open this page.')
    expect(wrapper.text()).not.toContain('Admin Portal')
  })
})

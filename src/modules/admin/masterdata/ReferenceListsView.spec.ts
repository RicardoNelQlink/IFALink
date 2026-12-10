import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../../router'
import { installFakeApi } from '../../../test/api'
import { sampleMe, seedSession } from '../../../test/session'
import ReferenceListsView from './ReferenceListsView.vue'

describe('ReferenceListsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('ReferenceLists_Opened_LinksEachEditableListByItsApiName', async () => {
    seedSession(sampleMe({ permissions: ['config.masterdata.manage'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/admin/reference-lists')

    const wrapper = mount(ReferenceListsView, { global: { plugins: [router] } })

    expect(wrapper.get('h1').text()).toBe('Reference lists')
    const links = wrapper.findAll('.lists a')
    expect(links).toHaveLength(9)
    expect(wrapper.get('a[href="/admin/reference-lists/servicing-types"]').text()).toBe('Servicing types')
    expect(wrapper.get('a[href="/admin/reference-lists/broker-classifications"]').text()).toBe('Broker classifications')
  })

  it('K8a_ReferenceLists_ShowChangeHistory_ReadsTheReferenceListsHistory', async () => {
    seedSession(sampleMe({ permissions: ['config.masterdata.manage'] }))
    const api = installFakeApi(() => ({
      items: [{ id: 'h1', occurredAt: '2026-11-03T08:00:00Z', actorUserId: null, actorName: 'Lerato Mokoena', isCrossTenant: false, entityType: 'ReferenceListValue', entityId: 'v1', action: 'Created', beforeValues: null, afterValues: null, reason: 'New training provider' }],
      nextCursor: null,
    }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/admin/reference-lists')
    const wrapper = mount(ReferenceListsView, { global: { plugins: [router] }, attachTo: document.body })

    await wrapper.findAll('button').find((item) => item.text() === 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/reference-lists/history?limit=50')
    expect(wrapper.text()).toContain('New training provider')
    wrapper.unmount()
  })

  it('K8a_ReferenceLists_WithoutThePermission_ShowsNoHistory', async () => {
    seedSession(sampleMe({ permissions: ['system.access'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/admin/reference-lists')

    const wrapper = mount(ReferenceListsView, { global: { plugins: [router] } })

    expect(wrapper.text()).not.toContain('Show change history')
  })
})

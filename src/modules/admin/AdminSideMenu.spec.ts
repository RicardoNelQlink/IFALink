import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { sampleMe, seedSession } from '../../test/session'
import { menuGroupFor } from './adminMenu'
import AdminSideMenu from './AdminSideMenu.vue'

describe('AdminSideMenu', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  async function open(path: string, permissions: string[]) {
    seedSession(sampleMe({ permissions }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(path)
    const wrapper = mount(AdminSideMenu, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return wrapper
  }

  it('MenuGroup_ForAListARecordAndAProduct_IsItsArea', () => {
    expect(menuGroupFor('/admin/branches')?.id).toBe('master-data')
    expect(menuGroupFor('/admin/branches/00000000-0000-4000-8000-000000000001')?.id).toBe('master-data')
    expect(menuGroupFor('/admin/providers/00000000-0000-4000-8000-000000000001/products/new')?.id).toBe('master-data')
    expect(menuGroupFor('/admin/sla-rules')?.id).toBe('configuration')
    expect(menuGroupFor('/admin/reference-lists/titles')?.id).toBe('configuration')
    expect(menuGroupFor('/admin/users')).toBeUndefined()
    expect(menuGroupFor('/admin/audit')).toBeUndefined()
    expect(menuGroupFor('/admin')).toBeUndefined()
  })

  it('ConfigurationMenu_ListsOnlyTheScreensTheUserMayOpen_AndMarksTheCurrentOne', async () => {
    const wrapper = await open('/admin/calendars/00000000-0000-4000-8000-000000000301', ['config.calendar.manage', 'config.sla.manage'])

    const nav = wrapper.get('nav')
    expect(nav.attributes('aria-label')).toBe('Configuration')
    expect(nav.findAll('a').map((link) => link.text())).toEqual(['Business calendars', 'SLA rules'])
    expect(nav.get('a[aria-current="page"]').text()).toBe('Business calendars')
  })

  it('ConfigurationMenu_TheNotificationsScreen_ShowsToItsPermissionOnly', async () => {
    expect(menuGroupFor('/admin/notifications')?.id).toBe('configuration')

    const holder = await open('/admin/notifications', ['config.notifications.manage'])
    expect(holder.findAll('a').map((link) => link.text())).toEqual(['Notifications'])
    holder.unmount()

    const other = await open('/admin/notifications', ['config.sla.manage'])
    expect(other.findAll('a').map((link) => link.text())).not.toContain('Notifications')
    other.unmount()
  })

  it('MasterDataMenu_ShowsTheKindsUnderMasterData', async () => {
    const wrapper = await open('/admin/branches', ['config.masterdata.manage'])

    const nav = wrapper.get('nav')
    expect(nav.attributes('aria-label')).toBe('Master data')
    expect(nav.findAll('a').map((link) => link.text())).toContain('Branches')
    expect(nav.get('a[aria-current="page"]').attributes('href')).toBe('/admin/branches')
  })
})

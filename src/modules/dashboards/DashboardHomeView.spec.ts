import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { sampleMe, seedSession } from '../../test/session'
import DashboardHomeView from './DashboardHomeView.vue'

describe('DashboardHomeView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  async function open(permissions: string[]) {
    seedSession(sampleMe({ permissions }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/')
    const wrapper = mount(DashboardHomeView, { global: { plugins: [router] } })
    await flushPromises()
    return wrapper
  }

  it('Home_ProgressPermissionOnly_ShowsOnlyTheCaseTaskDashboard', async () => {
    const wrapper = await open(['system.access', 'dashboard.progress.view'])

    expect(wrapper.findAll('li a').map((link) => link.attributes('href'))).toEqual(['/dashboards/case-task'])
  })

  it('Home_BothPermissions_ShowsBothDashboards', async () => {
    const wrapper = await open(['system.access', 'dashboard.progress.view', 'dashboard.executive.view'])

    expect(wrapper.findAll('li a').map((link) => link.attributes('href'))).toEqual(['/dashboards/case-task', '/dashboards/executive'])
  })

  it('Home_WithdrawnWorkloadCodes_ShowNoDashboard', async () => {
    const wrapper = await open(['system.access', 'dashboard.ma.view', 'dashboard.bc.view'])

    expect(wrapper.findAll('li')).toHaveLength(0)
  })

  it('Home_NoDashboardPermission_ShowsEmptyState', async () => {
    const wrapper = await open(['system.access'])

    expect(wrapper.text()).toContain('No dashboards are available to you yet.')
    expect(wrapper.findAll('li')).toHaveLength(0)
  })
})

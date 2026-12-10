import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { sampleMe, seedSession } from '../../test/session'
import AdminHomeView from './AdminHomeView.vue'

describe('AdminHomeView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  async function mountHub() {
    const router = createAppRouter(createMemoryHistory())
    await router.push('/admin')
    return mount(AdminHomeView, { global: { plugins: [router] } })
  }

  it('AdminHomeView_UserAdministrator_ShowsUsersCardLinkingToUsers', async () => {
    seedSession(sampleMe({ permissions: ['admin.users'] }))

    const wrapper = await mountHub()

    expect(wrapper.get('h1').text()).toBe('Administration')
    expect(wrapper.get('a[href="/admin/users"]').text()).toBe('Users')
  })

  it('E02_AC31_AdminHomeView_ExecutiveAssistant_SeesBrokerAdministrationButNoUserAdministration', async () => {
    // 28 October 2026 (FR01.1, Appendix A): the Executive Assistant keeps brokerage, broker and contract
    // administration and no longer administers users; the menu follows the permissions from /api/me.
    seedSession(sampleMe({ roles: ['ExecutiveAssistant'], permissions: ['system.access', 'brokerage.manage', 'broker.manage', 'contract.manage'] }))

    const wrapper = await mountHub()

    expect(wrapper.find('a[href="/admin/users"]').exists()).toBe(false)
    expect(wrapper.find('a[href="/admin/role-permissions"]').exists()).toBe(false)
    expect(wrapper.findAll('.hub a').map((link) => link.attributes('href'))).toEqual(['/admin/brokerages', '/admin/brokers'])
  })

  it('AdminHomeView_OnlyLegalHoldPermission_ShowsEmptyStateWithoutDeadLinks', async () => {
    seedSession(sampleMe({ permissions: ['document.legalhold.manage'] }))

    const wrapper = await mountHub()

    expect(wrapper.text()).toContain('No administration screens are available to you yet.')
    expect(wrapper.find('.hub a').exists()).toBe(false)
  })

  it('AdminHomeView_MasterDataAdministrator_ShowsOneCardForEachMasterDataScreen', async () => {
    seedSession(sampleMe({ permissions: ['config.masterdata.manage'] }))

    const wrapper = await mountHub()

    expect(wrapper.findAll('.hub a').map((link) => link.attributes('href'))).toEqual([
      '/admin/regions',
      '/admin/branches',
      '/admin/staff',
      '/admin/providers',
      '/admin/provider-configurations',
      '/admin/reference-lists',
    ])
    expect(wrapper.text()).toContain('Product Providers and Products')
  })

  it('AdminHomeView_BrokerageBrokerAndGroupSchemePermissions_EachShowOnlyTheirOwnCard', async () => {
    seedSession(sampleMe({ permissions: ['brokerage.manage', 'broker.manage', 'groupscheme.manage'] }))

    const wrapper = await mountHub()

    expect(wrapper.findAll('.hub a').map((link) => link.attributes('href'))).toEqual(['/admin/brokerages', '/admin/brokers', '/admin/group-schemes'])
  })

  it('AdminHomeView_ConfigurationPermissions_EachShowOnlyTheirOwnCard', async () => {
    seedSession(
      sampleMe({
        permissions: ['admin.permissions', 'audit.view', 'config.branding.manage', 'config.numbering.manage', 'config.calendar.manage', 'config.sla.manage', 'config.tasklibrary.manage', 'config.validation.manage'],
      }),
    )

    const wrapper = await mountHub()

    expect(wrapper.findAll('.hub a').map((link) => link.attributes('href'))).toEqual([
      '/admin/role-permissions',
      '/admin/audit',
      '/admin/data-subject-export',
      '/admin/import-batches',
      '/admin/branding',
      '/admin/numbering',
      '/admin/calendars',
      '/admin/sla-rules',
      '/admin/task-templates',
      '/admin/validation-rules',
    ])
  })

  it('AdminHomeView_CalendarPermissionOnly_ShowsOnlyTheCalendarCard', async () => {
    seedSession(sampleMe({ permissions: ['config.calendar.manage'] }))

    const wrapper = await mountHub()

    expect(wrapper.findAll('.hub a').map((link) => link.attributes('href'))).toEqual(['/admin/calendars'])
  })

  it('AdminHomeView_NotificationsPermissionOnly_ShowsOnlyTheNotificationsCard', async () => {
    seedSession(sampleMe({ permissions: ['config.notifications.manage'] }))

    const wrapper = await mountHub()

    expect(wrapper.findAll('.hub a').map((link) => link.attributes('href'))).toEqual(['/admin/notifications'])
    expect(wrapper.text()).toContain('Mandatory notifications are always sent.')
  })

  it('AdminHomeView_RetentionPermissionOnly_ShowsOnlyTheRetentionCard', async () => {
    seedSession(sampleMe({ permissions: ['config.retention.manage'] }))

    const wrapper = await mountHub()

    expect(wrapper.findAll('.hub a').map((link) => link.attributes('href'))).toEqual(['/admin/retention'])
  })

  it('E06_R01_AdminHomeView_PdfTemplatePermission_ShowsTheCardAndWithoutItHidesIt', async () => {
    seedSession(sampleMe({ permissions: ['config.pdftemplate.manage'] }))
    const withPermission = await mountHub()
    expect(withPermission.findAll('.hub a').map((link) => link.attributes('href'))).toEqual(['/admin/pdf-templates'])

    seedSession(sampleMe({ permissions: ['config.sla.manage'] }))
    const without = await mountHub()
    expect(without.findAll('.hub a').map((link) => link.attributes('href'))).toEqual(['/admin/sla-rules'])
  })
})

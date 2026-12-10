import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { reportMenu } from './fixtures'
import type { ReportMenu } from './reportsApi'
import ReportsNav from './ReportsNav.vue'

describe('ReportsNav', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  async function open(menu: () => ReportMenu, permissions = ['system.access', 'reports.view']) {
    seedSession(sampleMe({ permissions }))
    installFakeApi((path) => {
      if (path === '/api/reports') {
        return menu()
      }
      throw new Error(`unexpected read ${path}`)
    })
    const router = createAppRouter(createMemoryHistory())
    await router.push('/reports')
    const wrapper = mount(ReportsNav, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return wrapper
  }

  const reportLinks = (wrapper: Awaited<ReturnType<typeof open>>): string[] => wrapper.findAll('[data-testid="reports-nav-reports"] li').map((item) => item.text())

  it('E12_R05_Nav_APermittedUser_SeesTheFiveReports', async () => {
    const wrapper = await open(() => reportMenu(true))

    expect(reportLinks(wrapper)).toHaveLength(5)
    expect(wrapper.text()).toContain('Reports')
  })

  it('E12_R05_Nav_AUserWhoMayOpenNoReport_SeesNoReport_OnlyTheDatasets', async () => {
    const wrapper = await open(() => reportMenu(false), ['system.access', 'reports.view', 'dataset.export'])

    expect(wrapper.find('[data-testid="reports-nav-reports"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Reports')
    expect(wrapper.text()).toContain('Datasets (Excel)')
  })

  it('E12_R05_Nav_OnlyThePermittedReportsAreListed', async () => {
    const wrapper = await open(() => ({ ...reportMenu(false), reports: reportMenu(false).reports.map((item) => ({ ...item, permitted: item.code === 'whtob' })) }))

    expect(reportLinks(wrapper)).toHaveLength(1)
  })

  it('E12_R05_Nav_WhenTheMenuCannotBeRead_ListsNoReport', async () => {
    const wrapper = await open(() => {
      throw problem(500, 'server.error', 'Something went wrong')
    })

    expect(wrapper.find('[data-testid="reports-nav-reports"]').exists()).toBe(false)
  })

  it('E12_R05_Nav_GivenTheMenuByTheScreen_DoesNotReadItAgain', async () => {
    seedSession(sampleMe({ permissions: ['system.access', 'reports.view'] }))
    const fake = installFakeApi((path) => {
      throw new Error(`unexpected read ${path}`)
    })
    const router = createAppRouter(createMemoryHistory())
    await router.push('/reports')
    const wrapper = mount(ReportsNav, { props: { menu: reportMenu(true) }, global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()

    expect(fake.get).not.toHaveBeenCalled()
    expect(reportLinks(wrapper)).toHaveLength(5)
  })
})

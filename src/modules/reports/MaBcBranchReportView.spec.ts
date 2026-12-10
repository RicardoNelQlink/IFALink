import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { FRESHNESS_PATH, REPORT_MENU_PATH, maBcBranch, reportFreshness } from './fixtures'
import MaBcBranchReportView from './MaBcBranchReportView.vue'

describe('MaBcBranchReportView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function api(handler: (path: string) => unknown) {
    return installFakeApi((path) => (path === FRESHNESS_PATH ? reportFreshness() : path.startsWith('/api/lookups/') ? { items: [{ id: 'm1', name: 'Karen Example' }], nextCursor: null } : handler(path)))
  }

  function reportCalls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/reports') && path !== FRESHNESS_PATH && path !== REPORT_MENU_PATH)
  }

  async function open(url = '/reports/ma-bc-branch') {
    seedSession(sampleMe({ permissions: ['system.access', 'reports.view'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(MaBcBranchReportView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  it('Route_Report3_RequiresReportsView', () => {
    const route = createAppRouter(createMemoryHistory()).getRoutes().find((item) => item.name === 'report-ma-bc-branch')

    expect(route?.meta.permission).toEqual(['reports.view'])
  })

  it('E12_AC10_Report3_ListsEachMarketingAssistantsBrokerConsultantsWithTheirBranches', async () => {
    const fake = api(() => maBcBranch())
    const { wrapper } = await open()

    expect(reportCalls(fake)).toEqual(['/api/reports/ma-bc-branch'])
    expect(wrapper.get('h1').text()).toBe('Report 3: MA vs BC vs Branch')
    expect(wrapper.findAll('tr').map((row) => row.findAll('th, td').map((cell) => cell.text()))).toEqual([
      ['Marketing Assistant', 'Broker Consultant', 'Branch of the BC', 'Active brokers with both'],
      ['Karen Example', 'Cindy Example', 'Durban', '14'],
      ['Karen Example', 'Sipho Example', 'Pietermaritzburg', '9'],
      ['Lerato Example', 'Cindy Example', 'Durban', '3'],
    ])
    // The name is written once per Marketing Assistant and kept for assistive technology on the rows after.
    expect(wrapper.findAll('tbody th span').map((name) => name.classes('sr-only'))).toEqual([false, true, false])
    // One stamp per report: "Data as at" under the title, none in the body (frames 59n to 59q).
    expect(wrapper.text()).not.toContain('Figures as at')
  })

  it('E12_R06_Report3_Apply_PutsTheFiltersInTheRouteQuery_AndTheExportCarriesThem', async () => {
    const fake = api(() => maBcBranch())
    fake.download.mockResolvedValue({ blob: new Blob(['x']), fileName: 'report.xlsx' })
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:fake'), revokeObjectURL: vi.fn() })
    const { wrapper, router } = await open('/reports/ma-bc-branch?branchId=b1')

    await wrapper.get('input[type="date"]').setValue('2026-11-20')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ asAt: '2026-11-20', branchId: 'b1' })
    expect(reportCalls(fake).at(-1)).toBe('/api/reports/ma-bc-branch?asAt=2026-11-20&branchId=b1')
    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()
    expect(fake.download).toHaveBeenCalledWith('/api/reports/ma-bc-branch/export?asAt=2026-11-20&branchId=b1')
    vi.unstubAllGlobals()
  })

  it('Report3_NoLink_ShowsEmptyState_AndABranchlessConsultantSaysSo', async () => {
    api(() => ({ ...maBcBranch(), rows: [] }))
    const empty = await open()
    expect(empty.wrapper.text()).toContain('No Marketing Assistant is linked to a Broker Consultant')
    // D4: an empty report still says when its figures are from.
    expect(empty.wrapper.text()).toContain('Figures as at')

    api(() => ({ ...maBcBranch(), rows: [{ ...maBcBranch().rows[0], branchId: null, branchName: null }] }))
    const { wrapper } = await open()
    expect(wrapper.text()).toContain('No branch')
  })

  it('D4_AnEmptyReportNeverRefreshed_SaysSo', async () => {
    api(() => ({ ...maBcBranch(), rows: [], figuresAsAt: null }))
    const { wrapper } = await open()
    expect(wrapper.text()).toContain('The figures have not been refreshed yet')
  })

  it('Report3_LoadFails_ShowsErrorAndRetries_AndLoadingShowsItsState', async () => {
    let fail = true
    api(() => {
      if (fail) {
        throw problem(500, 'Failure', 'The report could not be read.')
      }
      return maBcBranch()
    })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The report could not be read.')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('table')).toHaveLength(1)

    api(() => new Promise(() => undefined))
    const loading = await open()
    expect(loading.wrapper.get('[role="status"]').text()).toContain('Loading')
  })
})

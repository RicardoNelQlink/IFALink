import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { reportMenu } from './fixtures'
import type { ReportExport } from './reportsApi'
import ReportsMenuView from './ReportsMenuView.vue'

describe('ReportsMenuView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    exportsList = []
    datasets = () => datasetList()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  let exportsList: ReportExport[] = []

  let datasets: () => unknown = () => datasetList()

  /** The menu's reads: the menu itself, the user's own exports and, for a holder of `dataset.export`, the datasets. */
  function menuApi(menu: () => unknown) {
    return (path: string): unknown => {
      if (path === '/api/datasets') {
        return datasets()
      }
      if (path === '/api/reports/exports') {
        return { exports: exportsList }
      }
      if (path.startsWith('/api/reports/exports/') && path.endsWith('/content')) {
        return { blob: new Blob(['xlsx'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName: 'task-completion-2026-10-31.xlsx' }
      }
      return menu()
    }
  }

  function datasetList() {
    return {
      figuresAsAt: '2026-11-20T00:35:00Z',
      datasets: [
        { code: 'dataset-national-report', name: 'D.1 National Report', description: 'Accepted and issued by branch and provider', columnCount: 20, filters: ['branchId'] },
        { code: 'dataset-brokers', name: 'D.2 Brokers', description: 'Broker properties and contract status per provider', columnCount: 40, filters: ['branchId'] },
        { code: 'dataset-stats-policy', name: 'D.3 Stats / Policy', description: 'One row per payment update', columnCount: null, filters: [] },
        { code: 'dataset-of-a-later-build', name: 'Later', description: 'Not known to this build', columnCount: null, filters: [] },
      ],
      recentExports: [],
    }
  }

  const EXPORTER = ['system.access', 'reports.view', 'dataset.export']

  async function open(permissions = ['system.access', 'reports.view']) {
    seedSession(sampleMe({ permissions }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/reports')
    const wrapper = mount(ReportsMenuView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return wrapper
  }

  it('Route_Reports_RequiresReportsView_AndIsNoLongerAPlaceholder', () => {
    const routes = createAppRouter(createMemoryHistory()).getRoutes()

    expect(routes.filter((item) => item.path === '/reports')).toHaveLength(1)
    expect(routes.find((item) => item.name === 'reports')?.meta.permission).toEqual(['reports.view'])
    expect(routes.find((item) => item.name === 'report-ma-broker-contracts')?.meta.permission).toEqual(['reports.view'])
  })

  it('E12_R05_Menu_ListsTheFiveReports_AndLinksThePermittedBuiltOnes', async () => {
    const fake = installFakeApi(menuApi(() => reportMenu()))
    const wrapper = await open()

    expect(fake.get.mock.calls.map(([path]) => path).sort()).toEqual(['/api/reports', '/api/reports/exports'])
    expect(wrapper.findAll('.reports__title').map((title) => title.text())).toEqual([
      'Report 1: MA vs Broker Contracts vs Brokers',
      'Report 2: Tasks, New Business vs Servicing',
      'Report 3: MA vs BC vs Branch',
      'Report 4: WHTOB',
      'Report 5: Task Completion',
    ])
    expect(wrapper.findAll('.reports__open').map((link) => link.attributes('href'))).toEqual(['/reports/ma-broker-contracts', '/reports/tasks-new-business-servicing', '/reports/ma-bc-branch', '/reports/whtob', '/reports/task-completion'])
    expect(wrapper.text()).toContain('Figures as at')
    // FR12.1c, frame 59: the lead says what the user sees and that a figure opens the cases behind it.
    expect(wrapper.get('.reports__intro').text()).toBe(
      "Choose a report or a dataset. You see only the reports and datasets you hold the permission for. Reports show your organisation's figures within your scope, as at the last refresh; select a figure to open the cases behind it. Every report you open or export, and every dataset you download, is recorded in the audit trail.",
    )
  })

  it('FR01_3_Reporting_AReportTheUserMayNotOpen_IsNotShown', async () => {
    installFakeApi(menuApi(() => ({ ...reportMenu(), reports: reportMenu().reports.map((item) => ({ ...item, permitted: item.code === 'whtob' })) })))
    const wrapper = await open(EXPORTER)

    const reports = wrapper.get('[aria-labelledby="reports-heading"]')
    expect(reports.findAll('.reports__title').map((title) => title.text())).toEqual(['Report 4: WHTOB'])
    expect(reports.findAll('.reports__open').map((link) => link.attributes('href'))).toEqual(['/reports/whtob'])
  })

  it('FR01_3_Reporting_NoReportPermitted_SaysSo_AndListsTheDatasets', async () => {
    installFakeApi(menuApi(() => reportMenu(false)))
    const wrapper = await open(EXPORTER)

    expect(wrapper.get('[data-testid="reports-none"]').text()).toBe('Reports appear here when your System Administrator gives your role access to them.')
    expect(wrapper.find('[aria-labelledby="reports-heading"]').exists()).toBe(false)
    expect(wrapper.findAll('.reports__open')).toHaveLength(3)
    expect(wrapper.get('[aria-labelledby="datasets-heading"]').findAll('.reports__open')).toHaveLength(3)
  })

  it('FR01_3_Reporting_ListsEachDatasetTheUserMayOpen_EachOpeningTheDatasetsScreenWithItChosen', async () => {
    const fake = installFakeApi(menuApi(() => reportMenu()))
    const wrapper = await open(EXPORTER)

    expect(fake.get.mock.calls.map(([path]) => path)).toContain('/api/datasets')
    const section = wrapper.get('[aria-labelledby="datasets-heading"]')
    expect(section.findAll('.reports__title').map((title) => title.text())).toEqual(['D.1 National Report', 'D.2 Brokers', 'D.3 Stats / Policy'])
    expect(section.findAll('.reports__open').map((link) => link.attributes('href'))).toEqual([
      '/reports/datasets?dataset=dataset-national-report',
      '/reports/datasets?dataset=dataset-brokers',
      '/reports/datasets?dataset=dataset-stats-policy',
    ])
    expect(section.text()).toContain('20 columns')
    expect(section.text()).not.toContain('Not known to this build')
  })

  it('FR01_3_Reporting_WithoutDatasetExport_ShowsNoDatasets_AndDoesNotReadThem', async () => {
    const fake = installFakeApi(menuApi(() => reportMenu()))
    const wrapper = await open()

    expect(fake.get.mock.calls.map(([path]) => path)).not.toContain('/api/datasets')
    expect(wrapper.find('[aria-labelledby="datasets-heading"]').exists()).toBe(false)
  })

  it('FR01_3_Reporting_NothingTheUserMayOpen_ShowsTheEmptyState', async () => {
    installFakeApi(menuApi(() => reportMenu(false)))
    const wrapper = await open()

    expect(wrapper.text()).toContain('No reports or datasets are available to you yet. Your System Administrator can give your role access to them.')
    expect(wrapper.find('[aria-labelledby="reports-heading"]').exists()).toBe(false)
  })

  it('FR01_3_Reporting_TheDatasetsCannotBeRead_ShowsTheirErrorInPlace_KeepsTheReports_AndRetries', async () => {
    let fail = true
    datasets = () => {
      if (fail) {
        throw problem(500, 'Failure', 'The datasets could not be read.')
      }
      return datasetList()
    }
    installFakeApi(menuApi(() => reportMenu()))
    const wrapper = await open(EXPORTER)

    const section = wrapper.get('[aria-labelledby="datasets-heading"]')
    expect(section.get('[role="alert"]').text()).toContain('The datasets could not be read.')
    expect(wrapper.get('[aria-labelledby="reports-heading"]').findAll('.reports__open')).toHaveLength(5)

    fail = false
    await section.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(wrapper.get('[aria-labelledby="datasets-heading"]').findAll('.reports__open')).toHaveLength(3)
  })

  it('FR01_3_Reporting_TheDatasetsAreRefused_SaysSoInPlace_AndKeepsTheReports', async () => {
    datasets = () => {
      throw problem(403, 'Not permitted', 'You may not open the datasets.')
    }
    installFakeApi(menuApi(() => reportMenu()))
    const wrapper = await open(EXPORTER)

    expect(wrapper.get('[aria-labelledby="datasets-heading"]').findAll('.reports__open')).toHaveLength(0)
    expect(wrapper.get('[aria-labelledby="reports-heading"]').findAll('.reports__open')).toHaveLength(5)
  })

  it('FR01_3_Reporting_TheDatasetsLoading_ShowTheirLoadingState', async () => {
    datasets = () => new Promise(() => undefined)
    installFakeApi(menuApi(() => reportMenu()))
    const wrapper = await open(EXPORTER)

    expect(wrapper.get('[aria-labelledby="datasets-heading"] [role="status"]').text()).toContain('Loading')
  })

  it('Menu_NeverRefreshed_SaysSo', async () => {
    installFakeApi(menuApi(() => ({ ...reportMenu(), figuresAsAt: null })))
    const wrapper = await open()

    expect(wrapper.text()).toContain('The figures have not been refreshed yet.')
  })

  it('Menu_LoadFails_ShowsErrorAndRetries', async () => {
    let fail = true
    installFakeApi(menuApi(() => {
      if (fail) {
        throw problem(500, 'Failure', 'The reports could not be read.')
      }
      return reportMenu()
    }))
    const wrapper = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The reports could not be read.')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.reports__title')).toHaveLength(5)
  })

  it('Menu_Loading_ShowsLoadingState', async () => {
    installFakeApi(menuApi(() => new Promise(() => undefined)))
    const wrapper = await open()

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  it('ADR0057_ADR0063_Menu_ListsTheUsersExports_AndDownloadsAReadyOneThroughTheApi', async () => {
    const base = { reportCode: 'task-completion', fileName: 'task-completion-2026-10-31.xlsx', failureReason: null, sizeBytes: null, requestedAt: '2026-11-21T09:00:00Z', completedAt: null, expiresAt: '2026-11-28T09:00:00Z' }
    exportsList = [
      { ...base, id: 'e1', status: 'Ready', sizeBytes: 2048, completedAt: '2026-11-21T09:01:00Z' },
      { ...base, id: 'e2', status: 'Running' },
      { ...base, id: 'e3', status: 'Failed', failureReason: 'The export could not be produced.' },
    ]
    const fake = installFakeApi(menuApi(() => reportMenu()))
    const wrapper = await open()

    const items = wrapper.findAll('.exports__item')
    expect(items).toHaveLength(3)
    expect(items[0]?.text()).toContain('Report 5: Task Completion')
    expect(items[1]?.text()).toContain('Being prepared')
    expect(items[2]?.text()).toContain('The export could not be produced.')
    expect(items.map((item) => item.find('button').exists())).toEqual([true, false, false])

    const clicked: { href: string; download: string }[] = []
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ href: this.href, download: this.download })
    })
    vi.stubGlobal('URL', Object.assign(Object.create(URL) as typeof URL, { createObjectURL: vi.fn(() => 'blob:export'), revokeObjectURL: vi.fn() }))
    await items[0]?.get('button').trigger('click')
    await flushPromises()
    click.mockRestore()
    vi.unstubAllGlobals()

    // The file through the API with the user's token, saved under its name: no storage URL reaches the browser.
    expect(fake.download).toHaveBeenCalledWith('/api/reports/exports/e1/content')
    expect(fake.get.mock.calls.map(([path]) => path)).not.toContain('/api/reports/exports/e1/download')
    expect(clicked).toEqual([{ href: 'blob:export', download: 'task-completion-2026-10-31.xlsx' }])
  })

  it('Menu_WithNoExport_ShowsNoExportsSection', async () => {
    installFakeApi(menuApi(() => reportMenu()))
    const wrapper = await open()

    expect(wrapper.find('.exports').exists()).toBe(false)
  })
})

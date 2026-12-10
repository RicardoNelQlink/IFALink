import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import type { DatasetList, DatasetPage } from './datasetsApi'
import type { ReportExport } from './reportsApi'
import DatasetsView from './DatasetsView.vue'
import ReportsMenuView from './ReportsMenuView.vue'
import { reportMenu } from './fixtures'

function datasetList(recent = true): DatasetList {
  return {
    figuresAsAt: '2026-11-20T00:35:00Z',
    datasets: [
      { code: 'dataset-national-report', name: 'D.1 National Report', description: 'Accepted and issued by branch and provider', columnCount: 20, filters: ['branchId'] },
      { code: 'dataset-brokers', name: 'D.2 Brokers', description: 'Broker properties and contract status per provider', columnCount: 40, filters: ['branchId'] },
      {
        code: 'dataset-stats-policy',
        name: 'D.3 Stats / Policy',
        description: 'One row per payment update, policy fields repeated',
        columnCount: 54,
        filters: ['submittedFrom', 'submittedTo', 'branchId', 'productProviderId'],
      },
      { code: 'dataset-of-a-later-build', name: 'Later', description: 'Not known to this build', columnCount: null, filters: [] },
    ],
    recentExports: recent
      ? [{ code: 'dataset-national-report', name: 'D.1 National Report', fileName: 'D.1_National_Report_2026-11-19.xlsx', exportedAt: '2026-11-19T14:05:00Z', rowCount: 1284, filters: { branchId: 'b1' } }]
      : [],
  }
}

function datasetSize(totalRows = 12): DatasetPage {
  return { code: 'dataset-national-report', name: 'D.1 National Report', fileName: 'D.1_National_Report_2026-11-21.xlsx', figuresAsAt: '2026-11-20T00:35:00Z', tenantWide: false, totalRows }
}

describe('DatasetsView', () => {
  let createdLinks = 0

  beforeEach(() => {
    setActivePinia(createPinia())
    createdLinks = 0
    URL.createObjectURL = vi.fn(() => {
      createdLinks += 1
      return 'blob:dataset'
    })
    URL.revokeObjectURL = vi.fn()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function api(handler: (path: string) => unknown) {
    return installFakeApi((path) => {
      if (path === '/api/datasets/exports') {
        return { exports: [] }
      }
      if (path.startsWith('/api/lookups/')) {
        return { items: [{ id: 'b1', name: 'Durban' }, { id: 'b2', name: 'Sandton' }], nextCursor: null }
      }
      if (path.includes('/export')) {
        return { blob: new Blob(['x']), fileName: 'D.1_National_Report_2026-11-21.xlsx' }
      }
      return handler(path)
    })
  }

  function standard(path: string): unknown {
    return path === '/api/datasets' ? datasetList() : datasetSize()
  }

  function datasetCalls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/datasets') && !path.startsWith('/api/datasets/exports'))
  }

  async function open(url = '/reports/datasets') {
    seedSession(sampleMe({ permissions: ['system.access', 'reports.view', 'dataset.export'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(DatasetsView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  it('Route_Datasets_RequiresDatasetExport_AndIsLazyLoaded', () => {
    const route = createAppRouter(createMemoryHistory()).getRoutes().find((item) => item.name === 'report-datasets')

    expect(route?.path).toBe('/reports/datasets')
    expect(route?.meta.permission).toEqual(['dataset.export'])
    expect(typeof route?.components?.default).toBe('function')
  })

  it('E12_R06_Datasets_ShowsTheDatasetsThisBuildKnows_TheRowsOfTheFile_AndTheRecentDownloads', async () => {
    const fake = api(standard)
    const { wrapper } = await open()

    expect(datasetCalls(fake)).toEqual(['/api/datasets', '/api/datasets/national-report?pageSize=1'])
    expect(wrapper.get('h1').text()).toBe('Datasets')
    expect(wrapper.findAll('.datasets__name').map((item) => item.text())).toEqual(['D.1 National Report', 'D.2 Brokers', 'D.3 Stats / Policy'])
    expect(wrapper.findAll('.datasets__choice').map((item) => item.attributes('aria-pressed'))).toEqual(['true', 'false', 'false'])
    expect(wrapper.get('.datasets__columns').text()).toBe('20 columns')
    expect(wrapper.get('#datasets-filters').text()).toBe('Filters for D.1 National Report')
    expect(wrapper.get('.estimate').text()).toContain('12 rows.')
    expect(wrapper.get('.estimate').text()).toContain('includes only records in your scope. The download is logged.')
    expect(wrapper.get('.datasets__file-name').text()).toBe('D.1_National_Report_2026-11-19.xlsx')
    expect(wrapper.get('.datasets__file-meta').text()).toMatch(/^1\s284 rows · /)
    expect(wrapper.get('.reports-nav__item--current').text()).toBe('Datasets (Excel)')
  })

  it('E12_R06_ChoosingABranch_CountsAgainForThatBranch_AndTheDownloadCarriesTheFilter', async () => {
    const fake = api(standard)
    const { wrapper, router } = await open()

    await wrapper.get('select').setValue('b2')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ branchId: 'b2' })
    expect(datasetCalls(fake).at(-1)).toBe('/api/datasets/national-report?branchId=b2&pageSize=1')

    await wrapper.get('.button--primary').trigger('click')
    await flushPromises()

    expect(fake.downloadPost.mock.calls.map(([path]) => path)).toEqual(['/api/datasets/national-report/export?branchId=b2'])
    // The list is read again, so the download appears under the recent ones.
    expect(datasetCalls(fake).filter((path) => path === '/api/datasets')).toHaveLength(2)
  })

  it('E12_D2_ChoosingTheBrokersDataset_CountsItsRows_KeepsTheBranch_AndDownloadsIt', async () => {
    const fake = api(standard)
    const { wrapper, router } = await open('/reports/datasets?branchId=b1')

    await wrapper.findAll('.datasets__choice')[1]?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ branchId: 'b1', dataset: 'dataset-brokers' })
    expect(wrapper.findAll('.datasets__choice').map((item) => item.attributes('aria-pressed'))).toEqual(['false', 'true', 'false'])
    expect(wrapper.get('#datasets-filters').text()).toBe('Filters for D.2 Brokers')
    expect(datasetCalls(fake).at(-1)).toBe('/api/datasets/brokers?branchId=b1&pageSize=1')

    await wrapper.get('.button--primary').trigger('click')
    await flushPromises()

    expect(fake.downloadPost.mock.calls.map(([path]) => path)).toEqual(['/api/datasets/brokers/export?branchId=b1'])
  })

  it('E12_D3_TheStatsPolicyDataset_TakesThePeriodBranchAndProvider_AndDownloadsWithThem', async () => {
    const fake = api(standard)
    const { wrapper, router } = await open('/reports/datasets?dataset=dataset-stats-policy&submittedFrom=2026-05-01')

    expect(wrapper.get('#datasets-filters').text()).toBe('Filters for D.3 Stats / Policy')
    expect(wrapper.findAll('.datasets__filters label').map((label) => label.text())).toEqual(['Submitted from', 'Submitted to', 'Branch', 'Provider'])
    expect(datasetCalls(fake).at(-1)).toBe('/api/datasets/stats-policy?submittedFrom=2026-05-01&pageSize=1')

    await wrapper.findAll('input[type="date"]')[1]?.setValue('2026-10-31')
    await flushPromises()
    await wrapper.findAll('select')[1]?.setValue('b2')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ dataset: 'dataset-stats-policy', submittedFrom: '2026-05-01', submittedTo: '2026-10-31', productProviderId: 'b2' })
    expect(datasetCalls(fake).at(-1)).toBe('/api/datasets/stats-policy?submittedFrom=2026-05-01&submittedTo=2026-10-31&productProviderId=b2&pageSize=1')

    await wrapper.get('.button--primary').trigger('click')
    await flushPromises()

    expect(fake.downloadPost.mock.calls.map(([path]) => path)).toEqual(['/api/datasets/stats-policy/export?submittedFrom=2026-05-01&submittedTo=2026-10-31&productProviderId=b2'])
  })

  it('E12_D3_FiltersADatasetDoesNotTake_AreNotSentForIt', async () => {
    const fake = api(standard)
    await open('/reports/datasets?dataset=dataset-brokers&submittedFrom=2026-05-01&productProviderId=b2&branchId=b1')

    // D.2 takes the branch only: the period and the provider chosen for D.3 stay in the address and are not applied to D.2.
    expect(datasetCalls(fake).at(-1)).toBe('/api/datasets/brokers?branchId=b1&pageSize=1')
  })

  it('ADR0057_ADownloadTooLargeForOneRequest_IsPreparedInTheBackground_ListedWithItsStatus_AndDownloadedWhenReady', async () => {
    let status: ReportExport['status'] = 'Pending'
    const prepared = (): ReportExport => ({
      id: 'x1',
      reportCode: 'dataset-stats-policy',
      fileName: 'D.3_Stats_Policy_2026-11-21.xlsx',
      status,
      failureReason: null,
      sizeBytes: null,
      requestedAt: '2026-11-21T10:00:00Z',
      completedAt: null,
      expiresAt: '2026-11-28T10:00:00Z',
    })
    let asked = false
    const fake = installFakeApi((path) => {
      if (path.startsWith('/api/datasets/stats-policy/export')) {
        asked = true
        return { blob: new Blob(['{"exportId":"x1"}'], { type: 'application/json' }), fileName: null }
      }
      if (path === '/api/datasets/exports') {
        return { exports: asked ? [prepared()] : [] }
      }
      if (path === '/api/datasets/exports/x1/content') {
        return { blob: new Blob(['xlsx'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName: 'D.3_Stats_Policy_2026-11-21.xlsx' }
      }
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      return standard(path)
    })
    const { wrapper } = await open('/reports/datasets?dataset=dataset-stats-policy')

    expect(wrapper.find('#datasets-prepared').exists()).toBe(false)
    await wrapper.get('.button--primary').trigger('click')
    await flushPromises()

    // No file is saved: the screen says the file is being prepared and lists it.
    expect(createdLinks).toBe(0)
    expect(wrapper.get('.datasets__queued').text()).toContain('being prepared in the background')
    expect(wrapper.get('#datasets-prepared').text()).toBe('Being prepared')
    expect(wrapper.get('.datasets__status').text()).toBe('Waiting to start')

    status = 'Ready'
    await wrapper.findAll('button').find((button) => button.text() === 'Refresh the list')?.trigger('click')
    await flushPromises()
    await wrapper.get('[aria-label="Download D.3_Stats_Policy_2026-11-21.xlsx"]').trigger('click')
    await flushPromises()

    // ADR-0063: the prepared file through the API, saved under its name.
    expect(fake.download).toHaveBeenCalledWith('/api/datasets/exports/x1/content')
    expect(createdLinks).toBe(1)
  })

  it('ADR0057_ADownloadOverTheCellCapOfABackgroundExport_IsRefused_WithTheLimitTheAPIGives', async () => {
    installFakeApi((path) => {
      if (path.includes('/export') && !path.startsWith('/api/datasets/exports')) {
        throw problem(422, 'report.export-too-large', 'This export has more than 13,888 rows, more than an export can hold for now. Narrow the filters (a shorter period, one branch or one provider) and ask for it again.')
      }
      if (path === '/api/datasets/exports') {
        return { exports: [] }
      }
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      return standard(path)
    })
    const { wrapper } = await open('/reports/datasets?dataset=dataset-brokers')

    await wrapper.get('.button--primary').trigger('click')
    await flushPromises()

    expect(wrapper.get('.datasets__failure').text()).toContain('more than 13,888 rows')
    expect(wrapper.find('.datasets__queued').exists()).toBe(false)
    expect(wrapper.find('#datasets-prepared').exists()).toBe(false)
  })

  it('ADR0057_TheOrganisationsLimitOfExportsUnderWay_IsShownAsARefusal', async () => {
    installFakeApi((path) => {
      if (path.includes('/export') && !path.startsWith('/api/datasets/exports')) {
        throw problem(429, 'report.rate-limited', 'Your organisation has run too many reports for now. Try again shortly.')
      }
      if (path === '/api/datasets/exports') {
        return { exports: [] }
      }
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      return standard(path)
    })
    const { wrapper } = await open('/reports/datasets?dataset=dataset-brokers')

    await wrapper.get('.button--primary').trigger('click')
    await flushPromises()

    expect(wrapper.get('.datasets__failure').text()).toBe('Your organisation has run too many reports for now. Try again shortly.')
    expect(wrapper.find('.datasets__queued').exists()).toBe(false)
  })

  it('E12_R06_DownloadAgain_ExportsWithTheFiltersOfThatDownload', async () => {
    const fake = api(standard)
    const { wrapper } = await open()

    await wrapper.get('.datasets__again').trigger('click')
    await flushPromises()

    expect(wrapper.get('.datasets__again').attributes('aria-label')).toBe('Download again D.1_National_Report_2026-11-19.xlsx')
    expect(fake.downloadPost.mock.calls.map(([path]) => path)).toEqual(['/api/datasets/national-report/export?branchId=b1'])
  })

  it('Download_Refused_ShowsTheRefusalBesideTheDatasets', async () => {
    const fake = installFakeApi((path) => {
      if (path === '/api/datasets/exports') {
        return { exports: [] }
      }
      if (path.includes('/export')) {
        throw problem(429, 'report.rate-limited', 'Your organisation has run too many reports for now. Try again shortly.')
      }
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      return standard(path)
    })
    const { wrapper } = await open()

    await wrapper.get('.button--primary').trigger('click')
    await flushPromises()

    expect(fake.downloadPost).toHaveBeenCalledTimes(1)
    expect(wrapper.get('.datasets__failure').text()).toBe('Your organisation has run too many reports for now. Try again shortly.')
    expect(wrapper.get('.button--primary').attributes('disabled')).toBeUndefined()
  })

  it('Datasets_NoRecentDownload_AndNoRow_SaySo', async () => {
    api((path) => (path === '/api/datasets' ? datasetList(false) : { ...datasetSize(0), figuresAsAt: null }))
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('You have not downloaded a dataset yet.')
    expect(wrapper.get('.estimate').text()).toContain('No rows for these filters within your scope.')
    expect(wrapper.get('.estimate').text()).toContain('The figures have not been refreshed yet')
  })

  it('Datasets_NoDataset_ShowsTheEmptyState', async () => {
    api(() => ({ figuresAsAt: null, datasets: [], recentExports: [] }))
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('There is no dataset to download yet.')
    expect(wrapper.find('.button--primary').exists()).toBe(false)
  })

  it('Datasets_LoadFails_ShowsErrorAndRetries', async () => {
    let fail = true
    api((path) => {
      if (fail) {
        throw problem(500, 'Failure', 'The datasets could not be read.')
      }
      return standard(path)
    })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('The datasets could not be read.')
    fail = false
    await wrapper.get('.view-state button').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.datasets__name')).toHaveLength(3)
  })

  it('Estimate_CountFails_ShowsTheFailureInPlace_AndRetries', async () => {
    let fail = true
    api((path) => {
      if (path === '/api/datasets') {
        return datasetList()
      }
      if (fail) {
        throw problem(503, 'report.timed-out', 'The dataset took too long. Narrow the filters and try again.')
      }
      return datasetSize(3)
    })
    const { wrapper } = await open()

    expect(wrapper.get('.estimate--error').text()).toContain('The dataset took too long.')
    // The datasets and the download stay on screen.
    expect(wrapper.findAll('.datasets__name')).toHaveLength(3)
    fail = false
    await wrapper.get('.estimate--error button').trigger('click')
    await flushPromises()

    expect(wrapper.get('.estimate').text()).toContain('3 rows.')
  })

  it('Menu_WithDatasetExport_OffersTheDatasets_AndWithoutItDoesNot', async () => {
    installFakeApi((path) => (path === '/api/datasets' ? datasetList() : reportMenu()))
    seedSession(sampleMe({ permissions: ['system.access', 'reports.view', 'dataset.export'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/reports')
    const menu = mount(ReportsMenuView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()

    expect(menu.findAll('.reports__open').map((link) => link.attributes('href'))).toContain('/reports/datasets?dataset=dataset-national-report')
    expect(menu.findAll('.reports-nav__item').map((item) => item.text())).toContain('Datasets (Excel)')
    menu.unmount()

    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['system.access', 'reports.view'] }))
    const plain = mount(ReportsMenuView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()

    expect(plain.findAll('.reports__open').map((link) => link.attributes('href')).filter((href) => href?.startsWith('/reports/datasets'))).toEqual([])
    expect(plain.findAll('.reports-nav__item').map((item) => item.text())).not.toContain('Datasets (Excel)')
  })
})

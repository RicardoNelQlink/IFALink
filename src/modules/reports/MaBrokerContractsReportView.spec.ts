import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { FRESHNESS_PATH, REPORT_MENU_PATH, maBrokerContracts, reportFreshness } from './fixtures'
import MaBrokerContractsReportView from './MaBrokerContractsReportView.vue'

describe('MaBrokerContractsReportView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function api(handler: (path: string) => unknown) {
    return installFakeApi((path) => {
      if (path === FRESHNESS_PATH) {
        return reportFreshness()
      }
      if (path.startsWith('/api/lookups/branches')) {
        return { items: [{ id: 'b1', name: 'Durban' }], nextCursor: null }
      }
      if (path.startsWith('/api/lookups/')) {
        return { items: [{ id: 'm1', name: 'Mary Example' }], nextCursor: null }
      }
      return handler(path)
    })
  }

  function reportCalls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/reports') && path !== FRESHNESS_PATH && path !== REPORT_MENU_PATH)
  }

  async function open(url = '/reports/ma-broker-contracts') {
    seedSession(sampleMe({ permissions: ['system.access', 'reports.view'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(MaBrokerContractsReportView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  function cells(wrapper: Awaited<ReturnType<typeof open>>['wrapper'], table: number): string[][] {
    const rows = wrapper.findAll('table').at(table)?.findAll('tr') ?? []
    return rows.map((row) => row.findAll('th, td').map((cell) => cell.text()))
  }

  it('E12_AC05_Report1_ShowsContractsByProviderAndBrokers_WithTotals', async () => {
    const fake = api(() => maBrokerContracts())
    const { wrapper } = await open()

    expect(reportCalls(fake)).toEqual(['/api/reports/ma-broker-contracts'])
    expect(wrapper.get('h1').text()).toBe('Report 1: MA vs Broker Contracts vs Brokers')
    expect(cells(wrapper, 0)).toEqual([
      ['Marketing Assistant', 'Provider One', 'Provider Two', 'Total contracts'],
      ['Mary Example', '3', '1', '4'],
      ['Neil Example', '0', '2', '2'],
      ['No Marketing Assistant', '1', '0', '1'],
      ['Total', '4', '3', '7'],
    ])
    expect(cells(wrapper, 1)).toEqual([
      ['Marketing Assistant', 'Brokers supported'],
      ['Mary Example', '2'],
      ['Neil Example', '1'],
      ['No Marketing Assistant', '1'],
      ['Total', '4'],
    ])
    // One stamp per report: "Data as at" under the title, none in the body (frames 59n to 59q).
    expect(wrapper.text()).not.toContain('Figures as at')
    expect(wrapper.text()).toContain('Contracts of every status are counted, terminated included.')
  })

  it('Report1_ContractsUnderInactiveProviders_ShowAnOtherProvidersColumn', async () => {
    const base = maBrokerContracts()
    const report = {
      ...base,
      rows: base.rows.map((row, index) => (index === 0 ? { ...row, otherProviderContracts: 2 } : row)),
      totals: { ...base.totals, otherProviderContracts: 2 },
    }
    api(() => report)
    const { wrapper } = await open()

    expect(cells(wrapper, 0)[0]).toEqual(['Marketing Assistant', 'Provider One', 'Provider Two', 'Other providers', 'Total contracts'])
    expect(cells(wrapper, 0)[1]).toEqual(['Mary Example', '3', '1', '2', '4'])
  })

  it('E12_R06_FiltersInTheRouteQuery_AreSentToTheApi', async () => {
    const fake = api(() => maBrokerContracts())
    await open('/reports/ma-broker-contracts?asAt=2026-10-31&branchId=b1&maStaffId=m1')

    expect(reportCalls(fake)).toEqual(['/api/reports/ma-broker-contracts?asAt=2026-10-31&branchId=b1&maStaffId=m1'])
  })

  it('E12_R06_Apply_PutsTheChosenFiltersInTheRouteQuery_AndReadsAgain', async () => {
    const fake = api(() => maBrokerContracts())
    const { wrapper, router } = await open()

    await wrapper.get('input[type="date"]').setValue('2026-10-31')
    await wrapper.get('select').setValue('b1')
    expect(reportCalls(fake)).toHaveLength(1)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ asAt: '2026-10-31', branchId: 'b1' })
    expect(reportCalls(fake).at(-1)).toBe('/api/reports/ma-broker-contracts?asAt=2026-10-31&branchId=b1')
  })

  it('E12_R08_Export_DownloadsWhatTheScreenShows', async () => {
    const fake = api(() => maBrokerContracts())
    fake.download.mockResolvedValue({ blob: new Blob(['x']), fileName: 'ma-broker-contracts.xlsx' })
    const create = vi.fn(() => 'blob:fake')
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() })
    const { wrapper } = await open('/reports/ma-broker-contracts?branchId=b1')

    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()

    expect(fake.download).toHaveBeenCalledWith('/api/reports/ma-broker-contracts/export?branchId=b1')
    expect(create).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })

  it('ADR0057_Decision9_Report1_ALargeExportQueuedByTheApi_IsAnnounced_AndNotSavedAsAFile', async () => {
    const fake = api(() => maBrokerContracts())
    // The API records a large export and answers with its JSON record, which has no file name.
    fake.download.mockResolvedValue({ blob: new Blob(['{"id":"e1"}'], { type: 'application/json' }), fileName: null })
    const create = vi.fn(() => 'blob:fake')
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() })
    const { wrapper } = await open()

    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()

    expect(create).not.toHaveBeenCalled()
    expect(wrapper.get('.export [role="status"]').text()).toContain('This export is large, so it is being prepared in the background.')
    vi.unstubAllGlobals()
  })

  it('Report1_ExportRateLimited_ShowsTheReason', async () => {
    const fake = api(() => maBrokerContracts())
    fake.download.mockRejectedValue(problem(429, 'report.rate-limited', 'Too many exports. Try again later.'))
    const { wrapper } = await open()

    await wrapper.findAll('button').find((button) => button.text() === 'Export to Excel')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('.export [role="alert"]').text()).toContain('Too many exports. Try again later.')
  })

  it('E12_R05_Report1_Refused_ShowsTheRefusal_AndNoExport', async () => {
    api(() => {
      throw problem(403, 'permission.not-granted', 'You do not have permission to do this.')
    })
    const { wrapper } = await open()

    expect(wrapper.get('.view-state--refused').text()).toContain('You do not have permission to do this.')
    expect(wrapper.findAll('button').some((button) => button.text() === 'Export to Excel')).toBe(false)
  })

  it('Report1_LoadFails_ShowsErrorAndRetries', async () => {
    let fail = true
    const fake = api(() => {
      if (fail) {
        throw problem(503, 'report.timed-out', 'The report took too long. Narrow the filters and try again.')
      }
      return maBrokerContracts()
    })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The report took too long.')
    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('table')).toHaveLength(2)
    expect(reportCalls(fake)).toHaveLength(2)
  })

  it('Report1_Loading_ShowsLoadingState', async () => {
    api(() => new Promise(() => undefined))
    const { wrapper } = await open()

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  it('Report1_NothingInScope_ShowsEmptyState_AndClearsTheFilters', async () => {
    const empty = { ...maBrokerContracts(), rows: [], totals: { maStaffId: null, maName: null, contractsByProvider: [0, 0], otherProviderContracts: 0, totalContracts: 0, brokers: 0 } }
    api(() => empty)
    const { wrapper, router } = await open('/reports/ma-broker-contracts?branchId=b1')

    expect(wrapper.text()).toContain('There are no broker contracts or brokers for these filters within your scope.')
    // D4: an empty report still says when its figures are from.
    expect(wrapper.text()).toContain('Figures as at')
    await wrapper.findAll('button').find((button) => button.text() === 'Clear the filters')?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({})
  })
})

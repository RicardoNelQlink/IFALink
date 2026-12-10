import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { FRESHNESS_PATH, reportFreshness, tasksNewBusiness } from './fixtures'
import type { ReportFreshness } from './reportsApi'
import TasksNewBusinessReportView from './TasksNewBusinessReportView.vue'
import { REFRESH_POLL_MS } from './useReportFreshness'

/**
 * "Data as at", the out-of-date notice and "Refresh report" on a report screen (frames 59n to 59q; ADR-0060 decisions 2 and 3),
 * through Report 2, whose frame (ReportShell) every report but Report 1 shares.
 */
describe('Report freshness and refresh', () => {
  const REPORT_PATH = '/api/reports/tasks-new-business-servicing'

  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  interface Answers {
    freshness: () => ReportFreshness
    refresh?: () => unknown
  }

  function api(answers: Answers) {
    return installFakeApi((path) => {
      if (path === FRESHNESS_PATH) {
        return answers.freshness()
      }
      if (path === '/api/reports/refresh') {
        return answers.refresh?.() ?? { requestedAt: '2026-11-24T12:16:00Z' }
      }
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      return tasksNewBusiness()
    })
  }

  async function open(permissions: string[] = ['system.access', 'reports.view', 'reports.refresh']) {
    seedSession(sampleMe({ permissions }))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/reports/tasks-new-business-servicing')
    const wrapper = mount(TasksNewBusinessReportView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return wrapper
  }

  function refreshButton(wrapper: Awaited<ReturnType<typeof open>>) {
    return wrapper.findAll('.page-header button').find((button) => /Refresh/.test(button.text()))
  }

  it('ADR0060_D2_ShowsDataAsAtUnderTheTitle_AndNoRefreshWithoutThePermission', async () => {
    api({ freshness: () => reportFreshness({ figuresAsAt: '2026-11-24T12:15:00Z' }) })
    const wrapper = await open(['system.access', 'reports.view'])

    expect(wrapper.get('.page-header__subtitle').text()).toBe('Data as at 24 Nov 2026, 14:15')
    expect(refreshButton(wrapper)).toBeUndefined()
    expect(wrapper.find('.report-notice').exists()).toBe(false)
  })

  it('ADR0060_D2_BeforeTheFirstRefresh_SaysSo', async () => {
    api({ freshness: () => reportFreshness({ figuresAsAt: null }) })
    const wrapper = await open()

    expect(wrapper.get('.page-header__subtitle').text()).toBe('The figures have not been refreshed yet')
  })

  it('ADR0060_D2_FiguresThatMayBeOutOfDate_ShowTheNotice_WithRefreshForAHolder', async () => {
    api({ freshness: () => reportFreshness({ figuresAsAt: '2026-11-24T11:30:00Z', mayBeOutOfDate: true }) })
    const wrapper = await open()

    const notice = wrapper.get('.report-notice--warning')
    expect(notice.text()).toContain('Figures may be out of date')
    expect(notice.text()).toContain('The last refresh was at 13:30, more than two refresh intervals ago. The figures may not include the latest changes.')
    expect(notice.get('button').text()).toBe('Refresh report')
  })

  it('ADR0060_D2_TheOutOfDateNotice_OffersNoRefreshWithoutThePermission', async () => {
    api({ freshness: () => reportFreshness({ mayBeOutOfDate: true }) })
    const wrapper = await open(['system.access', 'reports.view'])

    expect(wrapper.get('.report-notice--warning').find('button').exists()).toBe(false)
  })

  it('ADR0060_D3_RefreshReport_AsksForARefresh_ShowsItUnderWay_AndReloadsTheReportOnceTheFiguresAreNewer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    let asAt = '2026-11-24T12:15:00Z'
    const fake = api({ freshness: () => reportFreshness({ figuresAsAt: asAt }) })
    const wrapper = await open()
    const reportReads = () => fake.get.mock.calls.filter(([path]) => path.startsWith(REPORT_PATH)).length
    expect(reportReads()).toBe(1)

    await refreshButton(wrapper)?.trigger('click')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith('/api/reports/refresh')
    expect(refreshButton(wrapper)?.text()).toBe('Refreshing…')
    expect(refreshButton(wrapper)?.attributes('disabled')).toBeDefined()
    const notice = wrapper.get('.report-notice')
    expect(notice.text()).toContain('Refreshing the report')
    expect(notice.text()).toContain('Started at 14:16. The figures update when the refresh finishes, usually within two minutes.')

    // Not finished at the first check: still under way, the report not read again.
    await vi.advanceTimersByTimeAsync(REFRESH_POLL_MS)
    await flushPromises()
    expect(reportReads()).toBe(1)

    asAt = '2026-11-24T12:16:30Z'
    await vi.advanceTimersByTimeAsync(REFRESH_POLL_MS)
    await flushPromises()
    expect(reportReads()).toBe(2)
    expect(wrapper.find('.report-notice').exists()).toBe(false)
    expect(refreshButton(wrapper)?.text()).toBe('Refresh report')
    expect(wrapper.get('.page-header__subtitle').text()).toBe('Data as at 24 Nov 2026, 14:16')
  })

  it('ADR0060_D3_OverTheOrganisationsLimit_SaysWhenItMayRefreshAgain_AndDisablesTheButton', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(new Date('2026-11-24T12:16:00Z'))
    api({
      freshness: () => reportFreshness(),
      refresh: () => {
        throw new ApiError({
          status: 429,
          code: 'report.refresh-limited',
          title: 'Your organisation can refresh the reports 4 times an hour. Try again later.',
          correlationId: 'corr-0001',
          problem: { code: 'report.refresh-limited', refreshesPerHour: 4, retryAt: '2026-11-24T13:15:00Z' },
        })
      },
    })
    const wrapper = await open()

    await refreshButton(wrapper)?.trigger('click')
    await flushPromises()

    const notice = wrapper.get('.report-notice')
    expect(notice.text()).toContain('Refresh limit reached')
    expect(notice.text()).toContain('Your organisation can refresh the reports 4 times an hour. You can refresh again at 15:15.')
    expect(refreshButton(wrapper)?.text()).toBe('Refresh report')
    expect(refreshButton(wrapper)?.attributes('disabled')).toBeDefined()

    // At the time the API gave, the button is offered again.
    await vi.advanceTimersByTimeAsync(59 * 60_000)
    await flushPromises()
    expect(wrapper.find('.report-notice').exists()).toBe(false)
    expect(refreshButton(wrapper)?.attributes('disabled')).toBeUndefined()
  })

  it('ADR0060_D3_ARefusedRefresh_IsShown', async () => {
    api({
      freshness: () => reportFreshness(),
      refresh: () => {
        throw problem(403, 'permission.not-granted', 'You do not have permission to do this.')
      },
    })
    const wrapper = await open()

    await refreshButton(wrapper)?.trigger('click')
    await flushPromises()

    const notice = wrapper.get('.report-notice--danger')
    expect(notice.text()).toContain('The refresh could not be requested')
    expect(refreshButton(wrapper)?.attributes('disabled')).toBeUndefined()
  })

  it('ADR0060_D2_AFailedFreshnessRead_IsShown_AndRetries', async () => {
    let fail = true
    api({
      freshness: () => {
        if (fail) {
          throw problem(503, '', 'The service is not available.')
        }
        return reportFreshness()
      },
    })
    const wrapper = await open()

    const notice = wrapper.get('.report-notice--danger')
    expect(notice.text()).toContain('When the figures are from could not be loaded')
    fail = false
    await notice.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.find('.report-notice').exists()).toBe(false)
    expect(wrapper.get('.page-header__subtitle').text()).toBe('Data as at 24 Nov 2026, 14:15')
  })
})

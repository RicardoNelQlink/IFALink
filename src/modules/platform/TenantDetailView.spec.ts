import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { sampleHistory, TENANT_A, TENANT_B } from './fixtures'
import { sampleReconciliation, sampleRebuild, sampleReporting, SUPER_USER_ID } from './reportingFixtures'
import type { TenantReporting } from './tenantReportingApi'
import TenantDetailView from './TenantDetailView.vue'

const LIST = '/api/platform/tenants'
const reportingPath = (id: string): string => `/api/platform/tenants/${id}/reporting`
const REASON = 'Nightly reconciliation found a commission difference.'

const mounted: VueWrapper[] = []

type Handler = (path: string, body?: unknown) => unknown

async function open(reporting: () => unknown = () => sampleReporting(), tenantId = TENANT_A.id, overrides: Handler = () => undefined) {
  const fake = installFakeApi((path, body) => {
    const custom = overrides(path, body)
    if (custom !== undefined) {
      return custom
    }
    if (path === LIST) {
      return { items: [TENANT_A, TENANT_B] }
    }
    if (path.endsWith('/history')) {
      return sampleHistory()
    }
    return reporting()
  })
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/platform/tenants/${tenantId}`)
  const wrapper = mount(TenantDetailView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  mounted.push(wrapper)
  return { wrapper, router, fake }
}

/** The Reporting panel: the page also holds the change history's table. */
function reportingPanel(wrapper: VueWrapper) {
  return wrapper.get('section[aria-labelledby="tenant-reporting-title"]')
}

function rebuildButton(wrapper: VueWrapper) {
  const button = wrapper.findAll('button').find((item) => item.text().startsWith('Rebuild') && item.text() !== 'Rebuild')
  if (button === undefined) {
    throw new Error('No rebuild button')
  }
  return button
}

async function rebuildWith(wrapper: VueWrapper, reason: string): Promise<void> {
  await rebuildButton(wrapper).trigger('click')
  await flushPromises()
  await wrapper.get('dialog textarea').setValue(reason)
  const confirm = wrapper.findAll('dialog button').find((item) => item.text() === 'Rebuild')
  await confirm?.trigger('click')
  await flushPromises()
}

describe('TenantDetailView', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    vi.useRealTimers()
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['tenant.manage'] }))
  })

  it('ADR0060_61l_Loaded_ShowsTheTenantDataAsAtAndTheNightlyReconciliationWithItsDifferences', async () => {
    const { wrapper, fake } = await open()

    expect(fake.get).toHaveBeenCalledWith(reportingPath(TENANT_A.id), expect.anything())
    expect(wrapper.text()).toContain(`Tenant: ${TENANT_A.name}`)
    expect(wrapper.text()).toContain(TENANT_A.hostname)
    expect(wrapper.text()).toContain('Data as at')
    expect(wrapper.text()).toContain('Differences found')
    const rows = reportingPanel(wrapper).findAll('tbody tr')
    expect(rows.map((row) => row.get('th').text())).toEqual([
      'Policies (rows) 3 rows missing',
      'Policies: annual premium (total)',
      'Policies: final IFAnet revenue paid (total)',
      'Cases (rows)',
    ])
    expect(rows[1]?.text()).toContain('R 1 284 050.00')
    expect(rows[1]?.text()).toContain('R 2 150.00')
    expect(rows[1]?.classes()).toContain('reconciliation__row--differs')
    expect(rows[3]?.classes()).not.toContain('reconciliation__row--differs')
    expect(rebuildButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('ADR0060_61l_BeforeTheFirstRefreshAndNightlyRun_SaysSo', async () => {
    const { wrapper } = await open(() => sampleReporting({ figuresAsAt: null, lastReconciliation: null }))

    expect(wrapper.text()).toContain('Not refreshed yet')
    expect(wrapper.text()).toContain('Not run yet')
    expect(wrapper.text()).toContain('its first result appears here the morning after')
    expect(reportingPanel(wrapper).find('table').exists()).toBe(false)
  })

  it('ADR0060_61l_NoDifferences_IsShownAsSuch', async () => {
    const clean = sampleReconciliation({ differs: false, tables: [{ table: 'case_fact', sourceRows: 5, reportingRows: 5, missing: 0, mismatched: 0, orphaned: 0, totals: [], differs: false }] })
    const { wrapper } = await open(() => sampleReporting({ lastReconciliation: clean }))

    expect(wrapper.text()).toContain('No differences')
    expect(wrapper.text()).not.toContain('Differences found')
  })

  it('ADR0060_61m_Rebuild_PostsTheTrimmedReason_AndShowsItWaiting', async () => {
    const pending = sampleReporting({ rebuild: sampleRebuild() })
    const { wrapper, fake } = await open(() => sampleReporting(), TENANT_A.id, (path, body) => (body !== undefined ? pending : undefined))

    await rebuildWith(wrapper, `  ${REASON}  `)

    expect(fake.post).toHaveBeenCalledWith(`${reportingPath(TENANT_A.id)}/rebuild`, { reason: REASON })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('Rebuild waiting to start')
    expect(wrapper.text()).toContain(SUPER_USER_ID)
    expect(wrapper.text()).toContain(REASON)
    expect(rebuildButton(wrapper).text()).toBe('Rebuilding…')
    expect(rebuildButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('ADR0060_61m_AShortReason_IsRefusedInTheDialog_AndNothingIsSent', async () => {
    const { wrapper, fake } = await open()

    await rebuildWith(wrapper, 'too short')

    expect(fake.post).not.toHaveBeenCalled()
    expect(wrapper.get('dialog [role="alert"]').text()).toContain('at least 10 characters')
  })

  it('ADR0060_61m_ARefusal_IsShownInTheDialog', async () => {
    const { wrapper } = await open(() => sampleReporting(), TENANT_A.id, (path, body) => {
      if (body !== undefined) {
        throw problem(409, 'tenant.not-active', 'The tenant is not active, so its reporting tables cannot be rebuilt.')
      }
      return undefined
    })

    await rebuildWith(wrapper, REASON)

    expect(wrapper.get('dialog [role="alert"]').text()).toContain('The tenant is not active')
  })

  it('ADR0060_61m_ARebuildAlreadyRunning_ClosesTheDialog_AndReadsThePanelAgain', async () => {
    let reads = 0
    const { wrapper, fake } = await open(
      () => {
        reads += 1
        return reads === 1 ? sampleReporting() : sampleReporting({ rebuild: sampleRebuild({ state: 'Running', startedAt: '2026-11-25T12:21:00Z' }) })
      },
      TENANT_A.id,
      (path, body) => {
        if (body !== undefined) {
          throw problem(409, 'reporting.rebuild-in-progress', "A rebuild of this tenant's reporting tables is already waiting or running.")
        }
        return undefined
      },
    )

    await rebuildWith(wrapper, REASON)

    expect(fake.post).toHaveBeenCalledOnce()
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('already waiting or running')
    expect(wrapper.text()).toContain('Rebuild in progress')
  })

  it('ADR0060_61n_61o_WhileRunning_ReadsAgainUntilFinished_ThenShowsTheReconciliationAfterTheRebuild', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false, toFake: ['setInterval', 'clearInterval'] })
    const running = sampleReporting({ rebuild: sampleRebuild({ state: 'Running', startedAt: '2026-11-25T12:21:00Z' }) })
    const finished: TenantReporting = sampleReporting({
      rebuild: sampleRebuild({
        state: 'Finished',
        startedAt: '2026-11-25T12:21:00Z',
        completedAt: '2026-11-25T12:31:00Z',
        reconciliation: sampleReconciliation({ differs: false, tables: [{ table: 'case_fact', sourceRows: 5, reportingRows: 5, missing: 0, mismatched: 0, orphaned: 0, totals: [], differs: false }] }),
      }),
    })
    let current: TenantReporting = running
    const { wrapper, fake } = await open(() => current)

    expect(wrapper.text()).toContain('Rebuild in progress')
    expect(wrapper.text()).toContain('Reports show the previous figures until the rebuild finishes.')
    const readsBefore = fake.get.mock.calls.filter(([path]) => path === reportingPath(TENANT_A.id)).length

    current = finished
    await vi.advanceTimersByTimeAsync(10_000)
    await flushPromises()

    expect(fake.get.mock.calls.filter(([path]) => path === reportingPath(TENANT_A.id)).length).toBe(readsBefore + 1)
    expect(wrapper.text()).toContain('Rebuild finished')
    expect(wrapper.text()).toContain('Reconciliation after the rebuild')
    expect(reportingPanel(wrapper).findAll('table')).toHaveLength(2)
    expect(rebuildButton(wrapper).text()).toBe('Rebuild reporting tables')

    await vi.advanceTimersByTimeAsync(30_000)
    await flushPromises()
    expect(fake.get.mock.calls.filter(([path]) => path === reportingPath(TENANT_A.id)).length).toBe(readsBefore + 1)
  })

  it('ADR0060_AFailedRebuild_ShowsWhyAndCanBeAskedForAgain', async () => {
    const { wrapper } = await open(() =>
      sampleReporting({ rebuild: sampleRebuild({ state: 'Failed', startedAt: '2026-11-25T12:21:00Z', completedAt: '2026-11-25T12:25:00Z', failureReason: 'The rebuild timed out.' }) }),
    )

    expect(wrapper.get('[role="alert"]').text()).toContain('The rebuild timed out.')
    expect(rebuildButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('ADR0060_ASuspendedTenant_CannotBeRebuilt', async () => {
    const { wrapper } = await open(() => sampleReporting({ tenantId: TENANT_B.id }), TENANT_B.id)

    expect(rebuildButton(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain("Only an Active tenant's reporting tables can be rebuilt.")
  })

  it('ADR0060_TheReportingReadFails_ThePanelShowsTheErrorAndTheTenantStays', async () => {
    const { wrapper } = await open(() => {
      throw problem(500, 'server.error', 'The reporting could not be read.')
    })

    expect(wrapper.text()).toContain(TENANT_A.hostname)
    expect(wrapper.text()).toContain('The reporting could not be read.')
  })

  it('Detail_AnUnknownTenant_SaysItNoLongerExists', async () => {
    const { wrapper } = await open(() => sampleReporting(), '00000000-0000-4000-8000-0000000000c9')

    expect(wrapper.text()).toContain('This tenant no longer exists.')
  })

  it('BRS17_Notifications_TheTenantsPreferences_AreShownReadOnly', async () => {
    const preferences = {
      items: [
        { type: 'CaseAssigned', name: 'Case assigned', description: 'A case is assigned.', mandatory: true, mandatoryReason: 'FR04.10: always.', enabled: true, version: null, id: null },
        { type: 'UploadInfected', name: 'Upload refused by the malware scan', description: 'A file was refused.', mandatory: false, mandatoryReason: null, enabled: false, version: 4, id: '00000000-0000-4000-8000-000000000a01' },
      ],
    }
    const { wrapper, fake } = await open(undefined, TENANT_A.id, (path) => (path.endsWith('/notification-preferences') ? preferences : undefined))

    expect(fake.get).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_A.id}/notification-preferences`, expect.anything())
    const panel = wrapper.get('section[aria-labelledby="tenant-notifications-title"]')
    expect(panel.text()).toContain('Read only.')
    expect(panel.text()).toContain('Upload refused by the malware scan')
    expect(panel.text()).toContain('Off')
    expect(panel.text()).toContain('Always on')
    expect(panel.find('[role="switch"]').exists()).toBe(false)
    expect(panel.find('textarea').exists()).toBe(false)
  })

  it('BRS17_Notifications_ThePreferencesReadIsRefused_ThePanelSaysSoAndTheTenantStays', async () => {
    const { wrapper } = await open(undefined, TENANT_A.id, (path) => {
      if (path.endsWith('/notification-preferences')) {
        throw problem(403, 'permission.not-granted', 'You do not have permission to see these preferences.')
      }
      return undefined
    })

    expect(wrapper.get('section[aria-labelledby="tenant-notifications-title"]').text()).toContain('You do not have permission to see these preferences.')
    expect(wrapper.text()).toContain(`Tenant: ${TENANT_A.name}`)
  })

  it('IFALink_qf14_27d_StatusActions_OnTheTenantPage_ActivateUnavailableWhileActive', async () => {
    const { wrapper } = await open()

    const group = wrapper.get('[role="group"][aria-label="Status actions"]')
    const buttons = group.findAll('button')
    expect(buttons.map((item) => item.text())).toEqual(['Suspend tenant', 'Activate tenant', 'Deactivate tenant'])
    expect(buttons[0]?.attributes('disabled')).toBeUndefined()
    expect(buttons[1]?.attributes('disabled')).toBeDefined()
    expect(buttons[2]?.attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).toContain('Each action asks for a reason and is recorded in the audit trail.')
  })

  it('IFALink_qf14_27d_Suspend_RequiresAReason_PostsIt_ShowsSuspended_AndReadsTheHistoryAgain', async () => {
    const { wrapper, fake } = await open(undefined, TENANT_A.id, (path) => (path.endsWith('/suspend') ? { ...TENANT_A, status: 'Suspended' } : undefined))
    const historyReads = (): number => fake.get.mock.calls.filter(([path]) => path.endsWith('/history')).length
    const before = historyReads()

    await wrapper.findAll('button').find((item) => item.text() === 'Suspend tenant')?.trigger('click')
    await flushPromises()
    expect(wrapper.get('dialog h2').text()).toBe(`Suspend ${TENANT_A.name}?`)
    const confirm = () => wrapper.findAll('dialog button').find((item) => item.text() === 'Suspend tenant')
    expect(confirm()?.attributes('disabled')).toBeDefined()
    await wrapper.get('dialog textarea').setValue('  Move to storage account secondary (CR-0142).  ')
    await confirm()?.trigger('click')
    await flushPromises()

    expect(fake.post).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_A.id}/suspend`, { reason: 'Move to storage account secondary (CR-0142).' })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.get('.tenant-facts .status-pill').text()).toBe('Suspended')
    expect(wrapper.text()).toContain(`${TENANT_A.name} was suspended.`)
    const buttons = wrapper.get('[role="group"][aria-label="Status actions"]').findAll('button')
    expect(buttons[0]?.attributes('disabled')).toBeDefined()
    expect(buttons[1]?.attributes('disabled')).toBeUndefined()
    expect(historyReads()).toBe(before + 1)
  })

  it('IFALink_qf14_27d_Deactivate_Refused_ShowsTheReasonInsideTheDialog', async () => {
    const { wrapper } = await open(undefined, TENANT_A.id, (path) => {
      if (path.endsWith('/deactivate')) {
        throw problem(409, 'tenant.already-deactivated', 'The tenant is already deactivated.')
      }
      return undefined
    })

    await wrapper.findAll('button').find((item) => item.text() === 'Deactivate tenant')?.trigger('click')
    await flushPromises()
    await wrapper.get('dialog textarea').setValue('Contract ended')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Deactivate tenant')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog [role="alert"]').text()).toContain('The tenant is already deactivated.')
  })

  it('IFALink_qf14_27d_ChangeHistory_ListsTheChangesWithWhenByAndWhat', async () => {
    const { wrapper, fake } = await open()

    expect(fake.get).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_A.id}/history`, expect.anything())
    const card = wrapper.get('section[aria-labelledby="tenant-history-heading"]')
    expect(card.get('h2').text()).toBe('Change history')
    const rows = card.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.text()).toContain('Super User')
    expect(rows[0]?.text()).toContain('Requests per minute: empty → 600')
    expect(rows[1]?.text()).toContain('Tenant created: code ALPHA, host alpha.example.org')
  })
})

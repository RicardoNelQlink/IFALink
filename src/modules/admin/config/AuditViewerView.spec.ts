import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeApi, problem } from '../../../test/api'
import { setTenantTimeZone } from '../format'
import AuditViewerView from './AuditViewerView.vue'
import { ACTOR_ID, AUDIT_EVENT, buttonNamed, ENTITY_ID, openAt, unmountAll } from './fixtures'

const PERMISSIONS = ['audit.view']

describe('AuditViewerView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(() => {
    unmountAll()
    setTenantTimeZone(null)
  })

  it('AuditViewer_Opened_ListsNewestFirstWithSouthAfricanTime', async () => {
    const api = installFakeApi(() => ({ items: [AUDIT_EVENT], nextCursor: null }))

    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    expect(api.get).toHaveBeenCalledWith('/api/admin/audit?limit=50&includeTotal=true', { signal: expect.any(AbortSignal) })
    const row = wrapper.get('tbody tr').text()
    expect(row).toContain('26 Oct 2026')
    expect(row).toContain('10:30')
    expect(row).not.toContain('10:30:15')
    expect(row).toContain('Updated')
    expect(row).toContain('Branch')
    expect(row).toContain('Thandi Nkosi')
    expect(row).toContain('Example Branch North')
    expect(row).not.toContain(ACTOR_ID.slice(0, 8))
    expect(row).not.toContain(ENTITY_ID.slice(0, 8))
  })

  it('AuditViewer_Total_ShowsHowManyEventsTheFiltersSelectNotOnlyHowManyAreLoaded', async () => {
    installFakeApi(() => ({ items: [AUDIT_EVENT], nextCursor: 'next', totalCount: 1234 }))

    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    expect(wrapper.text()).toContain('1 of 1234 events loaded')
  })

  it('AuditViewer_TotalWhenEverythingIsLoaded_ShowsTheTotalAlone', async () => {
    installFakeApi(() => ({ items: [AUDIT_EVENT], nextCursor: null, totalCount: 1 }))

    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    expect(wrapper.text()).toContain('1 event')
    expect(wrapper.text()).not.toContain('loaded')
  })

  it('AuditViewer_TheDateFilters_AreLabelledWithTheTenantZone', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))
    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)
    expect(wrapper.find('input[aria-label="From (SAST)"]').exists()).toBe(true)
    expect(wrapper.find('input[aria-label="To (SAST)"]').exists()).toBe(true)

    setTenantTimeZone('Pacific/Auckland')
    await flushPromises()

    expect(wrapper.find('input[aria-label="From (GMT+13)"]').exists()).toBe(true)
    expect(wrapper.find('input[aria-label="To (GMT+13)"]').exists()).toBe(true)
  })

  it('AuditViewer_LoadMore_KeepsTheTotalFromTheFirstPage', async () => {
    const second = { ...AUDIT_EVENT, id: '00000000-0000-4000-8000-000000000598', action: 'Created' }
    installFakeApi((path) => (path.includes('cursor=next') ? { items: [second], nextCursor: 'more' } : { items: [AUDIT_EVENT], nextCursor: 'next', totalCount: 90 }))
    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    await buttonNamed(wrapper, 'Load more')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('2 of 90 events loaded')
  })

  it('AuditViewer_EventWithoutActorOrRecordedName_ShowsSystemAndTheShortRecordIdentifier', async () => {
    installFakeApi(() => ({
      items: [{ ...AUDIT_EVENT, actorUserId: null, actorName: null, beforeValues: null, afterValues: '{"version":2}' }],
      nextCursor: null,
    }))

    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    const row = wrapper.get('tbody tr').text()
    expect(row).toContain('System')
    expect(row).toContain(ENTITY_ID.slice(0, 8))
  })

  it('AuditViewer_FiltersApplied_AreSentToTheApiAndKeptInTheRouteQuery', async () => {
    const api = installFakeApi(() => ({ items: [AUDIT_EVENT], nextCursor: null }))
    const { wrapper, router } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    await wrapper.get('input[aria-label="Entity type"]').setValue('Branch')
    await wrapper.get('#audit-record').setValue(ENTITY_ID)
    await wrapper.get('select').setValue('Updated')
    const dates = wrapper.findAll('input[type="date"]')
    await dates[0]?.setValue('2026-10-01')
    await dates[1]?.setValue('2026-10-31')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ entityType: 'Branch', entityId: ENTITY_ID, action: 'Updated', from: '2026-10-01', to: '2026-10-31' })
    const last = String(api.get.mock.calls.at(-1)?.[0])
    const params = new URL(last, 'https://example.test').searchParams
    expect(params.get('entityType')).toBe('Branch')
    expect(params.get('entityId')).toBe(ENTITY_ID)
    expect(params.get('action')).toBe('Updated')
    expect(params.get('from')).toBe('2026-10-01T00:00:00+02:00')
  })

  it('AuditViewer_RecordIdentifierNotAGuid_ShowsFieldErrorAndSendsNothing', async () => {
    const api = installFakeApi(() => ({ items: [], nextCursor: null }))
    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)
    const calls = api.get.mock.calls.length

    await wrapper.get('#audit-record').setValue('12345')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Enter the record identifier as a GUID')
    expect(wrapper.get('#audit-record').attributes('aria-describedby')).toBe('audit-record-error')
    expect(api.get.mock.calls.length).toBe(calls)
  })

  it('AuditViewer_ChooseEvent_ShowsItsDetailBesideTheListWithBeforeAndAfterValues', async () => {
    installFakeApi(() => ({ items: [AUDIT_EVENT], nextCursor: null }))
    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)
    expect(wrapper.text()).toContain('Choose an event to see who changed what')

    const change = buttonNamed(wrapper, 'Branch Example Branch North: 2 fields changed')
    await change?.trigger('click')

    expect(change?.attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('tbody tr').classes()).toContain('data-table__row--selected')
    const detail = wrapper.get('#audit-event-heading').element.closest('section')
    expect(detail?.textContent).toContain('corr-0001')
    expect(detail?.textContent).toContain('Thandi Nkosi')
    const before = wrapper.get('.values__box--before').text()
    const after = wrapper.get('.values__box--after').text()
    expect(before).toContain('name: Example Branch')
    expect(before).toContain('isActive: (none)')
    expect(after).toContain('name: Example Branch North')
    expect(after).toContain('isActive: true')
    expect(wrapper.get('.same summary').text()).toBe('Unchanged values (1)')
    expect(detail?.textContent).toContain('Audit events cannot be changed or deleted.')
  })

  it('AuditViewer_StatusChange_SummarisesTheChangeAsBeforeAndAfter', async () => {
    installFakeApi(() => ({
      items: [{ ...AUDIT_EVENT, entityType: 'Policy', action: 'StatusChanged', beforeValues: '{"policy_status":"Accepted"}', afterValues: '{"policy_status":"Cancelled"}' }],
      nextCursor: null,
    }))

    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    const row = wrapper.get('tbody tr').text()
    expect(row).toContain('Status Changed')
    expect(row).toContain(`Policy ${ENTITY_ID.slice(0, 8)}: Accepted → Cancelled`)
    expect(wrapper.text()).toContain('1 event')
  })

  it('AuditViewer_ActionChipChanged_AppliesAtOnce', async () => {
    installFakeApi(() => ({ items: [AUDIT_EVENT], nextCursor: null }))
    const { wrapper, router } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    await wrapper.get('select').setValue('Deleted')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ action: 'Deleted' })
    expect(buttonNamed(wrapper, 'Clear filters')).toBeDefined()
  })

  it('AuditViewer_CrossTenantView_UsesTheReportEndpoint', async () => {
    const api = installFakeApi(() => ({ items: [], nextCursor: null }))

    const { wrapper } = await openAt(AuditViewerView, '/admin/audit?view=cross-tenant', PERMISSIONS)

    expect(api.get).toHaveBeenCalledWith('/api/admin/audit/cross-tenant-actions?limit=50', { signal: expect.any(AbortSignal) })
    expect(wrapper.text()).toContain('No platform user has taken an action inside this tenant')
    expect(wrapper.findAll('input[type="text"], input[type="search"]')).toHaveLength(0)
  })

  it('AuditViewer_EmptyWithFilters_SaysNothingMatches', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))

    const { wrapper } = await openAt(AuditViewerView, '/admin/audit?entityType=Branch', PERMISSIONS)

    expect(wrapper.text()).toContain('No audit events match these filters.')
  })

  it('AuditViewer_LoadMore_AppendsTheNextPage', async () => {
    const second = { ...AUDIT_EVENT, id: '00000000-0000-4000-8000-000000000599', action: 'Created' }
    const api = installFakeApi((path) => (path.includes('cursor=next') ? { items: [second], nextCursor: null } : { items: [AUDIT_EVENT], nextCursor: 'next' }))
    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    await buttonNamed(wrapper, 'Load more')?.trigger('click')
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith('/api/admin/audit?limit=50&cursor=next', { signal: expect.any(AbortSignal) })
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('AuditViewer_Refused_ShowsTheError', async () => {
    installFakeApi(() => {
      throw problem(500, 'server.error', 'The audit trail could not be read.')
    })

    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    expect(wrapper.text()).toContain('The audit trail could not be read.')
  })

  it('K3d_AuditViewer_Export_DownloadsTheAppliedFiltersAsCsv', async () => {
    const api = installFakeApi(() => ({ items: [AUDIT_EVENT], nextCursor: null }))
    api.download.mockResolvedValue({ blob: new Blob(['"a"']), fileName: 'audit-events-20261102T083000Z.csv' })
    const create = vi.fn(() => 'blob:fake')
    const revoke = vi.fn()
    const { wrapper } = await openAt(AuditViewerView, `/admin/audit?entityType=Branch&actor=${ACTOR_ID}&from=2026-10-01`, PERMISSIONS)
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: revoke })

    await buttonNamed(wrapper, 'Export to CSV')?.trigger('click')
    await flushPromises()
    vi.unstubAllGlobals()

    expect(api.download).toHaveBeenCalledWith(`/api/admin/audit/export?entityType=Branch&actorUserId=${ACTOR_ID}&from=2026-10-01T00%3A00%3A00%2B02%3A00`)
    expect(create).toHaveBeenCalledOnce()
    expect(wrapper.text()).toContain('up to 10,000 events')
  })

  it('K3d_AuditViewer_ExportAboveTheBound_ShowsTheApiRefusal', async () => {
    const api = installFakeApi(() => ({ items: [AUDIT_EVENT], nextCursor: null }))
    api.download.mockRejectedValue(problem(400, 'audit.export-too-large', 'The filter selects more than 10,000 events. Narrow the filter and export again.'))
    const { wrapper } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)

    await buttonNamed(wrapper, 'Export to CSV')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('.export [role="alert"]').text()).toContain('Narrow the filter and export again.')
  })

  it('K3d_AuditViewer_CrossTenantView_OffersNoExport', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))

    const { wrapper } = await openAt(AuditViewerView, '/admin/audit?view=cross-tenant', PERMISSIONS)

    expect(buttonNamed(wrapper, 'Export to CSV')).toBeUndefined()
  })

  it('K3d_AuditViewer_ActorLookup_SearchesByNameAndFiltersByTheChosenUser', async () => {
    vi.useFakeTimers()
    try {
      const api = installFakeApi((path) =>
        path.startsWith('/api/admin/audit/actors')
          ? { items: [{ userId: ACTOR_ID, displayName: 'Thandi Nkosi', email: 'thandi@example.test', status: 'Inactive' }], nextCursor: null }
          : { items: [AUDIT_EVENT], nextCursor: null },
      )
      const { wrapper, router } = await openAt(AuditViewerView, '/admin/audit', PERMISSIONS)
      await buttonNamed(wrapper, 'User: All')?.trigger('click')
      const box = wrapper.get('input[role="combobox"]')

      await box.trigger('focus')
      await flushPromises()
      await box.setValue('tha')
      await vi.advanceTimersByTimeAsync(350)
      await flushPromises()

      const calls = api.get.mock.calls.map(([path]) => path)
      expect(calls).toContain('/api/admin/audit/actors')
      expect(calls).toContain('/api/admin/audit/actors?search=tha')
      const option = wrapper.get('[role="option"]')
      expect(option.text()).toContain('Thandi Nkosi')
      expect(option.text()).toContain('Inactive')
      await option.trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({ actor: ACTOR_ID, actorName: 'Thandi Nkosi' })
      expect(String(api.get.mock.calls.at(-1)?.[0])).toContain(`actorUserId=${ACTOR_ID}`)
      expect(buttonNamed(wrapper, 'User: Thandi Nkosi')?.attributes('aria-expanded')).toBe('false')
    } finally {
      vi.useRealTimers()
    }
  })
})

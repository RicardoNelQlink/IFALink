import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { caseItem, CASE_A, CASE_A_ID, CASE_B, CASE_C } from './fixtures'
import CaseListView from './CaseListView.vue'

describe('CaseListView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  function api(rows = [CASE_A, CASE_B, CASE_C]) {
    return installFakeApi((path) => (path.startsWith('/api/lookups/') ? { items: [{ id: 'x1', code: 'X1', name: 'Example Option' }], nextCursor: null } : { items: rows, nextCursor: null }))
  }

  async function open(url = '/cases', roles = ['SystemAdministrator'], permissions = ['content.view']) {
    seedSession(sampleMe({ roles, permissions }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(CaseListView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  function field(wrapper: Awaited<ReturnType<typeof open>>['wrapper'], label: string) {
    const target = wrapper.findAll('label').find((item) => item.text() === label)?.attributes('for') ?? ''
    return wrapper.get(`[id="${target}"]`)
  }

  function caseCalls(fake: ReturnType<typeof api>): string[] {
    return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/cases'))
  }

  it('CaseList_Loaded_ShowsRowsLinkingToCaseAndNtuIndicator', async () => {
    const fake = api()
    const { wrapper } = await open()

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50'])
    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
    expect(wrapper.get('tbody tr a').attributes('href')).toBe(`/cases/${CASE_A_ID}`)
    expect(wrapper.text()).toContain('Example / P-0001')
    // BRS v1.7 FR04.9: a case is assigned to a user; an unassigned row shows a dash, never a queue.
    expect(wrapper.text()).not.toContain('(queue)')
    // IFALink-qf01: NTU is a policy status (E04-R02); the case reads Completed, with a separate NTU tag and the reason (OI-71).
    expect(wrapper.text()).not.toContain('Completed, NTU')
    expect(wrapper.get('[data-testid="case-ntu-tag"]').text()).toBe('NTU')
    expect(wrapper.text()).toContain('NTU Fall-Off')
    expect(wrapper.text()).toContain('All cases')
  })

  it('Frame03_CaseList_HeadingsAndCaseTypeFilterReadAsTheFrame', async () => {
    api()
    const { wrapper } = await open()

    const headings = wrapper.findAll('thead th').map((cell) => cell.text())
    expect(headings.some((text) => text.startsWith('Assigned to'))).toBe(true)
    expect(headings.some((text) => text.startsWith('Due') && !text.startsWith('Due date'))).toBe(true)
    expect(headings.some((text) => text.startsWith('Assignee'))).toBe(false)
    const caseType = field(wrapper, 'Case type')
    expect(caseType.findAll('option')[0]?.text()).toBe('All')
  })

  it('Frame03_CaseList_OpenCaseWithoutDueDate_ShowsNoSlaOrSlaNotStarted_AndAClosedOneADash', async () => {
    api([
      caseItem(CASE_A_ID, 'MB-26-00027', { caseType: 'Membership', status: 'InProgress', dueDate: null }),
      caseItem('00000000-0000-4000-8000-000000000c15', 'IN-26-00092', { caseType: 'Increase', status: 'NotYetStarted', dueDate: null }),
      caseItem('00000000-0000-4000-8000-000000000c16', 'QT-26-00309', { caseType: 'Quotes', status: 'Completed', dueDate: null }),
    ])
    const { wrapper } = await open()

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]?.get('[data-testid="case-no-due"]').text()).toBe('No SLA')
    expect(rows[1]?.get('[data-testid="case-no-due"]').text()).toBe('SLA not started')
    expect(rows[2]?.find('[data-testid="case-no-due"]').exists()).toBe(false)
  })

  it('Frame03_CaseList_NtuTag_IsStackedUnderTheStatus', async () => {
    api([CASE_C])
    const { wrapper } = await open()

    const stack = wrapper.get('tbody tr .status-stack')
    expect(stack.text()).toContain('Completed')
    expect(stack.find('[data-testid="case-ntu-tag"]').exists()).toBe(true)
  })

  it('Frame03g_CaseList_SlaBreachedFilter_ExplainsWhichCasesAreListed', async () => {
    api()
    const breached = await open('/cases?slaBreached=true')
    expect(breached.wrapper.get('[data-testid="case-breached-note"]').text()).toContain('Servicing and Quotes cases are listed when the case SLA has breached.')
    breached.wrapper.unmount()

    const tile = await open('/cases?due=Breached')
    expect(tile.wrapper.get('[data-testid="case-breached-note"]').text()).toContain('New Business and Increase cases have no case SLA')
    tile.wrapper.unmount()

    const plain = await open('/cases')
    expect(plain.wrapper.find('[data-testid="case-breached-note"]').exists()).toBe(false)
  })

  it('CaseList_ServicingCase_ShowsTheServicingTypeInTheTypeCell', async () => {
    api([caseItem(CASE_A_ID, 'SV-26-00001', { caseType: 'Servicing', servicingTypeId: 'st-1', servicingTypeName: 'Beneficiary change' }), caseItem('00000000-0000-4000-8000-000000000c14', 'NB-26-00004')])
    const { wrapper } = await open()

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]?.text()).toContain('Servicing')
    expect(rows[0]?.text()).toContain('Beneficiary change')
    expect(rows[1]?.text()).not.toContain('Beneficiary change')
  })

  it('CaseList_DecidedMembershipCase_ShowsItsOutcomeInTheStatusCell', async () => {
    api([
      caseItem(CASE_A_ID, 'MB-26-00001', { caseType: 'Membership', status: 'Completed', membershipOutcome: 'Rejected' }),
      caseItem('00000000-0000-4000-8000-000000000c14', 'MB-26-00002', { caseType: 'Membership', status: 'InProgress' }),
    ])
    const { wrapper } = await open()

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]?.text()).toContain('Rejected')
    expect(rows[1]?.text()).not.toContain('Rejected')
    expect(rows[1]?.text()).not.toContain('Approved')
  })

  it('K5b_CaseList_MembershipOutcomeFilterChosen_SendsParameterAndKeepsItInRouteQuery', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    await field(wrapper, 'Membership outcome').setValue('Approved')
    await flushPromises()

    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&membershipOutcome=Approved')
    expect(router.currentRoute.value.query).toMatchObject({ membershipOutcome: 'Approved' })

    await field(wrapper, 'Membership outcome').setValue('')
    await flushPromises()
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50')
  })

  it('K5b_CaseList_OpenedWithAnOutcomeQuery_RestoresTheFilterAndAValueTheApiDoesNotKnowIsIgnored', async () => {
    const fake = api()
    const { wrapper } = await open('/cases?membershipOutcome=Rejected&view=all')

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50&membershipOutcome=Rejected'])
    expect((field(wrapper, 'Membership outcome').element as HTMLSelectElement).value).toBe('Rejected')

    const other = api()
    await open('/cases?membershipOutcome=Pending&view=all')
    expect(caseCalls(other)).toEqual(['/api/cases?limit=50'])
  })

  it('CaseList_DueDateAndSla_ShowsDueDateAndBreachBadgeInTextOnly', async () => {
    api([caseItem(CASE_A_ID, 'NB-26-00001', { dueDate: '2026-10-30', slaBreached: true }), caseItem('00000000-0000-4000-8000-000000000c14', 'NB-26-00004')])
    const { wrapper } = await open()

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]?.text()).toContain('30 Oct 2026')
    expect(rows[0]?.text()).toContain('SLA breached')
    expect(rows[1]?.text()).not.toContain('SLA breached')
    expect(rows[1]?.text()).toContain('Within SLA')
  })

  it('CaseList_SlaFilterChosen_SendsParameterAndKeepsItInRouteQuery', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    await field(wrapper, 'SLA').setValue('true')
    await flushPromises()

    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&slaBreached=true')
    expect(router.currentRoute.value.query).toMatchObject({ slaBreached: 'true' })

    await field(wrapper, 'SLA').setValue('')
    await flushPromises()
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50')
  })

  it('CaseList_OpenedWithSlaQuery_RestoresFilterAndSort', async () => {
    const fake = api()
    const { wrapper } = await open('/cases?slaBreached=false&sort=-slaBreach&view=all')

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50&slaBreached=false&sort=-slaBreach'])
    expect((field(wrapper, 'SLA').element as HTMLSelectElement).value).toBe('false')
  })

  it('CaseList_OpenedFromMyWorkload_SendsAssigneeAndDueGroupAndShowsChip', async () => {
    const fake = api()
    const { wrapper, router } = await open('/cases?assignee=me&due=Breached', ['SystemAdministrator'])

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50&due=Breached&assignee=me'])
    expect(wrapper.get('h1').text()).toBe('My cases')
    expect(wrapper.get('.chips').text()).toContain('Due: SLA breached')

    await wrapper.get('.chip__remove').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query['due']).toBeUndefined()
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&assignee=me')
  })

  it('FR01_3_CaseList_OpenedFromTheCompletedCount_SendsTheCompletionRangeAndShowsAChipThatClearsBoth', async () => {
    const fake = api()
    const { wrapper, router } = await open('/cases?view=all&completedFrom=2026-10-28&completedTo=2026-10-28&branchId=b1')

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50&branchId=b1&completedFrom=2026-10-28&completedTo=2026-10-28'])
    expect(wrapper.get('.chips').text()).toContain('Completed on 2026-10-28')

    await wrapper.get('.chip__remove').trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query['completedFrom']).toBeUndefined()
    expect(router.currentRoute.value.query['completedTo']).toBeUndefined()
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&branchId=b1')
  })

  it('FR01_3_CaseList_ACompletionRangeOverDays_IsNamedInTheChip', async () => {
    api()
    const { wrapper } = await open('/cases?view=all&completedFrom=2026-10-01&completedTo=2026-10-28')

    expect(wrapper.get('.chips').text()).toContain('Completed 2026-10-01 to 2026-10-28')
  })

  it('CaseList_OpenedFromBcDashboard_SendsInitiatedByMeNotAssignee', async () => {
    const fake = api()
    const { wrapper } = await open('/cases?initiatedBy=me&due=DueToday', ['OperationalAdministrator'])

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50&due=DueToday&initiatedBy=me'])
    expect(wrapper.get('.chips').text()).toContain('Initiated by me')
    expect(wrapper.get('h1').text()).toBe('All cases')
  })

  it('CaseList_UnknownDueGroup_IsIgnored', async () => {
    const fake = api()
    await open('/cases?due=Whenever&view=all')

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50'])
  })

  it('CaseList_DueDateAndSlaHeaders_SortByThem', async () => {
    const fake = api()
    const { wrapper } = await open()

    await wrapper.findAll('thead button').find((button) => button.text().startsWith('Due'))?.trigger('click')
    await flushPromises()
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&sort=dueDate')

    await wrapper.findAll('thead button').find((button) => button.text().startsWith('SLA'))?.trigger('click')
    await flushPromises()
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&sort=-slaBreach')
  })

  it('CaseList_WithCaseCreate_OffersNewCaseLinkingToTheWizard', async () => {
    api()
    const { wrapper } = await open('/cases', ['SystemAdministrator'], ['content.view', 'case.create'])

    const link = wrapper.findAll('a').find((item) => item.text() === 'New case')
    expect(link?.attributes('href')).toBe('/cases/new')
  })

  it('E04_AC18_CaseList_WithoutCaseCreate_HidesNewCase', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.findAll('a').some((item) => item.text() === 'New case')).toBe(false)
  })

  it('E04_AC14_CaseList_ClosedAsNtuFilterChosen_SendsParameterAndListsTheCaseWithItsNtuReason', async () => {
    const closed = caseItem('00000000-0000-4000-8000-000000000a05', 'NB-26-00005', { status: 'Completed', closedAsNtu: true, ntuReasonCategory: 'Declined' })
    const fake = installFakeApi((path) =>
      path.startsWith('/api/lookups/') ? { items: [], nextCursor: null } : { items: path.includes('closedAsNtu=true') ? [closed] : [CASE_A, CASE_B, CASE_C], nextCursor: null },
    )
    const { wrapper, router } = await open()

    await field(wrapper, 'Closed as NTU').setValue(true)
    await flushPromises()

    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&closedAsNtu=true')
    expect(router.currentRoute.value.query).toMatchObject({ closedAsNtu: 'true' })
    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.get('tbody tr').text()).toContain('Completed')
    expect(wrapper.get('tbody tr').text()).not.toContain('Completed, NTU')
    expect(wrapper.get('tbody tr [data-testid="case-ntu-tag"]').text()).toBe('NTU')
    expect(wrapper.get('tbody tr').text()).toContain('NTU Declined')
  })

  it('CaseList_IncreaseClosedAsNtu_ShowsItsNtuReason', async () => {
    api([caseItem('00000000-0000-4000-8000-000000000a04', 'IN-26-00004', { caseType: 'Increase', status: 'Completed', closedAsNtu: true, ntuReasonCategory: 'Declined' })])
    const { wrapper } = await open()

    expect(wrapper.get('tbody tr').text()).toContain('Completed')
    expect(wrapper.get('tbody tr').text()).not.toContain('Completed, NTU')
    expect(wrapper.get('tbody tr [data-testid="case-ntu-tag"]').text()).toBe('NTU')
    expect(wrapper.get('tbody tr').text()).toContain('NTU Declined')
  })

  it('CaseList_OperationalAdministrator_DefaultsToMyCasesAndCanSwitchToAll', async () => {
    const fake = api()
    const { wrapper, router } = await open('/cases', ['OperationalAdministrator'])

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50&assignee=me'])
    expect(wrapper.get('h1').text()).toBe('My cases')

    await wrapper.findAll('.view-switch button')[1]?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query['view']).toBe('all')
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50')
  })

  it('CaseList_FilterAndSortChosen_ReadsFromApiAndKeepsThemInRouteQuery', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    await field(wrapper, 'Case type').setValue('Servicing')
    await flushPromises()
    await field(wrapper, 'Sort by').setValue('-priority')
    await flushPromises()

    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&caseType=Servicing&sort=-priority')
    expect(router.currentRoute.value.query).toMatchObject({ caseType: 'Servicing', sort: '-priority' })
  })

  it('CaseList_StaffFiltersChosen_SendStaffParametersAndKeepThemInRouteQuery', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    expect(fake.get.mock.calls.map(([path]) => path)).toEqual(
      expect.arrayContaining([expect.stringContaining('/api/lookups/staff?limit=200&roleType=BrokerConsultant'), expect.stringContaining('/api/lookups/staff?limit=200&roleType=MarketingAssistant')]),
    )
    await field(wrapper, 'Broker Consultant').setValue('x1')
    await flushPromises()
    await field(wrapper, 'Marketing Assistant').setValue('x1')
    await flushPromises()

    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&brokerConsultantStaffId=x1&marketingAssistantStaffId=x1')
    expect(router.currentRoute.value.query).toMatchObject({ brokerConsultantStaffId: 'x1', marketingAssistantStaffId: 'x1' })
  })

  it('CaseList_HeaderClicked_SortsByThatFieldThenReverses', async () => {
    const fake = api()
    const { wrapper } = await open()

    const header = wrapper.findAll('thead button').find((button) => button.text().startsWith('Case'))
    await header?.trigger('click')
    await flushPromises()
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&sort=caseNumber')

    await wrapper.findAll('thead button').find((button) => button.text().startsWith('Case'))?.trigger('click')
    await flushPromises()
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50&sort=-caseNumber')
  })

  it('CaseList_OpenedWithQuery_RestoresFilters', async () => {
    const fake = api()
    const { wrapper } = await open('/cases?status=Completed&createdFrom=2026-10-01&closedAsNtu=true&sort=-created&view=all')

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50&status=Completed&createdFrom=2026-10-01&sort=-created&closedAsNtu=true'])
    expect((field(wrapper, 'Status').element as HTMLSelectElement).value).toBe('Completed')
  })

  it('E04_R03_CaseList_SearchTyped_SendsItAfterThePauseAndKeepsItInTheRoute', async () => {
    const fake = api()
    const { wrapper, router } = await open()
    vi.useFakeTimers()

    await field(wrapper, 'Search cases').setValue('NB-26')
    await field(wrapper, 'Search cases').setValue('NB-26-00418 ')
    expect(caseCalls(fake)).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(400)
    vi.useRealTimers()
    await flushPromises()

    expect(router.currentRoute.value.query['search']).toBe('NB-26-00418')
    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50', '/api/cases?limit=50&search=NB-26-00418'])

    vi.useFakeTimers()
    await field(wrapper, 'Search cases').setValue('')
    await vi.advanceTimersByTimeAsync(400)
    vi.useRealTimers()
    await flushPromises()
    expect(router.currentRoute.value.query['search']).toBeUndefined()
    expect(caseCalls(fake).at(-1)).toBe('/api/cases?limit=50')
  })

  it('E04_R03_CaseList_OpenedWithASearch_RestoresItWithTheOtherFilters_AndTheBoxTakesAtMost200Characters', async () => {
    const fake = api()
    const { wrapper } = await open('/cases?search=Mahlangu&status=InProgress&view=all')

    expect(caseCalls(fake)).toEqual(['/api/cases?limit=50&status=InProgress&search=Mahlangu'])
    expect((field(wrapper, 'Search cases').element as HTMLInputElement).value).toBe('Mahlangu')
    expect(field(wrapper, 'Search cases').attributes('maxlength')).toBe('200')
    expect(field(wrapper, 'Search cases').attributes('type')).toBe('search')
  })

  it('E04_R03_CaseList_SearchWithNoMatch_SaysWhatWasSearchedFor_AndThatOnlyCasesInScopeAreSearched', async () => {
    api([])
    const { wrapper } = await open('/cases?search=zzz&view=all')

    expect(wrapper.text()).toContain('No cases match "zzz" and these filters. Results only include cases in your scope.')
  })

  it('CaseList_NoCases_ShowsEmptyMessage', async () => {
    api([])
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('There are no cases in your scope yet.')
  })

  it('CaseList_ApiFails_ShowsRetryableError', async () => {
    const fake = installFakeApi((path) => {
      if (path.startsWith('/api/lookups/')) {
        return { items: [], nextCursor: null }
      }
      throw problem(500, 'server.error', 'Something went wrong.')
    })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('Something went wrong.')
    expect(wrapper.find('button.button').exists()).toBe(true)
    expect(fake.get).toHaveBeenCalled()
  })

  it('CaseList_Loading_ShowsLoadingState', async () => {
    seedSession(sampleMe({ permissions: ['content.view'] }))
    installFakeApi((path) => (path.startsWith('/api/lookups/') ? { items: [], nextCursor: null } : new Promise(() => undefined)))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/cases')
    const wrapper = mount(CaseListView, { global: { plugins: [router] } })
    await flushPromises()

    expect(wrapper.find('[aria-busy="true"], [role="status"]').exists()).toBe(true)
  })

  it('UX05_FurtherFilters_AreClosedByDefault_AndOpenWithTheirCountWhenOneIsApplied', async () => {
    api()
    const closed = await open('/cases')
    const details = closed.wrapper.get('details.more-filters')
    expect((details.element as HTMLDetailsElement).open).toBe(false)
    expect(details.get('summary').text()).toBe('More filters')
    expect(closed.wrapper.get('.filters').text()).toContain('Case type')
    closed.wrapper.unmount()

    api()
    const applied = await open('/cases?slaBreached=true&closedAsNtu=true')
    const appliedDetails = applied.wrapper.get('details.more-filters')
    expect((appliedDetails.element as HTMLDetailsElement).open).toBe(true)
    expect(appliedDetails.get('summary').text()).toBe('More filters (2 applied)')
    applied.wrapper.unmount()
  })
})

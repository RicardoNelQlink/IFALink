import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { contentFile, fakeTab, holdTab, stubObjectUrls } from '../../test/fileTab'
import { useNoticeStore } from '../../stores/notices'
import { sampleMe, seedSession } from '../../test/session'
import type { HistoryEntry } from '../cases/caseDetailApi'
import type { DocumentView } from '../documents/documentsApi'
import { policyCase, policyComment, policyTask, policyView, POLICY_ID, SANLAM_AND_FMI } from './fixtures'
import PolicyView from './PolicyView.vue'

const CASE_IDS = ['00000000-0000-4000-8000-000000000c11', '00000000-0000-4000-8000-000000000c12', '00000000-0000-4000-8000-000000000c13']
const mounted: VueWrapper[] = []
const BROKER_ID = '00000000-0000-4000-8000-000000000b01'

const LOOKUPS: Record<string, { id: string; code: string; name: string }[]> = {
  providers: [{ id: 'pv1', code: 'PV1', name: 'Example Provider' }],
  products: [{ id: 'pr1', code: 'PR1', name: 'Example Product' }],
  brokers: [
    { id: 'br1', code: 'BR1', name: 'Example Brokers' },
    { id: '00000000-0000-4000-8000-000000000b01', code: 'BR2', name: 'Example Brokers' },
  ],
  branches: [{ id: 'b1', code: 'B1', name: 'Example Branch' }],
  'staff:BrokerConsultant': [{ id: 'bc1', code: 'S1', name: 'Sam Example' }],
  'staff:MarketingAssistant': [{ id: 'ma1', code: 'S2', name: 'Max Example' }],
}

const DOCUMENT: DocumentView = {
  id: '00000000-0000-4000-8000-000000000f01',
  caseId: CASE_IDS[0] ?? null,
  taskId: null,
  policyId: null,
  brokerId: null,
  documentTypeId: 'dt1',
  documentTypeName: 'Application form',
  fileName: 'application.pdf',
  contentType: 'application/pdf',
  description: null,
  currentVersion: 1,
  version: 3,
  sizeBytes: 2048,
  scanStatus: 'Clean',
  isOriginalImmutable: true,
  uploadedByUserId: '00000000-0000-4000-8000-0000000000a9',
  uploadedByName: 'Ada Example',
  uploadedAt: '2026-10-21T08:00:00Z',
  legalHold: false,
  underLegalHold: false,
}

const HISTORY: HistoryEntry = {
  id: '00000000-0000-4000-8000-000000000a01',
  occurredAt: '2026-10-22T08:00:00Z',
  actorUserId: '00000000-0000-4000-8000-0000000000a9',
  actorName: 'Ada Example',
  isCrossTenant: false,
  entityType: 'Policy',
  entityId: POLICY_ID,
  action: 'Updated',
  beforeValues: '{"Status":"Outstanding"}',
  afterValues: '{"Status":"Accepted"}',
  reason: 'Provider confirmed',
}

type Pages = Record<string, { items: unknown[]; nextCursor: string | null }[]>

/** A fake policy API: each tab answers its pages in turn; a tab set to an Error answers with it. */
function api(options: { pages?: Pages; fail?: string[]; policy?: unknown } = {}): FakeApi {
  const pages: Pages = {
    cases: [{ items: CASE_IDS.map((id, index) => policyCase(id, `NB-26-0001${String(index + 1)}`, { caseType: index === 1 ? 'Servicing' : 'NewBusiness', assigneeName: index === 2 ? null : 'Ada Example' })), nextCursor: null }],
    tasks: [{ items: [policyTask('t1', 'TK-26-001'), policyTask('t2', 'TK-26-002', { isSlaBreached: true })], nextCursor: null }],
    documents: [{ items: [DOCUMENT], nextCursor: null }],
    comments: [{ items: [policyComment('m1', 'Client called'), policyComment('m2', 'Chased provider', { taskId: 't1', taskNumber: 'TK-26-001' })], nextCursor: null }],
    history: [{ items: [HISTORY], nextCursor: null }],
    ...options.pages,
  }
  const served: Record<string, number> = {}
  return installFakeApi((path) => {
    if (path.startsWith('/api/lookups/')) {
      const list = path.split('?')[0]?.replace('/api/lookups/', '') ?? ''
      const roleType = new URLSearchParams(path.split('?')[1]).get('roleType')
      return { items: LOOKUPS[roleType === null ? list : `${list}:${roleType}`] ?? [], nextCursor: null }
    }
    const tab = /^\/api\/policies\/[^/?]+\/(\w+)/.exec(path)?.[1]
    if (tab === undefined) {
      if (options.policy instanceof Error) {
        throw options.policy
      }
      return options.policy ?? policyView()
    }
    if (options.fail?.includes(tab) === true) {
      options.fail.splice(options.fail.indexOf(tab), 1)
      throw problem(500, 'internal', `The ${tab} could not be read.`)
    }
    const list = pages[tab] ?? []
    const index = served[tab] ?? 0
    served[tab] = index + 1
    return list[Math.min(index, list.length - 1)]
  })
}

async function open(url = `/policies/${POLICY_ID}`, permissions = ['content.view']) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(url)
  const wrapper = mount(PolicyView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

async function tab(wrapper: VueWrapper, label: string): Promise<void> {
  await wrapper.findAll('[role="tab"]').find((item) => item.text() === label)?.trigger('click')
  await flushPromises()
}

function calls(fake: FakeApi, suffix: string): string[] {
  return fake.get.mock.calls.map(([path]) => path).filter((path) => path.includes(`/${suffix}`) && path.startsWith('/api/policies'))
}

describe('PolicyView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('ADR0040_PolicyView_WithAPendingNotice_ShowsItOnce_AndDismissClearsIt', async () => {
    api()
    useNoticeStore().set({ tone: 'warning', text: 'This payment update had already been recorded.' })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('already been recorded')
    await wrapper.get('.toast__dismiss').trigger('click')

    expect(wrapper.find('.toast').exists()).toBe(false)
    expect(useNoticeStore().notice).toBeNull()
  })

  it('ADR0040_PolicyView_LeavingTheScreen_DropsAnUndismissedNotice', async () => {
    api()
    useNoticeStore().set({ tone: 'warning', text: 'This payment update had already been recorded.' })
    const { wrapper } = await open()

    wrapper.unmount()

    expect(useNoticeStore().notice).toBeNull()
  })

  it('ADR0040_PolicyView_WithoutANotice_ShowsNone', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.find('.toast').exists()).toBe(false)
  })

  it('PolicyView_Loaded_ShowsHeaderWithNamesPremiumAndDates', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('Policy 000001')
    const header = wrapper.get('.fields--header').text()
    for (const text of ['P-0001', 'Example Provider', 'Example Product', 'A Example', 'Example Brokers', 'Sam Example', 'Max Example', '01 Oct 2026', '01 Nov 2026']) {
      expect(header, text).toContain(text)
    }
    expect(wrapper.get('.summary').text()).toContain('Accepted')
  })

  it('IFALink_w7r_PolicyView_BrokerName_LinksToTheBrokerProfile_InTheHeaderAndTheOverview', async () => {
    api({ policy: policyView({ brokerId: BROKER_ID }) })
    const { wrapper } = await open()

    for (const scope of ['.fields--header', '#policy-overview-title + dl']) {
      const link = wrapper.get(scope).findAll('a').find((item) => item.text() === 'Example Brokers')
      expect(link?.attributes('href'), scope).toBe(`/brokers/${BROKER_ID}`)
    }
  })

  it('IFALink_w7r_PolicyView_BrokerName_IsPlainText_WithoutContentView', async () => {
    api({ policy: policyView({ brokerId: BROKER_ID }) })
    const { wrapper } = await open(`/policies/${POLICY_ID}`, ['policy.update'])

    expect(wrapper.findAll('a').some((item) => item.attributes('href')?.startsWith('/brokers/') === true)).toBe(false)
    expect(wrapper.get('.fields--header').text()).toContain('Example Brokers')
  })

  it('E03_R04_PolicyView_TheBrokersShare_IsAFraction_ShownAsItsPercentage_AndTheCreationOriginInWords', async () => {
    api({ policy: policyView({ commissionPctTakenByBroker: 0.35, creationOrigin: 'NewBusinessCase' }) })
    const { wrapper } = await open()

    const rows = wrapper.findAll('#policy-overview-title + dl > div').map((row) => [row.get('dt').text(), row.get('dd').text()])
    expect(rows).toContainEqual(['Commission taken by broker', '35%'])
    expect(rows).toContainEqual(['Created from', 'New Business case'])
  })

  it('PolicyView_NoPolicyNumber_ShowsNotYetIssued', async () => {
    api({ policy: policyView({ policyNumber: null, status: 'NotTakenUp', ntuReasonCategory: 'FallOff' }) })
    const { wrapper } = await open()

    expect(wrapper.get('.fields--header').text()).toContain('Not yet issued')
    expect(wrapper.text()).toContain('NTU Fall-Off')
  })

  it('PolicyView_OnlyTabsWithData_NoIncreaseOrCommissionTabs', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.findAll('[role="tab"]').map((item) => item.text())).toEqual(['Overview', 'Cases', 'Tasks', 'Documents', 'Comments', 'Increase history', 'Payments', 'Audit trail'])
  })

  it('PolicyView_OverviewTab_ListsEveryField', async () => {
    api()
    const { wrapper } = await open()

    const text = wrapper.get('[role="tabpanel"]').text()
    for (const label of ['Policy ID', 'Legacy reference', 'Life assured date of birth', 'Monthly premium', 'Annual premium', 'Single investment / lump sum', 'Submitted', 'Group scheme', 'Sum assured', 'Commission subtype, Sanlam AD', 'Outstanding requirements', 'Last updated']) {
      expect(text, label).toContain(label)
    }
  })

  it('PolicyView_NewCaseAction_IsNotOffered', async () => {
    api()
    const { wrapper } = await open(`/policies/${POLICY_ID}`, ['content.view', 'case.create'])

    expect(wrapper.text()).not.toContain('New case')
    expect(wrapper.text()).not.toContain('Edit policy')
  })

  it('PolicyView_WithPolicyUpdate_OffersEditPolicy', async () => {
    api()
    const { wrapper } = await open(`/policies/${POLICY_ID}`, ['content.view', 'policy.update'])

    expect(wrapper.get('a.button').text()).toBe('Edit policy')
    expect(wrapper.get('a.button').attributes('href')).toBe(`/policies/${POLICY_ID}/edit`)
  })

  it('E16_R14_PolicyView_OffersTheCommissionsCalculator_OnlyWithCommissionCalculate', async () => {
    api()
    const without = await open()
    expect(without.wrapper.text()).not.toContain('Commissions calculator')

    api()
    const { wrapper } = await open(`/policies/${POLICY_ID}`, ['content.view', 'commission.calculate'])
    const link = wrapper.findAll('a.button').find((item) => item.text() === 'Commissions calculator')
    expect(link?.attributes('href')).toBe(`/policies/${POLICY_ID}/commission-calculator`)
  })

  it('E03_AC17_PolicyView_ShowsThePolicyIdZeroPaddedToSixDigits', async () => {
    api({ policy: policyView({ policyId: 42, policyIdDisplay: '000042' }) })
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('Policy 000042')
    expect(wrapper.get('[role="tabpanel"]').text()).toContain('000042')
  })

  it('E03_AC08_PolicyView_ShowsTheThreePremiumsAsEntered', async () => {
    api({ policy: policyView({ monthlyPremium: 1284.5, annualPremium: 15414, singleInvestmentAmount: 20000 }) })
    const { wrapper } = await open()

    const text = wrapper.get('[role="tabpanel"]').text()
    for (const amount of ['R 1 284.50', 'R 15 414.00', 'R 20 000.00']) {
      expect(text, amount).toContain(amount)
    }
    expect(text).not.toContain('Premium frequency')
  })

  it('E03_AC21_PolicyView_ShowsTheSanlamAndFmiSection_OnlyForAProviderThatHasIt', async () => {
    api({ policy: policyView({ escalationPct: 0.05, captureFields: [...SANLAM_AND_FMI] }) })
    const { wrapper } = await open()

    expect(wrapper.get('.section-heading').text()).toBe('Sanlam and FMI')
    expect(wrapper.get('[role="tabpanel"]').text()).toContain('Escalation %5%')
  })

  it('E03_AC21_PolicyView_WithoutTheSection_ShowsNoEscalation', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.find('.section-heading').exists()).toBe(false)
    expect(wrapper.get('[role="tabpanel"]').text()).not.toContain('Escalation')
  })

  it('E03_R18_PolicyView_ShowsTheGroupSchemeName', async () => {
    api({ policy: policyView({ groupSchemeId: 'gs1', groupSchemeName: 'Example Staff Scheme' }) })
    const { wrapper } = await open()

    expect(wrapper.get('[role="tabpanel"]').text()).toContain('Example Staff Scheme')
  })

  it('PolicyView_Loading_ShowsLoadingState', async () => {
    installFakeApi(() => new Promise(() => undefined))
    seedSession(sampleMe({ permissions: ['content.view'] }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(`/policies/${POLICY_ID}`)
    const wrapper = mount(PolicyView, { global: { plugins: [router] } })
    await flushPromises()

    expect(wrapper.find('[role="status"]').exists()).toBe(true)
  })

  it('PolicyView_PolicyOutsideScope_ShowsNotFound', async () => {
    api({ policy: problem(404, 'policy.not-found', 'The policy was not found.') })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('Policy not found')
    expect(wrapper.find('[role="tablist"]').exists()).toBe(false)
  })

  it('PolicyView_PolicyFails_ShowsRetryableError', async () => {
    api({ policy: problem(500, 'internal', 'The policy could not be read.') })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The policy could not be read.')
    expect(wrapper.get('[role="alert"] button').text()).toBe('Try again')
  })

  it('PolicyView_TabsNotOpened_DoNotLoadTheirData', async () => {
    const fake = api()
    await open()

    for (const name of ['cases', 'tasks', 'documents', 'comments', 'history']) {
      expect(calls(fake, name), name).toEqual([])
    }
  })

  it('PolicyView_CasesTab_ListsTypeStatusAssigneeAndDateCreated', async () => {
    const fake = api()
    const { wrapper, router } = await open()

    await tab(wrapper, 'Cases')

    expect(calls(fake, 'cases')).toEqual([`/api/policies/${POLICY_ID}/cases?limit=25`])
    expect(router.currentRoute.value.query['tab']).toBe('cases')
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows[0]?.text()).toContain('NB-26-00011')
    expect(rows[0]?.text()).toContain('New Business')
    expect(rows[0]?.text()).toContain('In Progress')
    expect(rows[0]?.text()).toContain('Ada Example')
    expect(rows[0]?.text()).toMatch(/20 Oct 2026/)
    expect(rows[1]?.text()).toContain('Servicing')
    // A case no user holds (recorded in a queue before BRS v1.7) shows no holder, never a queue.
    expect(rows[2]?.text()).not.toContain('queue')
    expect(rows[0]?.get('a').attributes('href')).toBe(`/cases/${CASE_IDS[0] ?? ''}`)
  })

  it('PolicyView_CasesTabOpenedFromLink_LoadsThatTab', async () => {
    const fake = api()
    const { wrapper } = await open(`/policies/${POLICY_ID}?tab=cases`)

    expect(calls(fake, 'cases')).toHaveLength(1)
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Cases')
  })

  it('PolicyView_CasesTabEmpty_ShowsEmptyMessage', async () => {
    api({ pages: { cases: [{ items: [], nextCursor: null }] } })
    const { wrapper } = await open(`/policies/${POLICY_ID}?tab=cases`)

    expect(wrapper.text()).toContain('No cases are linked to this policy yet.')
  })

  it('PolicyView_CasesTabFails_ShowsRetryableErrorAndRetryLoads', async () => {
    api({ fail: ['cases'] })
    const { wrapper } = await open(`/policies/${POLICY_ID}?tab=cases`)

    expect(wrapper.get('[role="tabpanel"] [role="alert"]').text()).toContain('The cases could not be read.')
    expect(wrapper.get('[role="tabpanel"] [role="alert"]').text()).toContain('corr-0001')
    await wrapper.get('[role="tabpanel"] [role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
  })

  it('PolicyView_CasesTabLoadMore_AppendsNextPageWithCursor', async () => {
    const fake = api({
      pages: {
        cases: [
          { items: [policyCase(CASE_IDS[0] ?? '', 'NB-26-00011')], nextCursor: 'c-2' },
          { items: [policyCase(CASE_IDS[1] ?? '', 'NB-26-00012')], nextCursor: null },
        ],
      },
    })
    const { wrapper } = await open(`/policies/${POLICY_ID}?tab=cases`)

    await wrapper.findAll('button').find((item) => item.text() === 'Load more')?.trigger('click')
    await flushPromises()

    expect(calls(fake, 'cases').at(-1)).toBe(`/api/policies/${POLICY_ID}/cases?limit=25&cursor=c-2`)
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('PolicyView_TasksTab_ListsTasksLinkingToTheCaseWithSlaInWords', async () => {
    api()
    const { wrapper } = await open()

    await tab(wrapper, 'Tasks')

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.text()).toContain('TK-26-001')
    expect(rows[0]?.text()).toContain('NB-26-00011')
    expect(rows[0]?.text()).toContain('30 Oct 2026')
    expect(rows[0]?.text()).toContain('Within SLA')
    expect(rows[1]?.text()).toContain('SLA breached')
    expect(rows[0]?.get('a').attributes('href')).toBe('/cases/00000000-0000-4000-8000-000000000c11')
  })

  it('PolicyView_TasksTabEmptyAndError_ShowOwnStates', async () => {
    api({ pages: { tasks: [{ items: [], nextCursor: null }] }, fail: ['tasks'] })
    const { wrapper } = await open(`/policies/${POLICY_ID}?tab=tasks`)

    expect(wrapper.get('[role="tabpanel"] [role="alert"]').text()).toContain('The tasks could not be read.')
    await wrapper.get('[role="tabpanel"] [role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain("No tasks have been created on this policy's cases yet.")
  })

  it('PolicyView_DocumentsTab_ListsDocumentsAndOpensCleanOneWithoutUpload', async () => {
    const fake = api()
    const { wrapper } = await open(`/policies/${POLICY_ID}`, ['content.view', 'document.upload'])

    await tab(wrapper, 'Documents')

    expect(calls(fake, 'documents')).toEqual([`/api/policies/${POLICY_ID}/documents?limit=25`])
    expect(wrapper.text()).toContain('application.pdf')
    expect(wrapper.text()).toContain('Application form')
    expect(wrapper.text()).not.toContain('Upload document')
    expect(wrapper.text()).not.toContain('Upload new version')
    expect(wrapper.find('[aria-label="Open application.pdf"]').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Versions of application.pdf"]').exists()).toBe(true)

    stubObjectUrls()
    const held = fakeTab()
    const opened = holdTab(held)
    fake.download.mockResolvedValueOnce(contentFile('application/pdf', 'application.pdf'))
    await wrapper.get('[aria-label="Open application.pdf"]').trigger('click')
    await flushPromises()
    // ADR-0063: the content through the API, into the tab held from the click; no link is asked for.
    expect(fake.download).toHaveBeenCalledWith(`/api/documents/${DOCUMENT.id}/content`)
    expect(fake.post).not.toHaveBeenCalled()
    expect(opened).toHaveBeenCalledWith('', '_blank')
    expect(held.location.href).toBe('blob:test/1')
    opened.mockRestore()
    vi.unstubAllGlobals()
  })

  it('PolicyView_DocumentsTabEmpty_ShowsEmptyMessage', async () => {
    api({ pages: { documents: [{ items: [], nextCursor: null }] } })
    const { wrapper } = await open(`/policies/${POLICY_ID}?tab=documents`)

    expect(wrapper.text()).toContain('There are no documents on this policy or its cases yet.')
  })

  it('PolicyView_CommentsTab_ShowsCaseNumberAndTaskNumberWherePresent', async () => {
    api()
    const { wrapper } = await open()

    await tab(wrapper, 'Comments')

    const entries = wrapper.findAll('.comments__entry')
    expect(entries).toHaveLength(2)
    expect(entries[0]?.text()).toContain('Client called')
    expect(entries[0]?.text()).toContain('NB-26-00011')
    expect(entries[0]?.text()).not.toContain('Task ')
    expect(entries[0]?.get('a').attributes('href')).toBe('/cases/00000000-0000-4000-8000-000000000c11')
    expect(entries[1]?.text()).toContain('Task TK-26-001')
  })

  it('PolicyView_CommentsTabEmptyErrorAndLoadMore_ShowOwnStates', async () => {
    const fake = api({
      fail: ['comments'],
      pages: {
        comments: [
          { items: [policyComment('m1', 'First')], nextCursor: 'm-2' },
          { items: [policyComment('m2', 'Second')], nextCursor: null },
        ],
      },
    })
    const { wrapper } = await open(`/policies/${POLICY_ID}?tab=comments`)

    expect(wrapper.get('[role="tabpanel"] [role="alert"]').text()).toContain('The comments could not be read.')
    await wrapper.get('[role="tabpanel"] [role="alert"] button').trigger('click')
    await flushPromises()
    await wrapper.findAll('button').find((item) => item.text() === 'Load more')?.trigger('click')
    await flushPromises()
    expect(calls(fake, 'comments').at(-1)).toBe(`/api/policies/${POLICY_ID}/comments?limit=25&cursor=m-2`)
    expect(wrapper.findAll('.comments__entry')).toHaveLength(2)
  })

  it('PolicyView_CommentsTabEmpty_ShowsEmptyMessage', async () => {
    api({ pages: { comments: [{ items: [], nextCursor: null }] } })
    const { wrapper } = await open(`/policies/${POLICY_ID}?tab=comments`)

    expect(wrapper.text()).toContain("There are no comments on this policy's cases yet.")
  })

  it('PolicyView_AuditTrailTab_ShowsActorReasonAndFieldChanges', async () => {
    const fake = api()
    const { wrapper } = await open()

    await tab(wrapper, 'Audit trail')

    expect(calls(fake, 'history')).toEqual([`/api/policies/${POLICY_ID}/history?limit=25`])
    const panel = wrapper.get('[role="tabpanel"]').text()
    expect(panel).toContain('Audit trail')
    expect(panel).toContain('Updated policy')
    expect(panel).toContain('Ada Example')
    expect(panel).toContain('Reason: Provider confirmed')
    expect(panel).toContain('Outstanding')
    expect(panel).toContain('Accepted')
  })

  it('PolicyView_AuditTrailTabEmptyAndError_ShowOwnStates', async () => {
    api({ pages: { history: [{ items: [], nextCursor: null }] }, fail: ['history'] })
    const { wrapper } = await open(`/policies/${POLICY_ID}?tab=history`)

    expect(wrapper.get('[role="tabpanel"] [role="alert"]').text()).toContain('The history could not be read.')
    await wrapper.get('[role="tabpanel"] [role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Nothing has been recorded for this policy yet.')
  })

  it('PolicyView_TabKeys_MoveBetweenTabs', async () => {
    api()
    const { wrapper, router } = await open()

    await wrapper.get('#policy-tab-overview').trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(router.currentRoute.value.query['tab']).toBe('cases')
    await wrapper.get('#policy-tab-cases').trigger('keydown', { key: 'End' })
    await flushPromises()
    expect(router.currentRoute.value.query['tab']).toBe('history')
  })
})

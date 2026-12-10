import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import type { DocumentView } from '../documents/documentsApi'
import { policyItem } from '../policies/fixtures'
import type { BrokerHistoryEntry } from './brokersApi'
import BrokerView from './BrokerView.vue'
import { BROKER_ID, brokerCase, brokerConsent, brokerDetails, brokerProfile, noDemographics } from './fixtures'

const mounted: VueWrapper[] = []

const DOCUMENT: DocumentView = {
  id: '00000000-0000-4000-8000-000000000f01',
  caseId: '00000000-0000-4000-8000-000000000c11',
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

const HISTORY: BrokerHistoryEntry = {
  id: '00000000-0000-4000-8000-000000000a01',
  occurredAt: '2026-10-22T08:00:00Z',
  actorUserId: '00000000-0000-4000-8000-0000000000a9',
  actorName: 'Ada Example',
  isCrossTenant: false,
  entityType: 'Broker',
  entityId: BROKER_ID,
  area: 'Broker details',
  recordLabel: 'Sam Example',
  action: 'Updated',
  actionLabel: 'Changed',
  reason: null,
  changes: [{ field: 'Surname', before: 'Old', after: 'Example', redacted: false }],
}

type Pages = Record<string, { items: unknown[]; nextCursor: string | null }[]>

/** A fake broker API: each tab answers its page; a tab listed in `fail` refuses once, then answers. */
function api(options: { pages?: Pages; fail?: string[]; profile?: unknown; demographics?: unknown } = {}): FakeApi {
  const pages: Pages = {
    cases: [{ items: [brokerCase('00000000-0000-4000-8000-000000000c11'), brokerCase('00000000-0000-4000-8000-000000000c12', { caseType: 'Membership', assigneeName: null, status: 'Completed', membershipOutcome: 'Approved' })], nextCursor: null }],
    policies: [{ items: [policyItem('00000000-0000-4000-8000-000000000e01', 1)], nextCursor: null }],
    documents: [{ items: [DOCUMENT], nextCursor: null }],
    consent: [{ items: [brokerConsent('00000000-0000-4000-8000-000000000d01')], nextCursor: null }],
    history: [{ items: [HISTORY], nextCursor: null }],
    ...options.pages,
  }
  return installFakeApi((path) => {
    if (path === `/api/brokers/${BROKER_ID}`) {
      return brokerDetails()
    }
    const tab = /^\/api\/brokers\/[^/?]+\/([\w-]+)/.exec(path)?.[1]
    if (tab === undefined) {
      throw new Error(`unexpected ${path}`)
    }
    if (tab === 'profile') {
      if (options.profile instanceof Error) {
        throw options.profile
      }
      return options.profile ?? brokerProfile()
    }
    if (tab === 'demographics') {
      return options.demographics ?? noDemographics()
    }
    if (tab === 'active-policies') {
      return { activePolicies: 2 }
    }
    if (tab === 'commission-summary') {
      return { since: '2026-03-01', estimatedIfanetRevenue: 1500, policiesCounted: 1 }
    }
    if (options.fail?.includes(tab) === true) {
      options.fail.splice(options.fail.indexOf(tab), 1)
      throw problem(500, 'internal', `The ${tab} could not be read.`)
    }
    return pages[tab]?.[0]
  })
}

async function open(url = `/brokers/${BROKER_ID}`, permissions = ['content.view']) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(url)
  const wrapper = mount(BrokerView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, router }
}

async function tab(wrapper: VueWrapper, label: string): Promise<void> {
  await wrapper.findAll('[role="tab"]').find((item) => item.text() === label)?.trigger('click')
  await flushPromises()
}

function calls(fake: FakeApi, suffix: string): string[] {
  return fake.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith(`/api/brokers/${BROKER_ID}/${suffix}`))
}

describe('BrokerView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('IFALink_k2b_BrokerView_ShowsTheFiguresAndRecentActivity_AndTheLinkOpensTheHistoryTab', async () => {
    const fake = api()
    const { wrapper } = await open(`/brokers/${BROKER_ID}`, ['content.view', 'commission.calculate'])

    const figures = wrapper.get('ul.figures').text()
    for (const text of ['Active policies', '2', 'Commission year to date', 'R 1 500.00', 'FAIS', 'Debarment', 'Not recorded']) {
      expect(figures, text).toContain(text)
    }
    expect(wrapper.get('.activity').text()).toContain('Changed by')
    expect(fake.get.mock.calls.map(([path]) => path)).toContain(`/api/brokers/${BROKER_ID}/history?limit=5`)

    await wrapper.findAll('button').find((item) => item.text() === 'View all history')?.trigger('click')
    await flushPromises()
    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('History')
  })

  it('IFALink_k2b_BrokerView_WithoutCommissionCalculate_HasNoCommissionFigure', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.get('ul.figures').text()).not.toContain('Commission year to date')
  })

  it('E09_R01_BrokerView_Loaded_ShowsTheHeader', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('Sam Example')
    const summary = wrapper.get('.summary').text()
    for (const text of ['Active', 'MEM0001']) {
      expect(summary, text).toContain(text)
    }
    const header = wrapper.get('.fields--header').text()
    for (const text of ['Example Brokers', 'Example Branch', 'Consultant Example', 'Assistant Example', 'Contract summary', 'No contracts']) {
      expect(header, text).toContain(text)
    }
    expect(header).not.toContain('Original branch')
  })

  it('E09_R01_BA2Nov_BrokerView_TheHeader_CountsTheContractsByStatus_ForAUserWithoutContractManage', async () => {
    api({ profile: brokerProfile({ contractSummary: { total: 4, byStatus: [{ status: 'Contract', count: 2 }, { status: 'SubCode', count: 1 }, { status: 'TransferToIfanet', count: 1 }] } }) })
    const { wrapper } = await open()

    expect(wrapper.get('.fields--header').text()).toContain('Contract: 2, Sub-Code: 1, Transfer to IFANET: 1')
    expect(wrapper.text()).not.toContain('Not available yet')
  })

  it('E09_AC13_BrokerView_ABrokerageWithAnOriginalBranch_ShowsIt', async () => {
    api({ profile: brokerProfile({ originalBranch: { id: 'b0', code: 'B0', name: 'Former Branch' } }) })
    const { wrapper } = await open()

    expect(wrapper.get('.fields--header').text()).toContain('Former Branch')
  })

  it('E09_R01_BrokerView_Tabs_AreTheSpecifiedOnes_WithoutTheRelationshipContractsOrConsentTabsForAUserWithoutTheirPermissions', async () => {
    api()
    const { wrapper } = await open()

    expect(wrapper.findAll('[role="tab"]').map((item) => item.text())).toEqual([
      'Broker Details',
      'Linked cases',
      'Policies',
      'Documents',
      'History',
    ])
  })

  it('E09_R09_BrokerView_WithRemoveOnRequest_ShowsConsentAndPopiaBeforeHistory', async () => {
    api()
    const { wrapper } = await open(`/brokers/${BROKER_ID}`, ['content.view', 'relationship.remove_on_request'])

    const labels = wrapper.findAll('[role="tab"]').map((item) => item.text())
    expect(labels.slice(-2)).toEqual(['Consent and POPIA', 'History'])
  })

  it('E09_R04_BrokerView_WithRelationshipManage_ShowsAdditionalDetailsSecond_AndOpensItsSections', async () => {
    const fake = api({ pages: { children: [{ items: [], nextCursor: null }], 'personal-assistants': [{ items: [], nextCursor: null }], 'product-splits': [{ items: [], nextCursor: null }] }, demographics: noDemographics() })
    const { wrapper } = await open(`/brokers/${BROKER_ID}`, ['content.view', 'relationship.manage'])

    expect(wrapper.findAll('[role="tab"]').map((item) => item.text()).slice(0, 4)).toEqual(['Broker Details', 'Additional Details', 'Meeting Notes', 'Training'])
    expect(calls(fake, 'demographics')).toHaveLength(0)
    await tab(wrapper, 'Additional Details')

    const panel = wrapper.get('[role="tabpanel"]')
    expect(panel.text()).toContain('No personal information has been recorded for this broker yet.')
    expect(panel.text()).toContain('No children have been recorded for this broker.')
    expect(calls(fake, 'demographics')).toHaveLength(1)
  })

  it('E09_R04_BrokerView_AdditionalDetailsInTheQueryWithoutThePermission_FallsBackToBrokerDetails', async () => {
    api()
    const { wrapper } = await open(`/brokers/${BROKER_ID}?tab=additional`)

    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Broker Details')
  })

  it('E09_R01_BrokerView_BrokerDetailsTab_ShowsTheDetailsWithTheIdentityNumberMasked', async () => {
    api()
    const { wrapper } = await open()

    const text = wrapper.get('[role="tabpanel"]').text()
    for (const text2 of ['IFAnet membership number', 'MEM0001', 'Classification', 'sam@example.test', 'Cell', 'Brokers per brokerage']) {
      expect(text, text2).toContain(text2)
    }
    expect(text).toContain('*********0185')
    expect(text).not.toContain('Identity number')
  })

  it('E09_R08_BrokerView_WithContractManage_ShowsContractsThird_AndReadsTheContractsWhenFirstOpened', async () => {
    const fake = api({ pages: { contracts: [{ items: [], nextCursor: null }] } })
    const { wrapper } = await open(`/brokers/${BROKER_ID}`, ['content.view', 'relationship.manage', 'contract.manage'])

    expect(wrapper.findAll('[role="tab"]').map((item) => item.text()).slice(0, 5)).toEqual(['Broker Details', 'Additional Details', 'Contracts', 'Meeting Notes', 'Training'])
    expect(calls(fake, 'contracts')).toHaveLength(0)
    await tab(wrapper, 'Contracts')

    expect(wrapper.get('[role="tabpanel"]').text()).toContain('No contracts have been loaded for this broker.')
    expect(calls(fake, 'contracts')).toEqual([`/api/brokers/${BROKER_ID}/contracts`])
  })

  it('E09_R08_BrokerView_ContractsInTheQueryWithoutContractManage_FallsBackToBrokerDetails_AndReadsNothing', async () => {
    const fake = api()
    const { wrapper } = await open(`/brokers/${BROKER_ID}?tab=contracts`, ['content.view', 'relationship.manage'])

    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Broker Details')
    expect(calls(fake, 'contracts')).toHaveLength(0)
  })

  it.each([
    ['Meeting Notes', 'meeting-notes', 'No meeting notes have been recorded for this broker.'],
    ['Training', 'training', 'No training has been recorded for this broker.'],
  ])('E09_R06_E09_R07_BrokerView_WithRelationshipManage_%s_ReadsItsListWhenFirstOpened', async (label, suffix, empty) => {
    const fake = api({ pages: { [suffix]: [{ items: [], nextCursor: null }] } })
    const { wrapper } = await open(`/brokers/${BROKER_ID}`, ['content.view', 'relationship.manage'])

    expect(calls(fake, suffix)).toHaveLength(0)
    await tab(wrapper, label)

    expect(wrapper.get('[role="tabpanel"]').text()).toContain(empty)
    expect(calls(fake, suffix)).toHaveLength(1)
  })

  it.each(['meeting-notes', 'training'])('E09_AC11_BrokerView_%sInTheQueryWithoutRelationshipManage_FallsBackToBrokerDetails', async (key) => {
    const fake = api()
    const { wrapper } = await open(`/brokers/${BROKER_ID}?tab=${key}`)

    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Broker Details')
    expect(calls(fake, key)).toHaveLength(0)
  })

  it('E09_R01_BrokerView_TabsBackedByEndpoints_ReadTheirDataOnlyWhenFirstOpened', async () => {
    const fake = api()
    const { wrapper } = await open()

    expect(calls(fake, 'cases')).toHaveLength(0)
    await tab(wrapper, 'Linked cases')
    expect(calls(fake, 'cases')).toHaveLength(1)
    await tab(wrapper, 'Broker Details')
    expect(calls(fake, 'cases')).toHaveLength(1)
  })

  it('E09_R01_BrokerView_LinkedCasesTab_ListsTheCasesWithTheirAssigneeOrQueue', async () => {
    api()
    const { wrapper } = await open()
    await tab(wrapper, 'Linked cases')

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.text()).toContain('Ada Example')
    // A case no user holds (recorded in a queue before BRS v1.7) shows no holder, never a queue.
    expect(rows[1]?.text()).not.toContain('queue')
    // BA ruling of 2 November 2026: the Membership case shows its application's outcome.
    expect(rows[1]?.text()).toContain('Approved')
    expect(rows[0]?.text()).not.toContain('Approved')
  })

  it('E09_R01_BrokerView_PoliciesTab_ListsThePolicies', async () => {
    api()
    const { wrapper } = await open()
    await tab(wrapper, 'Policies')

    expect(wrapper.findAll('tbody tr')).toHaveLength(1)
    expect(wrapper.get('tbody').text()).toContain('000001')
  })

  it('E09_R01_BrokerView_DocumentsTab_ListsTheDocumentsReadOnly', async () => {
    api()
    const { wrapper } = await open(`/brokers/${BROKER_ID}`, ['content.view', 'document.upload'])
    await tab(wrapper, 'Documents')

    expect(wrapper.get('[role="tabpanel"]').text()).toContain('application.pdf')
    expect(wrapper.text()).not.toContain('Upload document')
  })

  it('E09_R09_BrokerView_ConsentTab_ShowsTheConsentGiven', async () => {
    api()
    const { wrapper } = await open(`/brokers/${BROKER_ID}`, ['content.view', 'relationship.remove_on_request'])
    await tab(wrapper, 'Consent and POPIA')

    const text = wrapper.get('tbody').text()
    expect(text).toContain('Relationship information')
    expect(text).toContain('Given')
  })

  it('E09_R01_BrokerView_HistoryTab_ShowsTheBrokersEvents', async () => {
    api()
    const { wrapper } = await open()
    await tab(wrapper, 'History')

    const text = wrapper.get('[role="tabpanel"]').text()
    expect(text).toContain('Ada Example')
    expect(text).toContain('Broker details: Sam Example')
    expect(text).toContain('Surname: Old → Example')
  })

  it('E09_R01_BrokerView_ATabThatFails_ShowsAnErrorAndRetries', async () => {
    api({ fail: ['cases'] })
    const { wrapper } = await open()
    await tab(wrapper, 'Linked cases')

    expect(wrapper.get('[role="alert"]').text()).toContain('The cases could not be read.')
    await wrapper.findAll('button').find((item) => item.text() === 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
  })

  it('E09_R01_BrokerView_ATabWithNothing_ShowsItsEmptyMessage', async () => {
    api({ pages: { cases: [{ items: [], nextCursor: null }] } })
    const { wrapper } = await open()
    await tab(wrapper, 'Linked cases')

    expect(wrapper.get('[role="tabpanel"]').text()).toContain('No cases are linked to this broker yet.')
  })

  it('E09_R01_BrokerView_ActiveTabInTheRouteQuery_OpensThatTab', async () => {
    api()
    const { wrapper } = await open(`/brokers/${BROKER_ID}?tab=policies`)

    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Policies')
  })

  it('E09_R09_BrokerView_ConsentTabInTheQueryWithoutThePermission_FallsBackToBrokerDetails', async () => {
    api()
    const { wrapper } = await open(`/brokers/${BROKER_ID}?tab=consent`)

    expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Broker Details')
  })

  it('E09_AC06_BrokerView_ABrokerOutsideTheUsersScope_ShowsBrokerNotFound_AndNoTabs', async () => {
    api({ profile: problem(404, 'broker.not-found', 'The broker was not found.') })
    const { wrapper } = await open()

    expect(wrapper.text()).toContain('Broker not found')
    expect(wrapper.findAll('[role="tab"]')).toHaveLength(0)
  })

  it('E09_R01_BrokerView_TheProfileFailing_ShowsARetryableError', async () => {
    const fake = api({ profile: problem(500, 'internal', 'The profile could not be read.') })
    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The profile could not be read.')
    expect(fake.get).toHaveBeenCalledTimes(1)
    expect(wrapper.findAll('button').some((item) => item.text() === 'Try again')).toBe(true)
  })
})

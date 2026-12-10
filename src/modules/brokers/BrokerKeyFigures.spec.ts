import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import BrokerKeyFigures from './BrokerKeyFigures.vue'
import type { BrokerActivePolicies, BrokerCommissionSummary, BrokerDetails, BrokerHistoryEntry } from './brokersApi'
import { brokerDetails, BROKER_ID } from './fixtures'

const mounted: VueWrapper[] = []
const BASE = `/api/brokers/${BROKER_ID}`

function entry(index: number, overrides: Partial<BrokerHistoryEntry> = {}): BrokerHistoryEntry {
  return {
    id: `00000000-0000-4000-8000-0000000000a${String(index)}`,
    occurredAt: '2026-11-03T08:00:00Z',
    actorUserId: '00000000-0000-4000-8000-0000000000a9',
    actorName: 'Ada Example',
    isCrossTenant: false,
    entityType: 'BrokerContract',
    entityId: '00000000-0000-4000-8000-0000000000c1',
    area: 'Contract',
    recordLabel: `Provider ${String(index)}`,
    action: 'StatusChanged',
    actionLabel: 'Status changed',
    reason: null,
    changes: [],
    ...overrides,
  }
}

interface State {
  active: BrokerActivePolicies | Error
  commission: BrokerCommissionSummary | Error
  details: BrokerDetails | Error
  history: BrokerHistoryEntry[] | Error
}

function fresh(): State {
  return {
    active: { activePolicies: 12 },
    commission: { since: '2026-03-01', estimatedIfanetRevenue: 12345.6, policiesCounted: 4 },
    details: brokerDetails({ fspNumber: 'FSP 10234', dateAccepted: '2020-02-14' }),
    history: [entry(1), entry(2), entry(3), entry(4), entry(5)],
  }
}

function api(state: State): FakeApi {
  return installFakeApi((path) => {
    const [route] = path.split('?')
    const found = route === `${BASE}/active-policies` ? state.active : route === `${BASE}/commission-summary` ? state.commission : route === BASE ? state.details : route === `${BASE}/history` ? state.history : undefined
    if (found === undefined) {
      throw new Error(`unexpected ${path}`)
    }
    if (found instanceof Error) {
      throw found
    }
    return route === `${BASE}/history` ? { items: found, nextCursor: null } : found
  })
}

async function open(permissions = ['content.view', 'commission.calculate']) {
  seedSession(sampleMe({ permissions }))
  const wrapper = mount(BrokerKeyFigures, { props: { brokerId: BROKER_ID }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function tile(wrapper: VueWrapper, label: string) {
  const found = wrapper.findAll('li.figure').find((item) => item.find('.figure__label').text() === label)
  if (found === undefined) {
    throw new Error(`no tile ${label}`)
  }
  return found
}

describe('BrokerKeyFigures', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('IFALink_k2b_Loading_ShowsEachFigureLoading', async () => {
    api(fresh())
    seedSession(sampleMe({ permissions: ['content.view', 'commission.calculate'] }))
    const wrapper = mount(BrokerKeyFigures, { props: { brokerId: BROKER_ID }, attachTo: document.body })
    mounted.push(wrapper)

    expect(wrapper.findAll('.figure__loading')).toHaveLength(3)
    await flushPromises()
    expect(wrapper.findAll('.figure__loading')).toHaveLength(0)
  })

  it('IFALink_k2b_Data_ShowsActivePolicies_YearToDateCommission_FaisAndDebarmentNotRecorded', async () => {
    api(fresh())
    const wrapper = await open()

    expect(tile(wrapper, 'Active policies').find('.figure__value').text()).toBe('12')
    const commission = tile(wrapper, 'Commission year to date')
    expect(commission.find('.figure__value').text()).toBe('R 12 345.60')
    expect(commission.find('.figure__note').text()).toContain('since 01 Mar 2026')
    const fais = tile(wrapper, 'FAIS')
    expect(fais.find('.figure__value').text()).toBe('Not recorded')
    expect(fais.find('.figure__note').text()).toBe('FSP number FSP 10234, accepted 14 Feb 2020')
    expect(tile(wrapper, 'Debarment').find('.figure__value').text()).toBe('Not recorded')
  })

  it('IFALink_k2b_Commission_WithoutCommissionCalculate_IsNeitherShownNorRead', async () => {
    const fake = api(fresh())
    const wrapper = await open(['content.view'])

    expect(wrapper.findAll('.figure__label').map((item) => item.text())).toEqual(['Active policies', 'FAIS', 'Debarment'])
    expect(fake.get.mock.calls.map(([path]) => path)).not.toContain(`${BASE}/commission-summary`)
  })

  it('IFALink_k2b_Fais_WithoutAnFspNumber_SaysSo', async () => {
    const state = fresh()
    state.details = brokerDetails({ fspNumber: null, dateAccepted: null })
    api(state)
    const wrapper = await open()

    expect(tile(wrapper, 'FAIS').find('.figure__note').text()).toBe('No FSP number recorded')
  })

  it('IFALink_k2b_RecentActivity_ShowsTheLastFiveHistoryEvents_AndOpensTheHistoryTab', async () => {
    const fake = api(fresh())
    const wrapper = await open()

    expect(fake.get.mock.calls.map(([path]) => path)).toContain(`${BASE}/history?limit=5`)
    const items = wrapper.findAll('.activity li')
    expect(items).toHaveLength(5)
    expect(items[0]?.text()).toContain('Contract: Provider 1')
    expect(items[0]?.text()).toContain('Status changed by Ada Example')
    await wrapper.findAll('button').find((item) => item.text() === 'View all history')?.trigger('click')
    expect(wrapper.emitted('openHistory')).toHaveLength(1)
  })

  it('IFALink_k2b_RecentActivity_WithNoEvents_ShowsTheEmptyState', async () => {
    const state = fresh()
    state.history = []
    api(state)
    const wrapper = await open()

    expect(wrapper.text()).toContain('Nothing has been recorded for this broker yet.')
    expect(wrapper.findAll('.activity li')).toHaveLength(0)
  })

  it('IFALink_k2b_AFigureThatFails_OffersRetry_AndTheOthersStillShow', async () => {
    const state = fresh()
    state.active = problem(500, 'internal', 'The active policies could not be read.')
    const fake = api(state)
    const wrapper = await open()

    const failed = tile(wrapper, 'Active policies')
    expect(failed.get('[role="alert"]').text()).toBe('The active policies could not be read.')
    expect(tile(wrapper, 'Commission year to date').find('.figure__value').text()).toBe('R 12 345.60')

    state.active = { activePolicies: 3 }
    await failed.get('button').trigger('click')
    await flushPromises()

    expect(tile(wrapper, 'Active policies').find('.figure__value').text()).toBe('3')
    expect(fake.get.mock.calls.filter(([path]) => path === `${BASE}/active-policies`)).toHaveLength(2)
  })

  it('IFALink_k2b_RecentActivity_WhenItFails_ShowsTheErrorStateWithRetry', async () => {
    const state = fresh()
    state.history = problem(500, 'internal', 'The history could not be read.')
    api(state)
    const wrapper = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The history could not be read.')
    state.history = [entry(1)]
    await wrapper.findAll('button').find((item) => item.text() === 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.activity li')).toHaveLength(1)
  })
})

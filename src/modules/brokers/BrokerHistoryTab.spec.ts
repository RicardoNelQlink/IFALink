import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import BrokerHistoryTab from './BrokerHistoryTab.vue'
import type { BrokerHistoryEntry } from './brokersApi'
import { BROKER_ID } from './fixtures'

const mounted: VueWrapper[] = []
const BASE = `/api/brokers/${BROKER_ID}/history`

function entry(id: string, overrides: Partial<BrokerHistoryEntry> = {}): BrokerHistoryEntry {
  return {
    id,
    occurredAt: '2026-11-03T08:00:00Z',
    actorUserId: '00000000-0000-4000-8000-0000000000a9',
    actorName: 'Ada Example',
    isCrossTenant: false,
    entityType: 'BrokerContract',
    entityId: '00000000-0000-4000-8000-0000000000c1',
    area: 'Contract',
    recordLabel: 'Example Life',
    action: 'StatusChanged',
    actionLabel: 'Status changed',
    reason: null,
    changes: [{ field: 'Status', before: 'Contract', after: 'Suspended', redacted: false }],
    ...overrides,
  }
}

interface State {
  pages: { items: BrokerHistoryEntry[]; nextCursor: string | null }[]
  fail?: boolean
}

/** A fake History API: the first page, then the page the cursor names; a failure once when `fail` is set. */
function api(state: State): FakeApi {
  return installFakeApi((path) => {
    if (!path.startsWith(BASE)) {
      throw new Error(`unexpected ${path}`)
    }
    if (state.fail === true) {
      state.fail = false
      throw problem(500, 'internal', 'The history could not be read.')
    }
    const cursor = new URL(path, 'http://localhost').searchParams.get('cursor')
    return state.pages[cursor === null ? 0 : Number(cursor)]
  })
}

async function open() {
  seedSession(sampleMe({ permissions: ['content.view'] }))
  const wrapper = mount(BrokerHistoryTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function entries(wrapper: VueWrapper): string[] {
  return wrapper.findAll('.history__entry').map((item) => item.text())
}

describe('BrokerHistoryTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('IFALink_x1b_History_Loading_ShowsTheLoadingState', async () => {
    api({ pages: [{ items: [], nextCursor: null }] })
    seedSession(sampleMe({ permissions: ['content.view'] }))
    const wrapper = mount(BrokerHistoryTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
    mounted.push(wrapper)

    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    await flushPromises()
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
  })

  it('IFALink_x1b_History_Data_ShowsTheAreaRecordActionActorTimeReasonAndChangesInWords', async () => {
    api({
      pages: [
        {
          items: [
            entry('00000000-0000-4000-8000-0000000000e1', { reason: 'Provider suspended the code' }),
            entry('00000000-0000-4000-8000-0000000000e2', {
              entityType: 'BrokerAdditionalDetails',
              area: 'Additional details',
              recordLabel: null,
              action: 'Created',
              actionLabel: 'Added',
              changes: [
                { field: 'Preferred language', before: null, after: 'English', redacted: false },
                { field: 'Smoker', before: null, after: 'Yes', redacted: false },
              ],
            }),
            entry('00000000-0000-4000-8000-0000000000e3', {
              entityType: 'Broker',
              area: 'Broker details',
              recordLabel: 'Sam Example',
              action: 'Updated',
              actionLabel: 'Changed',
              changes: [
                { field: 'Branch', before: 'Example Branch', after: 'Other Branch', redacted: false },
                { field: 'Identity number', before: null, after: null, redacted: true },
              ],
            }),
          ],
          nextCursor: null,
        },
      ],
    })
    const wrapper = await open()

    expect(wrapper.get('h2').text()).toBe('History')
    const [contract, details, broker] = entries(wrapper)
    expect(contract).toContain('Contract: Example Life')
    expect(contract).toContain('Status changed')
    expect(contract).toContain('by Ada Example')
    expect(contract).toContain('SAST')
    expect(contract).toContain('Reason: Provider suspended the code')
    expect(contract).toContain('Status: Contract → Suspended')
    expect(details).toContain('Additional details')
    expect(details).not.toContain('null')
    expect(details).toContain('Preferred language: – → English')
    expect(details).toContain('Smoker: – → Yes')
    expect(broker).toContain('Broker details: Sam Example')
    expect(broker).toContain('Branch: Example Branch → Other Branch')
    expect(broker).toContain('Identity number: changed')
    expect(broker).not.toContain('Identity number: set')
    expect(wrapper.get('time').attributes('datetime')).toBe('2026-11-03T08:00:00Z')
  })

  it('IFALink_kap_History_ABrokersCreation_ReadsTheIdentityNumberAsSet', async () => {
    api({
      pages: [
        {
          items: [
            entry('00000000-0000-4000-8000-0000000000e4', {
              entityType: 'Broker',
              area: 'Broker details',
              recordLabel: 'Sam Example',
              action: 'Created',
              actionLabel: 'Added',
              changes: [
                { field: 'First names', before: null, after: 'Sam', redacted: false },
                { field: 'Identity number', before: null, after: null, redacted: true },
              ],
            }),
          ],
          nextCursor: null,
        },
      ],
    })
    const wrapper = await open()

    const [created] = entries(wrapper)
    expect(created).toContain('Identity number: set')
    expect(created).not.toContain('Identity number: changed')
  })

  it('IFALink_x1b_History_NamesTheActor_WhenTheApiSendsNoName', async () => {
    api({
      pages: [
        {
          items: [
            entry('00000000-0000-4000-8000-0000000000e1', { actorName: null, actorUserId: null }),
            entry('00000000-0000-4000-8000-0000000000e2', { actorName: null, actorUserId: null, isCrossTenant: true }),
            entry('00000000-0000-4000-8000-0000000000e3', { actorName: null }),
          ],
          nextCursor: null,
        },
      ],
    })
    const wrapper = await open()

    const [system, support, other] = entries(wrapper)
    expect(system).toContain('by System')
    expect(support).toContain('by Platform support')
    expect(other).toContain('by Another user')
  })

  it('IFALink_x1b_History_Empty_SaysNothingIsRecorded', async () => {
    api({ pages: [{ items: [], nextCursor: null }] })
    const wrapper = await open()

    expect(wrapper.text()).toContain('Nothing has been recorded for this broker yet.')
  })

  it('IFALink_x1b_History_Error_ShowsTheProblemAndRetries', async () => {
    api({ pages: [{ items: [entry('00000000-0000-4000-8000-0000000000e1')], nextCursor: null }], fail: true })
    const wrapper = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('The history could not be read.')
    await wrapper.findAll('button').find((item) => item.text() === 'Try again')?.trigger('click')
    await flushPromises()
    expect(entries(wrapper)).toHaveLength(1)
  })

  it('IFALink_x1b_History_LoadMore_AppendsTheNextPage', async () => {
    const fake = api({
      pages: [
        { items: [entry('00000000-0000-4000-8000-0000000000e1')], nextCursor: '1' },
        { items: [entry('00000000-0000-4000-8000-0000000000e2', { area: 'Meeting note', recordLabel: 'Meeting of 2026-11-02', changes: [] })], nextCursor: null },
      ],
    })
    const wrapper = await open()

    await wrapper.findAll('button').find((item) => item.text() === 'Load more')?.trigger('click')
    await flushPromises()
    expect(entries(wrapper)).toHaveLength(2)
    expect(entries(wrapper)[1]).toContain('Meeting note: Meeting of 2026-11-02')
    expect(fake.get.mock.lastCall?.[0]).toContain('cursor=1')
    expect(wrapper.findAll('button').some((item) => item.text() === 'Load more')).toBe(false)
  })
})

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import BrokerConsentTab from './BrokerConsentTab.vue'
import type { BrokerConsentItem, BrokerRelationshipRemoval } from './brokersApi'
import { BROKER_ID, brokerConsent } from './fixtures'

const mounted: VueWrapper[] = []
const CONSENT = `/api/brokers/${BROKER_ID}/consent`
const REMOVE = `/api/brokers/${BROKER_ID}/remove-relationship-information`

interface State {
  consents: BrokerConsentItem[]
  refuse?: Error
}

function removal(overrides: Partial<BrokerRelationshipRemoval> = {}): BrokerRelationshipRemoval {
  return {
    brokerId: BROKER_ID,
    requestReference: 'POPIA-1',
    alreadyRemoved: false,
    additionalDetailsCleared: true,
    childrenRemoved: 2,
    personalAssistantsRemoved: 1,
    productSplitsRemoved: 0,
    meetingNotesCleared: 1,
    trainingNotesCleared: 0,
    consentsWithdrawn: 1,
    popiaComplianceCleared: true,
    ...overrides,
  }
}

function api(state: State): FakeApi {
  return installFakeApi((path, body) => {
    if (path.startsWith(CONSENT)) {
      return { items: state.consents, nextCursor: null }
    }
    if (path === REMOVE && body !== undefined) {
      if (state.refuse !== undefined) {
        throw state.refuse
      }
      state.consents = state.consents.map((item) => ({ ...item, withdrawnAt: '2026-11-05T09:00:00Z', withdrawnByName: 'Sandy Admin' }))
      return removal({ requestReference: (body as { requestReference: string }).requestReference })
    }
    throw new Error(`unexpected ${path}`)
  })
}

async function open() {
  seedSession(sampleMe({ permissions: ['content.view', 'relationship.remove_on_request'] }))
  const wrapper = mount(BrokerConsentTab, { props: { brokerId: BROKER_ID }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

async function confirmWith(wrapper: VueWrapper, reference: string): Promise<void> {
  await button(wrapper, 'Remove on request')?.trigger('click')
  await wrapper.find('dialog textarea').setValue(reference)
  await button(wrapper, 'Remove')?.trigger('click')
  await flushPromises()
}

describe('BrokerConsentTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
  })

  it('E09_AC04_ConsentTab_RemoveOnRequest_SendsTheRequestReference_ReportsWhatWasCleared_AndShowsTheConsentWithdrawn', async () => {
    const state: State = { consents: [brokerConsent('00000000-0000-4000-8000-000000000d01')] }
    const fake = api(state)
    const wrapper = await open()
    expect(wrapper.text()).toContain('Given')

    await confirmWith(wrapper, '  POPIA-1  ')

    expect(fake.post).toHaveBeenCalledWith(REMOVE, { requestReference: 'POPIA-1' })
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('The relationship information was removed for request POPIA-1: the additional details, 2 children, 1 personal assistant, 1 meeting note, consent withdrawn, POPIA Compliant cleared.')
    expect(wrapper.text()).toContain('Withdrawn')
    expect(wrapper.text()).toContain('by Sandy Admin')
  })

  it('E09_R10_ConsentTab_RemoveOnRequest_IsNotSentWithoutAReference', async () => {
    const fake = api({ consents: [] })
    const wrapper = await open()
    await button(wrapper, 'Remove on request')?.trigger('click')

    expect(button(wrapper, 'Remove')?.attributes('disabled')).toBeDefined()
    expect(fake.post).not.toHaveBeenCalled()
  })

  it('E09_R10_ConsentTab_ARefusedRemoval_KeepsTheDialogOpenWithTheReason', async () => {
    api({ consents: [], refuse: problem(409, 'concurrency.stale', 'The broker was changed since it was read. Reload and try again.') })
    const wrapper = await open()
    await confirmWith(wrapper, 'POPIA-2')

    const dialog = wrapper.find('dialog')
    expect(dialog.exists()).toBe(true)
    expect(dialog.text()).toContain('The broker was changed since it was read. Reload and try again.')
  })
})

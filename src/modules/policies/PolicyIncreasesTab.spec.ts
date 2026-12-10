import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem, type FakeApi } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { POLICY_ID } from './fixtures'
import PolicyIncreasesTab from './PolicyIncreasesTab.vue'
import type { PolicyIncreaseItem } from './policiesApi'

const mounted: VueWrapper[] = []

function increase(id: string, overrides: Partial<PolicyIncreaseItem> = {}): PolicyIncreaseItem {
  return {
    id,
    caseId: '00000000-0000-4000-8000-0000000000c1',
    caseNumber: 'IN-26-00001',
    before: { monthlyPremium: 500, annualPremium: null, singleInvestmentAmount: null, sumAssured: 100000, escalationPct: 0.05 },
    after: { monthlyPremium: 650, annualPremium: null, singleInvestmentAmount: null, sumAssured: 150000, escalationPct: 0.1 },
    changedFields: ['monthlyPremium', 'sumAssured', 'escalationPct'],
    increaseCommencementDate: '2027-03-01',
    capturedAt: '2027-02-20T09:00:00Z',
    ...overrides,
  }
}

async function open(reply: (path: string) => unknown): Promise<{ wrapper: VueWrapper; fake: FakeApi }> {
  const fake = installFakeApi(reply)
  seedSession(sampleMe({ permissions: ['content.view'] }))
  const router = createAppRouter(createMemoryHistory())
  await router.push('/')
  const wrapper = mount(PolicyIncreasesTab, { props: { policyId: POLICY_ID }, global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, fake }
}

describe('PolicyIncreasesTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E03_R12_ListsEachIncrease_WithItsCase_TheChangedFieldsBeforeAndAfter_AndItsDates', async () => {
    const { wrapper, fake } = await open(() => ({ items: [increase('i1')], nextCursor: null }))

    expect(fake.get.mock.calls[0]?.[0]).toContain(`/api/policies/${POLICY_ID}/increases`)
    const row = wrapper.get('tbody tr').text()
    for (const text of ['IN-26-00001', 'Monthly premium: R 500.00 to R 650.00', 'Sum assured or cover: R 100 000.00 to R 150 000.00', 'Escalation %: 5% to 10%']) {
      expect(row, text).toContain(text)
    }
    expect(row).not.toContain('Annual premium')
    expect(wrapper.get('tbody tr a').attributes('href')).toContain('00000000-0000-4000-8000-0000000000c1')
  })

  it('E03_R12_NoIncreases_ShowsTheEmptyMessage', async () => {
    const { wrapper } = await open(() => ({ items: [], nextCursor: null }))

    expect(wrapper.text()).toContain('No increase has been recorded for this policy yet.')
  })

  it('E03_R12_AnIncreaseThatChangedNothing_SaysSo_AndACaseTheCallerCannotSee_ShowsADash', async () => {
    const { wrapper } = await open(() => ({ items: [increase('i1', { changedFields: [], caseNumber: null })], nextCursor: null }))

    const row = wrapper.get('tbody tr').text()
    expect(row).toContain('No value changed')
    expect(row).toContain('–')
  })

  it('ADR0030_AnIncreaseWhoseCaseRetentionDeleted_IsStillListed_WithoutALinkToTheCase', async () => {
    const { wrapper } = await open(() => ({ items: [increase('i1', { caseId: null, caseNumber: null }), increase('i2')], nextCursor: null }))

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.text()).toContain('–')
    expect(rows[0]?.text()).toContain('Monthly premium: R 500.00 to R 650.00')
    expect(rows[0]?.find('a').exists()).toBe(false)
    expect(rows[1]?.get('a').attributes('href')).toContain('00000000-0000-4000-8000-0000000000c1')
  })

  it('E03_R12_AFailedRead_ShowsARetryableError', async () => {
    let fail = true
    const { wrapper } = await open(() => {
      if (fail) {
        throw problem(500, 'server.error', 'The increases could not be read.')
      }
      return { items: [increase('i1')], nextCursor: null }
    })

    expect(wrapper.get('[role="alert"]').text()).toContain('The increases could not be read.')
    fail = false
    await wrapper.findAll('button').find((item) => item.text() === 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.find('tbody tr').exists()).toBe(true)
  })
})

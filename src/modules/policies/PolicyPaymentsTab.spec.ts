import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { paymentItem, POLICY_ID } from './fixtures'
import PolicyPaymentsTab from './PolicyPaymentsTab.vue'

const mounted: VueWrapper[] = []

async function open(reply: () => unknown, permissions = ['content.view']) {
  installFakeApi(reply)
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push('/')
  const wrapper = mount(PolicyPaymentsTab, { props: { policyId: POLICY_ID }, global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

describe('PolicyPaymentsTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E03_R16_ListsEveryUpdate_WithOriginalAmountStatusesAndTheLapseFields', async () => {
    const wrapper = await open(() => ({
      items: [
        paymentItem('p2', { policyStatus: 'Lapse', lapseAmount: 40, lapseDate: '2026-10-29', comment: 'Lapsed', paymentStatus: 'Query' }),
        paymentItem('p1', { originalAmount: null, paymentAmount: null, paymentDate: null }),
      ],
      nextCursor: null,
    }))

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    const first = rows[0]?.text() ?? ''
    for (const text of ['R 1 284.50', 'Query', 'Lapse', 'R 76.06', 'Lapsed', 'R 40.00']) {
      expect(first, text).toContain(text)
    }
    expect(rows[1]?.text()).toContain('–')
  })

  it('E03_R16_ShowsNotTakenUpWithItsReason', async () => {
    const wrapper = await open(() => ({ items: [paymentItem('p1', { policyStatus: 'NotTakenUp', ntuReasonCategory: 'Other', ntuReasonText: 'Changed mind' })], nextCursor: null }))

    expect(wrapper.text()).toContain('Not Taken Up (NTU): NTU Other (Changed mind)')
  })

  it('PolicyPaymentsTab_NoUpdates_ShowsTheEmptyMessage', async () => {
    const wrapper = await open(() => ({ items: [], nextCursor: null }))

    expect(wrapper.text()).toContain('No payment has been recorded for this policy yet.')
  })

  it('PolicyPaymentsTab_AFailedRead_ShowsTheError', async () => {
    const wrapper = await open(() => {
      throw problem(500, 'internal', 'The payments could not be read.')
    })

    expect(wrapper.text()).toContain('The payments could not be read.')
  })

  it('E03_AC11_TheAddButton_IsShownOnlyWithPaymentUpdate', async () => {
    const without = await open(() => ({ items: [], nextCursor: null }))
    expect(without.text()).not.toContain('Add payment update')

    const withPermission = await open(() => ({ items: [], nextCursor: null }), ['content.view', 'payment.update'])
    expect(withPermission.get('a.button').attributes('href')).toBe(`/policies/${POLICY_ID}/payments/new`)
  })

  it('E03_R16_EachUpdate_OffersEditOnlyWithPaymentUpdate', async () => {
    const reply = () => ({ items: [paymentItem('p1')], nextCursor: null })
    const without = await open(reply)
    expect(without.findAll('a').some((link) => link.text() === 'Edit')).toBe(false)

    const withPermission = await open(reply, ['content.view', 'payment.update'])
    expect(withPermission.findAll('a').find((link) => link.text() === 'Edit')?.attributes('href')).toBe(`/policies/${POLICY_ID}/payments/p1/edit`)
  })
})

import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { sampleMe, seedSession } from '../../test/session'
import { caseView, DETAIL_CASE_ID, installDetailApi } from './detailFixtures'
import CaseDetailView from './CaseDetailView.vue'

const QUOTE_ID = '00000000-0000-4000-8000-000000000c31'
const NEW_BUSINESS_ID = '00000000-0000-4000-8000-000000000c32'
const mounted: VueWrapper[] = []

/** A Completed quote for new business (E07-R01, E07-R03): no policy, the requesting broker and the provider. */
const QUOTE = { caseType: 'Quotes', status: 'Completed', policyId: null, policyIdText: null, newBusinessCaseId: null, newBusinessCaseNumber: null } as const

async function open(permissions: string[] = ['content.view', 'case.update', 'case.create']) {
  seedSession(sampleMe({ permissions }))
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/cases/${DETAIL_CASE_ID}`)
  const wrapper = mount(CaseDetailView, { global: { plugins: [router] }, attachTo: document.body })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

function link(wrapper: VueWrapper, text: string) {
  return wrapper.findAll('a').find((item) => item.text() === text)
}

describe('CaseDetailView quotes (E07-R03)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('E07_AC06_ACompletedQuoteWithoutAPolicy_OffersStartNewBusiness', async () => {
    installDetailApi({ record: caseView(QUOTE) })
    const wrapper = await open()

    expect(link(wrapper, 'Start New Business')?.attributes('href')).toBe(`/cases/${DETAIL_CASE_ID}/new-business`)
    expect(wrapper.get('.info').text()).toContain('New Business case')
  })

  it('E07_R03_WithoutCaseCreate_OrOnAnOpenOrCancelledQuote_NoStartIsOffered', async () => {
    installDetailApi({ record: caseView(QUOTE) })
    expect(link(await open(['content.view', 'case.update']), 'Start New Business')).toBeUndefined()

    installDetailApi({ record: caseView({ ...QUOTE, status: 'Cancelled' }) })
    expect(link(await open(), 'Start New Business')).toBeUndefined()

    installDetailApi({ record: caseView({ ...QUOTE, status: 'InProgress' }) })
    expect(link(await open(), 'Start New Business')).toBeUndefined()
  })

  it('E07_AC06_TheQuoteShowsTheNewBusinessCase_AndNoLongerOffersAStart', async () => {
    installDetailApi({ record: caseView({ ...QUOTE, newBusinessCaseId: NEW_BUSINESS_ID, newBusinessCaseNumber: 'NB-26-00009' }) })
    const wrapper = await open()

    expect(link(wrapper, 'NB-26-00009')?.attributes('href')).toBe(`/cases/${NEW_BUSINESS_ID}`)
    expect(link(wrapper, 'Start New Business')).toBeUndefined()
  })

  it('E07_AC06_TheNewBusinessCaseShowsTheQuoteItWasStartedFrom', async () => {
    installDetailApi({ record: caseView({ caseType: 'NewBusiness', quoteCaseId: QUOTE_ID, quoteCaseNumber: 'QT-26-00004' }) })
    const wrapper = await open()

    expect(wrapper.get('.info').text()).toContain('Started from quote')
    expect(link(wrapper, 'QT-26-00004')?.attributes('href')).toBe(`/cases/${QUOTE_ID}`)
  })

  it('E07_R03_AQuoteOnAPolicy_ShowsNoNewBusinessLink', async () => {
    installDetailApi({ record: caseView({ caseType: 'Quotes', status: 'Completed' }) })
    const wrapper = await open()

    expect(wrapper.get('.info').text()).not.toContain('New Business case')
    expect(link(wrapper, 'Start New Business')).toBeUndefined()
  })
})

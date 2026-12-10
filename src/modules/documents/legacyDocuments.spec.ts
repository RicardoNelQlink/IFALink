import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import CaseDocumentsPanel from './CaseDocumentsPanel.vue'
import LegacyDocumentsPanel from './LegacyDocumentsPanel.vue'
import type { LegacyDocumentView } from './documentsApi'

const CASE_ID = '00000000-0000-4000-8000-0000000000c1'
const POLICY_ID = '00000000-0000-4000-8000-0000000000a1'
const BROKER_ID = '00000000-0000-4000-8000-0000000000b1'
const TASK_ID = '00000000-0000-4000-8000-0000000000d1'

function legacy(id: string, overrides: Partial<LegacyDocumentView> = {}): LegacyDocumentView {
  return {
    id,
    legacyReference: `DOC-${id}`,
    policyId: null,
    caseId: CASE_ID,
    taskId: null,
    brokerId: null,
    documentTypeId: null,
    documentTypeName: 'Application Form',
    fileName: `${id}.pdf`,
    description: null,
    location: `\\\\fileserver\\legacy\\${id}.pdf`,
    documentDate: '2014-03-01',
    isAnonymised: false,
    ...overrides,
  }
}

const mounted: VueWrapper[] = []

function mountLegacy(subject: 'case' | 'policy' | 'broker', subjectId: string) {
  const wrapper = mount(LegacyDocumentsPanel, { props: { subject, subjectId }, attachTo: document.body })
  mounted.push(wrapper)
  return wrapper
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

describe('legacy documents', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['content.view'] }))
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('Ruling7_Loading_ThenData_ShowsTheReferencesWithTheLocationAsPlainText', async () => {
    const api = installFakeApi(() => ({
      items: [
        legacy('a', { description: 'Signed application' }),
        legacy('b', { taskId: TASK_ID, documentTypeName: null, documentDate: null }),
        legacy('c', { isAnonymised: true, fileName: 'Anonymised', location: 'Anonymised' }),
      ],
      nextCursor: null,
    }))
    const wrapper = mountLegacy('case', CASE_ID)
    expect(wrapper.text()).toContain('Loading')
    await flushPromises()

    expect(api.get).toHaveBeenCalledWith(`/api/cases/${CASE_ID}/legacy-documents?limit=25`, expect.anything())
    const text = wrapper.text()
    for (const expected of ['Legacy documents', 'a.pdf', 'Signed application', 'Application Form', '\\\\fileserver\\legacy\\a.pdf', 'DOC-a', 'Given for a task of this case', 'Not given', 'Anonymised at the end of its retention']) {
      expect(text).toContain(expected)
    }
    // Ruling 7: the location is plain text, never a link, and nothing opens a legacy document.
    expect(wrapper.find('a').exists()).toBe(false)
    expect(wrapper.findAll('button')).toHaveLength(0)
    expect(wrapper.find('time').attributes('datetime')).toBe('2014-03-01')
  })

  it('Ruling7_TheListOfAPolicyAndOfABroker_ReadTheirOwnRoutes', async () => {
    const api = installFakeApi(() => ({ items: [legacy('a', { caseId: null, taskId: TASK_ID })], nextCursor: null }))
    const onPolicy = mountLegacy('policy', POLICY_ID)
    mountLegacy('broker', BROKER_ID)
    await flushPromises()

    const paths = api.get.mock.calls.map(([path]) => path)
    expect(paths).toContain(`/api/policies/${POLICY_ID}/legacy-documents?limit=25`)
    expect(paths).toContain(`/api/brokers/${BROKER_ID}/legacy-documents?limit=25`)
    // The task note belongs on a case's list only.
    expect(onPolicy.text()).not.toContain('Given for a task of this case')
  })

  it('Ruling7_Empty_SaysThereAreNone', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))
    const wrapper = mountLegacy('broker', BROKER_ID)
    await flushPromises()

    expect(wrapper.text()).toContain('There are no legacy documents on this broker.')
  })

  it('Ruling7_Error_OffersRetry', async () => {
    let fail = true
    installFakeApi(() => {
      if (fail) {
        throw problem(500, 'server.error', 'The legacy documents could not be loaded.')
      }
      return { items: [legacy('a')], nextCursor: null }
    })
    const wrapper = mountLegacy('policy', POLICY_ID)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('The legacy documents could not be loaded.')

    fail = false
    await button(wrapper, 'Try again')?.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('a.pdf')
  })

  it('Ruling7_LoadMore_AppendsTheNextPage', async () => {
    installFakeApi((path) => (path.includes('cursor=next') ? { items: [legacy('b')], nextCursor: null } : { items: [legacy('a')], nextCursor: 'next' }))
    const wrapper = mountLegacy('case', CASE_ID)
    await flushPromises()
    await button(wrapper, 'Load more legacy documents')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('a.pdf')
    expect(wrapper.text()).toContain('b.pdf')
    expect(button(wrapper, 'Load more legacy documents')).toBeUndefined()
  })

  it('Ruling7_TheDocumentsTabOfEachRecord_ListsItsLegacyDocumentsBelowItsDocuments', async () => {
    const api = installFakeApi((path) => (path.includes('legacy-documents') ? { items: [legacy('old')], nextCursor: null } : { items: [], nextCursor: null }))
    for (const props of [{ caseId: CASE_ID }, { policyId: POLICY_ID }, { brokerId: BROKER_ID }]) {
      const wrapper = mount(CaseDocumentsPanel, { props: { ...props, userName: () => 'Someone' }, attachTo: document.body })
      mounted.push(wrapper)
      await flushPromises()
      expect(wrapper.text()).toContain('Legacy documents')
      expect(wrapper.text()).toContain('old.pdf')
    }

    const paths = api.get.mock.calls.map(([path]) => path).filter((path) => path.includes('legacy-documents'))
    expect(paths).toEqual([
      `/api/cases/${CASE_ID}/legacy-documents?limit=25`,
      `/api/policies/${POLICY_ID}/legacy-documents?limit=25`,
      `/api/brokers/${BROKER_ID}/legacy-documents?limit=25`,
    ])
  })
})

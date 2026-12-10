import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Component } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../router'
import { installFakeApi } from '../test/api'
import { deferred, TENANT_ALPHA_ID, TENANT_BETA_ID, viewingTenant } from '../test/cachedApi'
import { sampleMe, seedSession } from '../test/session'
import { BROKER_ID, brokerSearchItem } from './brokers/fixtures'
import BrokerSearchView from './brokers/BrokerSearchView.vue'
import { CASE_A_ID, caseItem } from './cases/fixtures'
import CaseListView from './cases/CaseListView.vue'
import { POLICY_ID, policyItem } from './policies/fixtures'
import PolicyListView from './policies/PolicyListView.vue'
import { TASK_A_ID, taskItem } from './tasks/fixtures'
import TaskListView from './tasks/TaskListView.vue'

interface MainList {
  name: string
  view: Component
  screen: string
  /** The first page, with a row holding the text, and side data holding the count. */
  page: (text: string, count: number) => unknown
  /** The side data as the screen shows it, if the list has any. */
  side?: (count: number) => string
}

const LISTS: MainList[] = [
  { name: 'Cases', view: CaseListView, screen: '/cases', page: (text) => ({ items: [caseItem(CASE_A_ID, 'NB-26-00001', { clientSurname: text })], nextCursor: null }) },
  {
    name: 'Tasks',
    view: TaskListView,
    screen: '/tasks',
    page: (text, count) => ({ items: [taskItem(TASK_A_ID, 'T-26-00001', { clientSurname: text })], nextCursor: null, counts: { mine: count, team: count } }),
    side: (count) => `My tasks (${String(count)})`,
  },
  {
    name: 'Policies',
    view: PolicyListView,
    screen: '/policies',
    page: (text, count) => ({ items: [policyItem(POLICY_ID, 1, { policyOwnerSurname: text })], nextCursor: null, totalCount: count }),
    side: (count) => `${String(count)} policies found`,
  },
  { name: 'Brokers', view: BrokerSearchView, screen: '/brokers', page: (text) => ({ items: [brokerSearchItem({ id: BROKER_ID, displayName: text })], nextCursor: null }) },
]

async function open(list: MainList, answer: unknown): Promise<VueWrapper> {
  installFakeApi((path) => (path.startsWith('/api/lookups/') ? { items: [], nextCursor: null } : answer))
  const router = createAppRouter(createMemoryHistory())
  await router.push(list.screen)
  return mount(list.view, { global: { plugins: [router] }, attachTo: document.body })
}

const loading = '[role="status"][aria-busy="true"]'

describe('main lists reopened (IFALink-qe01)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it.each(LISTS.map((list) => [list.name, list] as const))('MainList_%s_ReopenedShowsItsRowsAndFiguresAtOnceAndIsBusyUntilTheAnswerReplacesThem', async (_name, list) => {
    seedSession(sampleMe({ permissions: ['content.view', 'task.execute', 'task.manage'] }))
    const first = await open(list, list.page('Oldrow', 41))
    await flushPromises()
    expect(first.text()).toContain('Oldrow')
    first.unmount()
    const answer = deferred<unknown>()

    const again = await open(list, answer.promise)

    expect(again.text()).toContain('Oldrow')
    expect(again.find(loading).exists()).toBe(false)
    expect(again.get('table').attributes('aria-busy')).toBe('true')
    if (list.side !== undefined) {
      expect(again.text()).toContain(list.side(41))
    }

    answer.resolve(list.page('Newrow', 42))
    await flushPromises()

    expect(again.text()).toContain('Newrow')
    expect(again.text()).not.toContain('Oldrow')
    expect(again.get('table').attributes('aria-busy')).toBeUndefined()
    if (list.side !== undefined) {
      expect(again.text()).toContain(list.side(42))
    }
    again.unmount()
  })

  it.each(LISTS.map((list) => [list.name, list] as const))('MainList_%s_OpenedInAnotherTenant_ShowsTheLoadingStateAndNothingOfTheFirst', async (_name, list) => {
    seedSession(viewingTenant(TENANT_ALPHA_ID))
    const first = await open(list, list.page('Alpharow', 41))
    await flushPromises()
    expect(first.text()).toContain('Alpharow')
    first.unmount()

    seedSession(viewingTenant(TENANT_BETA_ID))
    const second = await open(list, deferred<unknown>().promise)

    expect(second.find(loading).exists()).toBe(true)
    expect(second.text()).not.toContain('Alpharow')
    expect(second.text()).not.toContain('41')
    second.unmount()
  })
})

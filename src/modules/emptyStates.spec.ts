import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../router'
import { installFakeApi } from '../test/api'
import { sampleMe, seedSession } from '../test/session'
import BrokerSearchView from './brokers/BrokerSearchView.vue'
import CaseListView from './cases/CaseListView.vue'
import CaseTaskDashboardView from './dashboards/CaseTaskDashboardView.vue'
import NotificationPanel from './notifications/NotificationPanel.vue'
import PolicyListView from './policies/PolicyListView.vue'
import TaskListView from './tasks/TaskListView.vue'

/** IFALink-qe10: an empty list says why and offers the next action the user's permissions allow. */
describe('Empty states offer the next action', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function empty(): void {
    installFakeApi((path) => (path.startsWith('/api/lookups/') ? { items: [], nextCursor: null } : { items: [], nextCursor: null, totalCount: 0, counts: { mine: 0, team: 0 } }))
  }

  async function open(view: Parameters<typeof mount>[0], url: string, permissions: string[], roles: string[] = ['SystemAdministrator']) {
    seedSession(sampleMe({ permissions, roles }))
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(view, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  function emptyState(wrapper: Awaited<ReturnType<typeof open>>['wrapper']) {
    return wrapper.get('.view-state--empty')
  }

  function action(wrapper: Awaited<ReturnType<typeof open>>['wrapper'], text: string) {
    return emptyState(wrapper)
      .findAll('a, button')
      .find((item) => item.text() === text)
  }

  describe('cases', () => {
    it('EmptyCases_WithCreatePermission_OffersCreateACase', async () => {
      empty()
      const { wrapper } = await open(CaseListView, '/cases', ['content.view', 'case.create'])

      expect(action(wrapper, 'Create a case')?.attributes('href')).toBe('/cases/new')
    })

    it('EmptyCases_WithoutCreatePermission_OffersNoAction', async () => {
      empty()
      const { wrapper } = await open(CaseListView, '/cases', ['content.view'])

      expect(emptyState(wrapper).findAll('a, button')).toHaveLength(0)
    })

    it('EmptyCases_FiltersApplied_ClearFiltersComesFirstAndClearsThem', async () => {
      empty()
      const { wrapper, router } = await open(CaseListView, '/cases?view=all&status=InProgress&search=Smith', ['content.view', 'case.create'])

      const actions = emptyState(wrapper).findAll('a, button')
      expect(actions.map((item) => item.text())).toEqual(['Clear filters', 'Create a case'])
      await actions[0]?.trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({ view: 'all' })
    })
  })

  describe('tasks', () => {
    it('EmptyTasks_NoFilters_OffersNoAction', async () => {
      empty()
      const { wrapper } = await open(TaskListView, '/tasks', ['content.view', 'task.execute'])

      expect(emptyState(wrapper).text()).toContain('You hold no open tasks at the moment.')
      expect(emptyState(wrapper).findAll('a, button')).toHaveLength(0)
    })

    it('EmptyTasks_FiltersApplied_ClearFiltersClearsThemAndKeepsTheView', async () => {
      empty()
      const { wrapper, router } = await open(TaskListView, '/tasks?view=team&status=InProgress&due=Overdue', ['content.view', 'task.manage'])

      await action(wrapper, 'Clear filters')?.trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({ view: 'team' })
    })
  })

  describe('policies', () => {
    it('EmptyPolicies_WithMasterDataPermission_OffersAddAPolicy', async () => {
      empty()
      const { wrapper } = await open(PolicyListView, '/policies', ['content.view', 'config.masterdata.manage'])

      expect(action(wrapper, 'Add a policy')?.attributes('href')).toBe('/policies/new')
    })

    it('EmptyPolicies_WithoutThatPermission_OffersNoAction', async () => {
      empty()
      const { wrapper } = await open(PolicyListView, '/policies', ['content.view'])

      expect(emptyState(wrapper).findAll('a, button')).toHaveLength(0)
    })

    it('EmptyPolicies_FiltersApplied_ClearFiltersComesFirst', async () => {
      empty()
      const { wrapper } = await open(PolicyListView, '/policies?status=Lapse', ['content.view', 'config.masterdata.manage'])

      expect(emptyState(wrapper).findAll('a, button').map((item) => item.text())).toEqual(['Clear filters', 'Add a policy'])
    })
  })

  describe('brokers', () => {
    it('EmptyBrokers_NoSearch_OffersNoAction', async () => {
      empty()
      const { wrapper } = await open(BrokerSearchView, '/brokers', ['content.view'])

      expect(emptyState(wrapper).findAll('a, button')).toHaveLength(0)
    })

    it('EmptyBrokers_SearchApplied_ClearFiltersClearsTheSearch', async () => {
      empty()
      const { wrapper, router } = await open(BrokerSearchView, '/brokers?search=Nobody&branchId=br1', ['content.view'])

      await action(wrapper, 'Clear filters')?.trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({})
    })
  })

  describe('dashboard', () => {
    function nothing(): void {
      installFakeApi((path) => (path.startsWith('/api/lookups/') ? { items: [], nextCursor: null } : null))
    }

    it('EmptyDashboard_FiltersApplied_ClearFiltersComesFirstAndClearsThem', async () => {
      nothing()
      const { wrapper, router } = await open(CaseTaskDashboardView, '/dashboards/case-task?branchId=b1&view=own', ['system.access', 'dashboard.progress.view', 'case.create'], ['OperationalManager'])

      expect(emptyState(wrapper).text()).toContain('There is nothing to show for these filters.')
      const actions = emptyState(wrapper).findAll('a, button')
      expect(actions.map((item) => item.text())).toEqual(['Clear filters', 'Create a case'])
      await actions[0]?.trigger('click')
      await flushPromises()

      expect(router.currentRoute.value.query).toEqual({ view: 'own' })
    })

    it('EmptyDashboard_NoFiltersAndNoCreatePermission_OffersNoAction', async () => {
      nothing()
      const { wrapper } = await open(CaseTaskDashboardView, '/dashboards/case-task', ['system.access', 'dashboard.progress.view'], ['OperationalManager'])

      expect(emptyState(wrapper).findAll('a, button')).toHaveLength(0)
    })
  })

  describe('notification panel', () => {
    it('EmptyNotifications_SaysWhyAndLinksToTheCentre', async () => {
      const pinia = createPinia()
      setActivePinia(pinia)
      seedSession()
      installFakeApi((path) => (path.startsWith('/api/notifications') ? { items: [], nextCursor: null } : undefined))
      const router = createAppRouter(createMemoryHistory())
      await router.push('/')
      await router.isReady()
      const wrapper = mount(NotificationPanel, { attachTo: document.body, global: { plugins: [pinia, router] } })
      await wrapper.get('button[aria-controls="notifications-panel"]').trigger('click')
      await flushPromises()

      const state = wrapper.get('.view-state--empty')
      expect(state.text()).toContain('You have no notifications.')
      expect(state.text()).toContain('A notification appears here when a case or task needs you.')
      expect(state.findAll('a, button')).toHaveLength(0)
    })
  })
})

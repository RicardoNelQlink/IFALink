import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { USER_A, USER_B, USER_C } from './fixtures'
import UserListView from './UserListView.vue'

describe('UserListView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['admin.users'] }))
  })

  async function open(url = '/admin/users') {
    const router = createAppRouter(createMemoryHistory())
    await router.push(url)
    const wrapper = mount(UserListView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  function names(wrapper: Awaited<ReturnType<typeof open>>['wrapper']): string[] {
    return wrapper.findAll('tbody tr').map((row) => row.get('td a').text())
  }

  it('UserList_Loaded_ReadsFirstPageAndShowsRowsWithStatusPills', async () => {
    const api = installFakeApi(() => ({ items: [USER_A, USER_B, USER_C], nextCursor: null }))

    const { wrapper } = await open()

    expect(api.get).toHaveBeenCalledWith('/api/admin/users?limit=50', { signal: expect.any(AbortSignal) })
    expect(names(wrapper)).toEqual(['Ada Example', 'Ben Example', 'Cleo Example'])
    expect(wrapper.findAll('tbody tr')[1]?.text()).toContain('Operational Manager')
    expect(wrapper.findAll('tbody tr')[2]?.text()).toContain('General Manager, Executive Assistant')
    expect(wrapper.findAll('.status-pill').map((pill) => pill.text())).toEqual(['Active', 'Invited', 'Inactive'])
    expect(wrapper.get('tbody tr a').attributes('href')).toBe(`/admin/users?user=${USER_A.id}`)
    expect(wrapper.find('aside').exists()).toBe(false)
    expect(wrapper.get('a[href="/admin/users/new"]').text()).toBe('Invite user')
  })

  it('UserList_UserChosen_ShowsTheirDetailInAPanelBesideANarrowerList', async () => {
    const api = installFakeApi((path) => (path === `/api/admin/users/${USER_A.id}` ? USER_A : { items: [USER_A, USER_B], nextCursor: null }))

    const { wrapper, router } = await open(`/admin/users?status=Active&user=${USER_A.id}`)

    expect(api.get).toHaveBeenCalledWith(`/api/admin/users/${USER_A.id}`, { signal: expect.any(AbortSignal) })
    expect(wrapper.findAll('thead th').map((cell) => cell.text().replace(/\s*[↕▲▼]$/, ''))).toEqual(['Name', 'Roles', 'Status'])
    expect(wrapper.findAll('tbody tr')[0]?.classes()).toContain('data-table__row--selected')
    expect(wrapper.findAll('tbody tr')[0]?.text()).toContain(USER_A.email)
    const panel = wrapper.get('aside[aria-label="Chosen user"]')
    expect(panel.get('h2').text()).toBe(USER_A.displayName)
    expect(panel.text()).toContain('Role and scope changes take effect on the user\'s next request and are audited.')
    expect(panel.get(`a[href="/admin/users/${USER_A.id}"]`).text()).toBe('Open full page')

    const close = panel.findAll('button').find((button) => button.text() === 'Close')
    await close?.trigger('click')
    await flushPromises()

    expect(router.currentRoute.value.query).toEqual({ status: 'Active' })
    expect(wrapper.find('aside').exists()).toBe(false)
  })

  it('UserList_StatusFilterChosen_ReadsFromApiWithStatusAndKeepsItInRouteQuery', async () => {
    const api = installFakeApi(() => ({ items: [USER_A], nextCursor: null }))
    const { wrapper, router } = await open()

    await wrapper.get('#filter-bar-status').setValue('Active')
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith('/api/admin/users?limit=50&status=Active', { signal: expect.any(AbortSignal) })
    expect(router.currentRoute.value.query['status']).toBe('Active')
  })

  it('UserList_OpenedWithQuery_RestoresFiltersSearchAndSort', async () => {
    const api = installFakeApi(() => ({ items: [USER_A, USER_B, USER_C], nextCursor: null }))

    const { wrapper } = await open('/admin/users?status=Inactive&role=GeneralManager&q=cleo&sort=name&dir=desc')

    expect(api.get).toHaveBeenCalledWith('/api/admin/users?limit=50&status=Inactive', { signal: expect.any(AbortSignal) })
    expect((wrapper.get('#filter-bar-status').element as HTMLSelectElement).value).toBe('Inactive')
    expect((wrapper.get('#filter-bar-role').element as HTMLSelectElement).value).toBe('GeneralManager')
    expect((wrapper.get('input[type="search"]').element as HTMLInputElement).value).toBe('cleo')
    expect(names(wrapper)).toEqual(['Cleo Example'])
    expect(wrapper.findAll('th')[0]?.attributes('aria-sort')).toBe('descending')
  })

  it('UserList_SearchSubmitted_FiltersLoadedUsersByNameOrEmailAndSetsQuery', async () => {
    installFakeApi(() => ({ items: [USER_A, USER_B, USER_C], nextCursor: null }))
    const { wrapper, router } = await open()

    await wrapper.get('input[type="search"]').setValue('BEN.')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(names(wrapper)).toEqual(['Ben Example'])
    expect(router.currentRoute.value.query['q']).toBe('BEN.')
  })

  it('UserList_RoleFilterChosen_ShowsOnlyUsersHoldingTheRole', async () => {
    installFakeApi(() => ({ items: [USER_A, USER_B, USER_C], nextCursor: null }))
    const { wrapper } = await open()

    await wrapper.get('#filter-bar-role').setValue('ExecutiveAssistant')
    await flushPromises()

    expect(names(wrapper)).toEqual(['Cleo Example'])
  })

  it('UserList_NothingMatches_ShowsEmptyStateForFilters', async () => {
    installFakeApi(() => ({ items: [USER_A], nextCursor: null }))
    const { wrapper } = await open('/admin/users?q=zzz')

    expect(wrapper.text()).toContain('No users match these filters.')
  })

  it('UserList_NoUsers_ShowsEmptyStateWithInviteAction', async () => {
    installFakeApi(() => ({ items: [], nextCursor: null }))

    const { wrapper } = await open()

    expect(wrapper.text()).toContain('There are no users yet.')
    expect(wrapper.findAll('a[href="/admin/users/new"]')).toHaveLength(2)
  })

  it('UserList_SortHeaderClicked_SortsAndTogglesDirectionInQuery', async () => {
    installFakeApi(() => ({ items: [USER_A, USER_B, USER_C], nextCursor: null }))
    const { wrapper, router } = await open()
    expect(wrapper.findAll('th')[1]?.attributes('aria-sort')).toBe('ascending')

    await wrapper.findAll('th')[0]?.get('button').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toMatchObject({ sort: 'name', dir: 'asc' })
    expect(wrapper.findAll('th')[0]?.attributes('aria-sort')).toBe('ascending')

    await wrapper.findAll('th')[0]?.get('button').trigger('click')
    await flushPromises()
    expect(names(wrapper)).toEqual(['Cleo Example', 'Ben Example', 'Ada Example'])
    expect(wrapper.findAll('th')[0]?.attributes('aria-sort')).toBe('descending')
  })

  it('UserList_LoadMoreClicked_AppendsNextPageUsingCursor', async () => {
    const api = installFakeApi((path) =>
      path.includes('cursor=next-0001') ? { items: [USER_C], nextCursor: null } : { items: [USER_A], nextCursor: 'next-0001' },
    )
    const { wrapper } = await open()

    await wrapper.get('.data-table__more button').trigger('click')
    await flushPromises()

    expect(api.get).toHaveBeenLastCalledWith('/api/admin/users?limit=50&cursor=next-0001', { signal: expect.any(AbortSignal) })
    expect(names(wrapper)).toEqual(['Ada Example', 'Cleo Example'])
    expect(wrapper.find('.data-table__more').exists()).toBe(false)
  })

  it('UserList_ApiFails_ShowsErrorWithReferenceAndRetryLoads', async () => {
    let fail = true
    installFakeApi(() => {
      if (fail) {
        throw problem(500, '', 'The users could not be read.')
      }
      return { items: [USER_A], nextCursor: null }
    })
    const { wrapper } = await open()
    expect(wrapper.get('[role="alert"]').text()).toContain('The users could not be read.')
    expect(wrapper.text()).toContain('corr-0001')

    fail = false
    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(names(wrapper)).toEqual(['Ada Example'])
  })

  it('UserList_Loading_ShowsLoadingState', async () => {
    installFakeApi(() => new Promise(() => undefined))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/admin/users')

    const wrapper = mount(UserListView, { global: { plugins: [router] } })

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
  })
})

import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { networkRefusal } from '../../../test/realApi'
import { buttonNamed, HISTORY_ENTRY, openAt, openAtThroughClient, PROVIDER_ID, SERVICING_SET, SET_ID, SLA_CASE, SLA_RULE, TEMPLATE_SET, unmountAll } from './fixtures'
import TaskTemplateSetsView from './TaskTemplateSetsView.vue'
import { nextNavigation, preloadRoutes } from '../../../test/router'

const PERMISSIONS = ['config.tasklibrary.manage']
const ADDRESS_CHANGE_ID = '00000000-0000-4000-8000-000000000611'
const TYPED_SET = { ...SERVICING_SET, id: '00000000-0000-4000-8000-000000000612', name: 'Address change', productProviderId: PROVIDER_ID, servicingTypeId: ADDRESS_CHANGE_ID }

function answer(path: string, body?: unknown): unknown {
  if (path.startsWith('/api/lookups/providers')) {
    return { items: [{ id: PROVIDER_ID, code: 'PRV1', name: 'Example Provider' }], nextCursor: null }
  }
  if (path.startsWith('/api/lookups/servicing-types')) {
    return { items: [{ id: ADDRESS_CHANGE_ID, code: 'ADDRESS_CHANGE', name: 'Address change' }], nextCursor: null }
  }
  if (path.startsWith('/api/admin/sla-rules')) {
    return { items: [SLA_RULE, SLA_CASE] }
  }
  if (path.startsWith('/api/admin/task-library/history')) {
    return { items: [{ ...HISTORY_ENTRY, entityType: 'TaskTemplateSet', entityId: SET_ID, action: 'Created', reason: 'New Business workflow' }], nextCursor: null }
  }
  if (path.startsWith('/api/admin/task-template-sets') && body === undefined) {
    return { items: [TEMPLATE_SET, SERVICING_SET, TYPED_SET], nextCursor: null }
  }
  return { ...TEMPLATE_SET, id: SET_ID }
}

function field(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], label: RegExp) {
  const found = wrapper.findAll('label').find((item) => label.test(item.text()))
  return wrapper.get(`#${found?.attributes('for') ?? 'missing'}`)
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/admin/task-templates/${SET_ID}`, '/not-permitted'))

describe('TaskTemplateSetsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('TemplateSets_Loaded_ShowsCaseTypeProviderAndDefaultSets', async () => {
    installFakeApi(answer)

    const { wrapper } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)

    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('New Business')
    expect(rows[0]).toContain('Example Provider')
    expect(rows[1]).toContain('All providers (default)')
    expect(rows[1]).toContain('Servicing case (2 business days)')
    expect(rows[1]).toContain('All servicing types')
    expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/task-templates/${SET_ID}`)
  })

  it('TemplateSets_SlaRulesRefused_StaysOnThePageAndDisablesTheCaseSla', async () => {
    const { wrapper, router } = await openAtThroughClient(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS, (path, _method, body) => {
      if (path.startsWith('/api/admin/sla-rules')) {
        return networkRefusal()
      }
      return answer(path, body)
    })

    expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/task-templates/${SET_ID}`)
    await buttonNamed(wrapper, 'Add template set')?.trigger('click')
    await field(wrapper, /Case type/).setValue('Quotes')
    // The refusal has been handled once the choice is disabled with its message; only then can the page be said to have stayed.
    await vi.waitFor(() => {
      expect(field(wrapper, /Case SLA/).attributes('disabled')).toBeDefined()
    })
    expect(wrapper.text()).toContain('The SLA rules could not be read. You need the SLA rules permission to choose one.')
    expect(router.currentRoute.value.name).not.toBe('not-permitted')
  })

  it('TemplateSets_ThePrimaryReadRefused_ShowsNotPermitted', async () => {
    const { router } = await openAtThroughClient(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS, (path, _method, body) =>
      path.startsWith('/api/admin/task-template-sets') ? networkRefusal() : answer(path, body),
    )

    await vi.waitFor(() => {
      expect(router.currentRoute.value.name).toBe('not-permitted')
    })
  })

  it('TemplateSets_NoSets_ShowsTheEmptyState', async () => {
    installFakeApi((path) => (path.startsWith('/api/admin/task-template-sets') ? { items: [], nextCursor: null } : answer(path)))

    const { wrapper } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)

    expect(wrapper.text()).toContain('There are no task template sets yet.')
  })

  it('TemplateSets_LoadFails_ShowsTheErrorAndRetries', async () => {
    let fail = true
    installFakeApi((path) => {
      if (path.startsWith('/api/admin/task-template-sets') && fail) {
        throw problem(500, 'server.error', 'The list could not be read.')
      }
      return answer(path)
    })
    const { wrapper } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)

    expect(wrapper.get('[role="alert"]').text()).toContain('The list could not be read.')
    fail = false
    await buttonNamed(wrapper, 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.findAll('tbody tr')).toHaveLength(3)
  })

  it('TemplateSets_FilterByCaseType_SendsItToTheApi', async () => {
    const api = installFakeApi(answer)
    const { wrapper } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)

    await wrapper.get('#filter-bar-caseType').setValue('Servicing')
    await flushPromises()

    expect(api.get.mock.calls.some(([path]) => path.includes('caseType=Servicing'))).toBe(true)
  })

  it('TemplateSets_Add_PostsTheSetThenOpensIt', async () => {
    const api = installFakeApi(answer)
    const { wrapper, router } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)

    await buttonNamed(wrapper, 'Add template set')?.trigger('click')
    await field(wrapper, /^Name/).setValue('  Quotes set ')
    await field(wrapper, /Case type/).setValue('Quotes')
    await field(wrapper, /^Reason for the change/).setValue('Quotes need their own tasks')
    const navigated = nextNavigation(router)
    await wrapper.get('form[aria-label="Add a template set"]').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/admin/task-template-sets', {
      name: 'Quotes set',
      caseType: 'Quotes',
      productProviderId: null,
      caseSlaRuleId: null,
      servicingTypeId: null,
      reason: 'Quotes need their own tasks',
    })
    await navigated
    expect(router.currentRoute.value.path).toBe(`/admin/task-templates/${SET_ID}`)
  })

  it('IFALink_kd22_TemplateSets_UnsavedChange_IsReportedUntilCancelledOrAdded', async () => {
    installFakeApi(answer)
    const { wrapper, router } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await buttonNamed(wrapper, 'Add template set')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)
    await field(wrapper, /^Name/).setValue('Quotes set')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, /^Name/).setValue('')
    expect(hasUnsavedChanges()).toBe(false)
    await field(wrapper, /^Name/).setValue('Quotes set')
    await buttonNamed(wrapper, 'Cancel')?.trigger('click')
    expect(hasUnsavedChanges()).toBe(false)

    await buttonNamed(wrapper, 'Add template set')?.trigger('click')
    await field(wrapper, /^Name/).setValue('Quotes set')
    await field(wrapper, /^Reason for the change/).setValue('Quotes need their own tasks')
    const navigated = nextNavigation(router)
    await wrapper.get('form[aria-label="Add a template set"]').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
    await navigated
    expect(router.currentRoute.value.path).toBe(`/admin/task-templates/${SET_ID}`)
  })

  it('TemplateSets_AddRefused_ShowsTheFieldErrorsAndKeepsTheForm', async () => {
    installFakeApi((path, body) => {
      if (body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { name: ['Name is required.'] })
      }
      return answer(path)
    })
    const { wrapper } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)

    await buttonNamed(wrapper, 'Add template set')?.trigger('click')
    await wrapper.get('form[aria-label="Add a template set"]').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Name is required.')
    expect(wrapper.find('form[aria-label="Add a template set"]').exists()).toBe(true)
  })

  it('E02_R16_TemplateSets_AServicingSet_ShowsItsServicingType_AndOnlyAServicingSetOffersOne', async () => {
    installFakeApi(answer)
    const { wrapper } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)

    const typed = wrapper.findAll('tbody tr').map((row) => row.text())[2]
    expect(typed).toContain('Address change')
    expect(typed).toContain('Example Provider')

    await buttonNamed(wrapper, 'Add template set')?.trigger('click')
    await field(wrapper, /Case type/).setValue('Quotes')
    expect(wrapper.findAll('label').some((label) => label.text().startsWith('Servicing type'))).toBe(false)
    await field(wrapper, /Case type/).setValue('Servicing')
    expect(wrapper.findAll('label').some((label) => label.text().startsWith('Servicing type'))).toBe(true)
  })

  it('TemplateSets_ShowChangeHistory_ListsTheLibrarysChangesWithTheirReasons', async () => {
    const api = installFakeApi(answer)
    const { wrapper } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/task-library/history?limit=50')
    const history = wrapper.get('[role="region"][aria-label="Change history of the task template library"]')
    expect(history.text()).toContain('New Business workflow')
    expect(history.text()).toContain('Task Template Set')
    expect(buttonNamed(wrapper, 'Hide change history')?.attributes('aria-expanded')).toBe('true')
  })

  it('TaskTemplateSets_History_NamesATemplateByItsTitleRatherThanItsIdentifier', async () => {
    installFakeApi((path) =>
      path.startsWith('/api/admin/task-library/history')
        ? { items: [{ ...HISTORY_ENTRY, entityType: 'TaskTemplate', entityId: SET_ID, action: 'Created', afterValues: '{"title":"Collect signed forms","sequence":1}' }], nextCursor: null }
        : answer(path),
    )
    const { wrapper } = await openAt(TaskTemplateSetsView, '/admin/task-templates', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    const history = wrapper.get('[role="region"][aria-label="Change history of the task template library"]').text()
    expect(history).toContain('Collect signed forms')
    expect(history).not.toContain(SET_ID.slice(0, 8))
  })
})

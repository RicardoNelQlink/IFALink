import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../api/client'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { networkRefusal } from '../../../test/realApi'
import { buttonNamed, CONFIG_ID, giveDialogReason, HISTORY_ENTRY, openAt, openAtThroughClient, PRODUCT_ID, PROVIDER_CONFIG, PROVIDER_ID, SET_ID, TEMPLATE_SET, unmountAll } from './fixtures'
import ProviderConfigFormView from './ProviderConfigFormView.vue'
import ProviderConfigsView from './ProviderConfigsView.vue'
import { resolveConfig } from './providerConfigs'
import { nextNavigation, preloadRoutes } from '../../../test/router'

const PERMISSIONS = ['config.masterdata.manage']

function answer(path: string, body?: unknown): unknown {
  if (path.startsWith('/api/lookups/providers')) {
    return { items: [{ id: PROVIDER_ID, code: 'PRV1', name: 'Example Provider' }], nextCursor: null }
  }
  if (path.startsWith('/api/lookups/products')) {
    return { items: [{ id: PRODUCT_ID, code: 'PRD1', name: 'Example Product' }], nextCursor: null }
  }
  if (path.startsWith('/api/admin/task-template-sets')) {
    return { items: [{ id: SET_ID, name: TEMPLATE_SET.name, productProviderId: null }], nextCursor: null }
  }
  if (path.startsWith('/api/admin/provider-product-configurations?')) {
    return { items: [PROVIDER_CONFIG], nextCursor: null }
  }
  if (body === undefined && path.startsWith('/api/admin/provider-product-configurations/')) {
    return PROVIDER_CONFIG
  }
  return { ...PROVIDER_CONFIG, captureScreenCode: 'NB-NEW' }
}

function field(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], label: RegExp) {
  const found = wrapper.findAll('label').find((item) => label.test(item.text()))
  return wrapper.get(`#${found?.attributes('for') ?? 'missing'}`)
}

// The screens these tests navigate to, loaded before any test runs (IFALink-2xo).
beforeAll(() => preloadRoutes(`/admin/provider-configurations/${CONFIG_ID}`))

describe('ProviderConfigsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('ProviderConfigs_Loaded_ShowsScreenProviderAndRoutes', async () => {
    installFakeApi(answer)

    const { wrapper } = await openAt(ProviderConfigsView, '/admin/provider-configurations', PERMISSIONS)

    const row = wrapper.get('tbody tr').text()
    expect(row).toContain('NB-STD')
    expect(row).toContain('Example Provider')
    expect(row).toContain('All products (default)')
    expect(row).toContain('By hand')
    expect(wrapper.get('tbody a').attributes('href')).toBe(`/admin/provider-configurations/${CONFIG_ID}`)
  })

  it('K8a_ProviderConfigs_ShowChangeHistory_ListsConfigurationAndCaptureFieldChanges', async () => {
    const api = installFakeApi((path, body) =>
      path.startsWith('/api/admin/provider-configuration/history')
        ? { items: [{ ...HISTORY_ENTRY, entityType: 'ProviderProductConfiguration', entityId: CONFIG_ID, action: 'Created', reason: 'Sanlam New Business screen' }], nextCursor: null }
        : answer(path, body),
    )
    const { wrapper } = await openAt(ProviderConfigsView, '/admin/provider-configurations', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/provider-configuration/history?limit=50')
    expect(wrapper.text()).toContain('Sanlam New Business screen')
  })

  it('ProviderConfigs_Empty_ShowsTheEmptyState', async () => {
    installFakeApi((path, body) => (path.startsWith('/api/admin/provider-product-configurations?') ? { items: [], nextCursor: null } : answer(path, body)))

    const { wrapper } = await openAt(ProviderConfigsView, '/admin/provider-configurations', PERMISSIONS)

    expect(wrapper.text()).toContain('There are no provider configurations yet.')
  })

  it('ProviderConfigs_ResolveWithoutProvider_AsksForOne', async () => {
    installFakeApi(answer)
    const { wrapper } = await openAt(ProviderConfigsView, '/admin/provider-configurations', PERMISSIONS)

    await wrapper.get('form[aria-label="Resolve a configuration"]').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Choose a provider first.')
  })

  it('Resolve_NoActiveConfiguration_ReturnsNull', async () => {
    installFakeApi(() => {
      throw problem(404, 'provider-configuration.not-found', 'There is no active configuration.')
    })

    await expect(resolveConfig({ productProviderId: PROVIDER_ID, productId: '', caseType: 'Quotes' })).resolves.toBeNull()
  })

  it('Resolve_OtherFailure_IsThrown', async () => {
    installFakeApi(() => {
      throw problem(500, 'server.error', 'Failed.')
    })

    await expect(resolveConfig({ productProviderId: PROVIDER_ID, productId: PRODUCT_ID, caseType: 'Quotes' })).rejects.toBeInstanceOf(ApiError)
  })

  it('Resolve_Found_ReadsCaseTypeAndRoutesGivenAsNumbersOrNames', async () => {
    const api = installFakeApi(() => ({ ...PROVIDER_CONFIG, caseType: 2, policyNumberRequiredRoutes: [0, 'Portal'] }))

    const found = await resolveConfig({ productProviderId: PROVIDER_ID, productId: PRODUCT_ID, caseType: 'Servicing' })

    expect(found?.caseType).toBe('Servicing')
    expect(found?.policyNumberRequiredRoutes).toEqual(['Hand', 'Portal'])
    expect(api.get.mock.calls[0]?.[0]).toBe(`/api/provider-configuration/resolve?productProviderId=${PROVIDER_ID}&caseType=Servicing&productId=${PRODUCT_ID}`)
  })
})

describe('ProviderConfigFormView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('ProviderConfigForm_Existing_FixesTheIdentityAndKeepsThePdfLink', async () => {
    const api = installFakeApi(answer)
    const { wrapper } = await openAt(ProviderConfigFormView, `/admin/provider-configurations/${CONFIG_ID}`, PERMISSIONS)

    expect((field(wrapper, /^Case type/).element as HTMLSelectElement).disabled).toBe(true)
    expect(wrapper.text()).toContain('A PDF template is linked')
    await field(wrapper, /Capture screen code/).setValue(' NB-NEW ')
    await field(wrapper, /^Reason for the change/).setValue('  New screen version  ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/provider-product-configurations/${CONFIG_ID}`, {
      productProviderId: PROVIDER_ID,
      productId: null,
      caseType: 'NewBusiness',
      captureScreenCode: 'NB-NEW',
      taskTemplateSetId: SET_ID,
      pdfTemplateId: '00000000-0000-4000-8000-000000000704',
      policyNumberRequiredRoutes: ['Hand'],
      version: 6,
      reason: 'New screen version',
    })
    expect(wrapper.text()).toContain('The configuration was saved.')
  })

  it('ProviderConfigForm_ToggleRoutes_SendsTheChosenRoutesInOrder', async () => {
    const api = installFakeApi(answer)
    const { wrapper } = await openAt(ProviderConfigFormView, `/admin/provider-configurations/${CONFIG_ID}`, PERMISSIONS)

    const boxes = wrapper.findAll('fieldset input[type="checkbox"]')
    await boxes[1]?.setValue(true)
    await boxes[0]?.setValue(false)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.put.mock.calls[0]?.[1]).toMatchObject({ policyNumberRequiredRoutes: ['Portal'] })
  })

  it('ProviderConfigForm_New_PostsAndOpensTheRecord', async () => {
    const api = installFakeApi(answer)
    const { wrapper, router } = await openAt(ProviderConfigFormView, '/admin/provider-configurations/new', PERMISSIONS)

    await field(wrapper, /Capture screen code/).setValue('NB-NEW')
    await field(wrapper, /Task template set/).setValue(SET_ID)
    await field(wrapper, /^Reason for the change/).setValue('First configuration')
    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(
      '/api/admin/provider-product-configurations',
      expect.objectContaining({ productProviderId: null, productId: null, caseType: 'NewBusiness', captureScreenCode: 'NB-NEW', taskTemplateSetId: SET_ID, pdfTemplateId: null, reason: 'First configuration' }),
    )
    await navigated
    expect(router.currentRoute.value.path).toBe(`/admin/provider-configurations/${CONFIG_ID}`)
  })

  it('IFALink_kd22_ProviderConfigForm_Existing_IsUnsavedUntilRevertedOrSaved', async () => {
    installFakeApi(answer)
    const { wrapper } = await openAt(ProviderConfigFormView, `/admin/provider-configurations/${CONFIG_ID}`, PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /Capture screen code/).setValue('NB-NEW')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, /Capture screen code/).setValue(PROVIDER_CONFIG.captureScreenCode)
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /Capture screen code/).setValue('NB-NEW')
    await field(wrapper, /^Reason for the change/).setValue('New screen version')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd22_ProviderConfigForm_New_IsUnsavedOnlyAfterAChange_AndCleanOnceAdded', async () => {
    installFakeApi(answer)
    const { wrapper, router } = await openAt(ProviderConfigFormView, '/admin/provider-configurations/new', PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /Capture screen code/).setValue('NB-NEW')
    expect(hasUnsavedChanges()).toBe(true)
    await field(wrapper, /Capture screen code/).setValue('')
    expect(hasUnsavedChanges()).toBe(false)

    await field(wrapper, /Capture screen code/).setValue('NB-NEW')
    await field(wrapper, /Task template set/).setValue(SET_ID)
    await field(wrapper, /^Reason for the change/).setValue('First configuration')
    const navigated = nextNavigation(router)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
    await navigated
    expect(router.currentRoute.value.path).toBe(`/admin/provider-configurations/${CONFIG_ID}`)
  })

  it('ProviderConfigForm_ActiveExists_ShowsTheConflict', async () => {
    installFakeApi((path, body) => {
      if (body !== undefined) {
        throw problem(409, 'provider-configuration.active-exists', 'Another active configuration already covers this provider, product and case type.')
      }
      return answer(path)
    })
    const { wrapper } = await openAt(ProviderConfigFormView, '/admin/provider-configurations/new', PERMISSIONS)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Another active configuration already covers')
  })

  it('ProviderConfigForm_SetsUnavailable_ExplainsThePermission', async () => {
    const { wrapper, router } = await openAtThroughClient(ProviderConfigFormView, `/admin/provider-configurations/${CONFIG_ID}`, PERMISSIONS, (path, _method, body) => {
      if (path.startsWith('/api/admin/task-template-sets')) {
        return networkRefusal()
      }
      return answer(path, body)
    })

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('You need the task library permission')
    })
    expect(router.currentRoute.value.name).not.toBe('not-permitted')
    expect(wrapper.text()).toContain('Current template set')
  })

  it('ProviderConfigForm_Deactivate_PostsTheVerb', async () => {
    const api = installFakeApi((path, body) => (path.endsWith('/deactivate') ? { ...PROVIDER_CONFIG, isActive: false } : answer(path, body)))
    const { wrapper } = await openAt(ProviderConfigFormView, `/admin/provider-configurations/${CONFIG_ID}`, PERMISSIONS)

    await buttonNamed(wrapper, 'Deactivate')?.trigger('click')
    await giveDialogReason('  Screen withdrawn  ')
    document.querySelectorAll<HTMLButtonElement>('dialog button').forEach((item) => {
      if (item.textContent === 'Deactivate') {
        item.click()
      }
    })
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/provider-product-configurations/${CONFIG_ID}/deactivate`, { reason: 'Screen withdrawn' })
    expect(wrapper.text()).toContain('The configuration was deactivated.')
  })
})

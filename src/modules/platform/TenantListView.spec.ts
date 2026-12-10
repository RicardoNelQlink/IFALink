import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppRouter } from '../../router'
import { installFakeApi, problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { useSessionStore } from '../../stores/session'
import { INVITED, TENANT_A, TENANT_B, TENANT_C } from './fixtures'
import { useIssuedAdministratorLinkStore } from './issuedAdministratorLink'
import TenantListView from './TenantListView.vue'

const mounted: VueWrapper[] = []

async function open(): Promise<VueWrapper> {
  const router = createAppRouter(createMemoryHistory())
  await router.push('/platform')
  const wrapper = mount(TenantListView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  mounted.push(wrapper)
  return wrapper
}

function button(wrapper: VueWrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.attributes('aria-label') === label || item.text() === label)
}

function dialogButton(label: string) {
  return Array.from(document.querySelectorAll('dialog button')).find((item) => item.textContent.trim() === label)
}

async function typeReason(text: string): Promise<void> {
  const area = document.querySelector('dialog textarea')
  if (!(area instanceof HTMLTextAreaElement)) {
    throw new Error('no reason field')
  }
  area.value = text
  area.dispatchEvent(new Event('input'))
  await flushPromises()
}

async function click(element: Element | undefined): Promise<void> {
  if (!(element instanceof HTMLElement)) {
    throw new Error('missing button')
  }
  element.click()
  await flushPromises()
}

describe('TenantListView', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['tenant.manage'] }))
  })

  it('TenantList_Loaded_ShowsEveryTenantWithItsFields', async () => {
    const api = installFakeApi(() => ({ items: [TENANT_A, TENANT_B] }))

    const wrapper = await open()

    expect(api.get).toHaveBeenCalledWith('/api/platform/tenants', { signal: expect.any(AbortSignal) })
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(2)
    expect(rows[0]?.text()).toContain('ALPHA')
    expect(rows[0]?.text()).toContain('Alpha Brokers')
    expect(rows[0]?.text()).toContain('alpha.example.org')
    expect(rows[0]?.text()).toContain('Africa/Johannesburg')
    expect(rows[0]?.get('.tenant-code').text()).toBe('Code ALPHA · Africa/Johannesburg')
    expect(rows[0]?.get('.status-pill').text()).toBe('Active')
    expect(rows[1]?.get('.status-pill').text()).toBe('Suspended')
  })

  it('TenantList_Opened_ShowsTheSuperUserBannerAndTheTenantsTitle', async () => {
    installFakeApi(() => ({ items: [TENANT_A] }))

    const wrapper = await open()

    expect(wrapper.get('h1').text()).toBe('Tenants')
    expect(wrapper.get('.super-user').text()).toContain('Super User')
    expect(wrapper.get('.super-user').text()).toContain('every screen and record you then view inside it is recorded there too')
  })

  it('TenantList_CreateTenant_OpensTheCreateTenantPage', async () => {
    installFakeApi(() => ({ items: [TENANT_A] }))
    const wrapper = await open()

    const create = wrapper.findAll('a').find((link) => link.text() === 'Create tenant')

    expect(create?.attributes('href')).toBe('/platform/tenants/new')
    expect(wrapper.find('aside').exists()).toBe(false)
  })

  it('TenantList_AfterATenantIsCreated_ShowsTheAdministratorsLinkOnce', async () => {
    installFakeApi(() => ({ items: [TENANT_A] }))
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['tenant.manage'] }))
    useIssuedAdministratorLinkStore().set({
      tenantId: TENANT_A.id,
      tenantName: 'Alpha Brokers',
      email: INVITED.email,
      activationLink: INVITED.activationLink,
      expiresAt: INVITED.activationLinkExpiresAt,
    })

    const wrapper = await open()

    expect(wrapper.text()).toContain('First System Administrator of Alpha Brokers')
  })

  it('TenantList_Loading_ShowsLoadingState', async () => {
    installFakeApi(() => new Promise(() => undefined))
    const router = createAppRouter(createMemoryHistory())
    await router.push('/platform')

    const wrapper = mount(TenantListView, { global: { plugins: [router] } })

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  it('TenantList_Failed_ShowsRetryableError', async () => {
    let fail = true
    const api = installFakeApi(() => {
      if (fail) {
        throw problem(500, '', 'The tenants could not be listed.')
      }
      return { items: [TENANT_A] }
    })

    const wrapper = await open()
    expect(wrapper.get('[role="alert"]').text()).toContain('The tenants could not be listed.')
    fail = false
    await button(wrapper, 'Try again')?.trigger('click')
    await flushPromises()

    expect(api.get).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('Alpha Brokers')
  })

  it('TenantList_NoTenants_ShowsEmptyStateWithOnboardAction', async () => {
    installFakeApi(() => ({ items: [] }))

    const wrapper = await open()

    expect(wrapper.text()).toContain('There are no tenants yet.')
    expect(wrapper.findAll('a').some((link) => link.attributes('href') === '/platform/tenants/new')).toBe(true)
  })

  it('E01_R33_TenantList_RowActions_MatchTheTenantStatus', async () => {
    installFakeApi(() => ({ items: [TENANT_A, TENANT_B, TENANT_C] }))

    const wrapper = await open()

    const [active, suspended, deactivated] = wrapper.findAll('tbody tr')
    expect(active?.findAll('button').map((item) => item.text())).toEqual(['View tenant', 'Suspend', 'Deactivate', 'Re-invite administrator'])
    expect(suspended?.findAll('button').map((item) => item.text())).toEqual(['View tenant', 'Deactivate', 'Activate'])
    expect(deactivated?.findAll('button').map((item) => item.text())).toEqual(['Activate'])
    expect(deactivated?.get('.status-pill').text()).toBe('Deactivated')
  })

  it('E01_R33_TenantList_Deactivate_ConfirmsThenPostsAndShowsDeactivated', async () => {
    const api = installFakeApi((path) => (path.endsWith('/deactivate') ? { ...TENANT_A, status: 'Deactivated' } : { items: [TENANT_A] }))
    const wrapper = await open()

    await button(wrapper, 'Deactivate Alpha Brokers')?.trigger('click')
    expect(api.post).not.toHaveBeenCalled()
    expect(document.querySelector('dialog')?.textContent).toContain('Nothing is deleted')
    await click(dialogButton('Deactivate'))
    expect(api.post).not.toHaveBeenCalled()
    await typeReason('  Contract ended  ')
    await click(dialogButton('Deactivate'))

    expect(api.post).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_A.id}/deactivate`, { reason: 'Contract ended' })
    expect(wrapper.get('tbody .status-pill').text()).toBe('Deactivated')
    expect(wrapper.get('[role="status"]').text()).toContain('Alpha Brokers was deactivated')
    expect(wrapper.findAll('tbody button').map((item) => item.text())).toEqual(['Activate'])
  })

  it('E01_AC18_TenantList_ActivateDeactivated_RequiresAReasonAndSendsIt', async () => {
    const api = installFakeApi((path) => (path.endsWith('/activate') ? { ...TENANT_C, status: 'Active' } : { items: [TENANT_C] }))
    const wrapper = await open()

    await button(wrapper, 'Activate Gamma Planners')?.trigger('click')
    await click(dialogButton('Activate'))
    expect(api.post).not.toHaveBeenCalled()
    await typeReason('  Contract renewed  ')
    await click(dialogButton('Activate'))

    expect(api.post).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_C.id}/activate`, { reason: 'Contract renewed' })
    expect(wrapper.get('tbody .status-pill').text()).toBe('Active')
  })

  it('TenantList_Suspend_ConfirmsThenPostsAndShowsSuspended', async () => {
    const api = installFakeApi((path) => (path.endsWith('/suspend') ? { ...TENANT_A, status: 'Suspended' } : { items: [TENANT_A] }))
    const wrapper = await open()

    await button(wrapper, 'Suspend Alpha Brokers')?.trigger('click')
    expect(api.post).not.toHaveBeenCalled()
    await click(dialogButton('Suspend'))
    expect(api.post).not.toHaveBeenCalled()
    await typeReason('Scheduled maintenance')
    await click(dialogButton('Suspend'))

    expect(api.post).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_A.id}/suspend`, { reason: 'Scheduled maintenance' })
    expect(wrapper.get('tbody .status-pill').text()).toBe('Suspended')
    expect(wrapper.get('[role="status"]').text()).toContain('Alpha Brokers was suspended')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('TenantList_ActivateSuspended_RequiresAReasonAndSendsIt', async () => {
    const api = installFakeApi((path) => (path.endsWith('/activate') ? { ...TENANT_B, status: 'Active' } : { items: [TENANT_B] }))
    const wrapper = await open()

    await button(wrapper, 'Activate Beta Advisers')?.trigger('click')
    await click(dialogButton('Activate'))
    expect(api.post).not.toHaveBeenCalled()
    await typeReason('  Contract settled  ')
    await click(dialogButton('Activate'))

    expect(api.post).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_B.id}/activate`, { reason: 'Contract settled' })
    expect(wrapper.get('tbody .status-pill').text()).toBe('Active')
  })

  it('TenantList_ActionRefused_ShowsTheExplanationInsideTheDialog', async () => {
    installFakeApi((path) => {
      if (path.endsWith('/suspend')) {
        throw problem(409, 'tenant.not-active', 'Only an active tenant can be suspended.')
      }
      return { items: [TENANT_A] }
    })
    const wrapper = await open()

    await button(wrapper, 'Suspend Alpha Brokers')?.trigger('click')
    await typeReason('Scheduled maintenance')
    await click(dialogButton('Suspend'))

    expect(document.querySelector('dialog [role="alert"]')?.textContent).toContain('Only an active tenant can be suspended.')
  })

  it('TenantList_ReissueInvitation_ShowsTheLinkOnceAndDismissForgetsIt', async () => {
    const api = installFakeApi((path) => (path.endsWith('/administrator-invitation') ? INVITED : { items: [TENANT_A] }))
    const wrapper = await open()

    await button(wrapper, 'Re-invite administrator: Alpha Brokers')?.trigger('click')
    await typeReason('Link lost')
    await click(dialogButton('Issue new invitation'))

    expect(api.post).toHaveBeenCalledWith(`/api/platform/tenants/${TENANT_A.id}/administrator-invitation`, { reason: 'Link lost' })
    const field = wrapper.get<HTMLInputElement>('#activation-link')
    expect(field.element.value).toBe(INVITED.activationLink)
    expect(wrapper.text()).toContain(INVITED.email)

    await wrapper.findAll('button').find((item) => item.text() === 'Done' && item.element.closest('dialog') !== null)?.trigger('click')
    expect(wrapper.find('#activation-link').exists()).toBe(false)
    expect(useIssuedAdministratorLinkStore().link).toBeNull()
  })

  it('TenantList_ReissueRefused_ShowsReasonErrorAndNoLink', async () => {
    installFakeApi((path) => {
      if (path.endsWith('/administrator-invitation')) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { reason: ['A reason is required.'] })
      }
      return { items: [TENANT_A] }
    })
    const wrapper = await open()

    await button(wrapper, 'Re-invite administrator: Alpha Brokers')?.trigger('click')
    await typeReason('x')
    await click(dialogButton('Issue new invitation'))

    expect(document.querySelector('dialog [role="alert"]')?.textContent).toContain('A reason is required.')
    expect(wrapper.find('#activation-link').exists()).toBe(false)
  })

  it('TenantList_ViewTenant_PostsTheReasonReloadsTheProfileAndOpensTheTenantsFirstScreen', async () => {
    const api = installFakeApi((path) => {
      if (path.startsWith('/api/platform/context/')) {
        return TENANT_A
      }
      if (path === '/api/me') {
        return sampleMe({
          permissions: ['content.view', 'audit.view'],
          isCrossTenant: true,
          crossTenant: { selectionId: 's1', tenantId: TENANT_A.id, tenantCode: 'ALPHA', tenantName: 'Alpha Brokers', expiresAt: '2026-11-05T09:00:00Z' },
        })
      }
      if (path === '/api/platform/me') {
        return { userId: 'p1', permissions: ['tenant.manage'], isPlatformUser: true, landingScreen: 'platform' }
      }
      return { items: [TENANT_A, TENANT_B, TENANT_C] }
    })
    const wrapper = await open()

    await button(wrapper, 'View tenant: Alpha Brokers, read-only')?.trigger('click')
    await typeReason('  Support ticket SUP-1234  ')
    await click(dialogButton('View tenant'))
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/platform/context/${TENANT_A.id}`, { reason: 'Support ticket SUP-1234' })
    expect(useSessionStore().crossTenant?.tenantName).toBe('Alpha Brokers')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('TenantList_ViewTenant_OfferedForActiveAndSuspendedTenantsOnly', async () => {
    installFakeApi(() => ({ items: [TENANT_A, TENANT_B, TENANT_C] }))
    const wrapper = await open()

    expect(button(wrapper, 'View tenant: Alpha Brokers, read-only')).toBeDefined()
    expect(button(wrapper, 'View tenant: Beta Advisers, read-only')).toBeDefined()
    expect(button(wrapper, 'View tenant: Gamma Planners, read-only')).toBeUndefined()
  })

  it('TenantList_ViewTenantWithAShortReason_IsNotSent', async () => {
    const api = installFakeApi(() => ({ items: [TENANT_A] }))
    const wrapper = await open()

    await button(wrapper, 'View tenant: Alpha Brokers, read-only')?.trigger('click')
    await typeReason('Too short')
    await click(dialogButton('View tenant'))

    expect(api.post).not.toHaveBeenCalled()
    expect(document.querySelector('dialog [role="alert"]')?.textContent).toContain('at least 10 characters')
  })

  it('TenantList_ViewTenantRefused_ShowsTheRefusalInTheDialog', async () => {
    installFakeApi((path) => {
      if (path.startsWith('/api/platform/context/')) {
        throw problem(409, 'tenant.deactivated', 'A deactivated tenant cannot be selected.')
      }
      return { items: [TENANT_A] }
    })
    const wrapper = await open()

    await button(wrapper, 'View tenant: Alpha Brokers, read-only')?.trigger('click')
    await typeReason('Support ticket SUP-1234')
    await click(dialogButton('View tenant'))

    expect(document.querySelector('dialog [role="alert"]')?.textContent).toContain('A deactivated tenant cannot be selected.')
    expect(useSessionStore().crossTenant).toBeNull()
  })

  it('ADR0047_EachTenant_LinksToItsCatalogueEntry', async () => {
    installFakeApi(() => ({ items: [TENANT_A] }))
    const wrapper = await open()

    const link = wrapper.findAll('a').find((item) => item.attributes('aria-label') === `Catalogue: ${TENANT_A.name}`)
    expect(link?.attributes('href')).toBe(`/platform/tenants/${TENANT_A.id}/catalogue`)
  })
})

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { problem } from '../../test/api'
import { sampleMe, seedSession } from '../../test/session'
import { BRANCH_ID, installAdminApi, USER_B } from './fixtures'
import { useIssuedLinkStore } from './issuedLink'
import UserCreateView from './UserCreateView.vue'

const TARGET = BRANCH_ID

describe('UserCreateView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['admin.users'] }))
  })

  async function open() {
    const router = createAppRouter(createMemoryHistory())
    await router.push('/admin/users/new')
    const wrapper = mount(UserCreateView, { global: { plugins: [router] }, attachTo: document.body })
    await flushPromises()
    return { wrapper, router }
  }

  async function fill(wrapper: Awaited<ReturnType<typeof open>>['wrapper']): Promise<void> {
    const inputs = wrapper.findAll('input[type="text"], input[type="email"]')
    await inputs[0]?.setValue('Ben')
    await inputs[1]?.setValue('Example')
    await inputs[2]?.setValue('Ben Example')
    await inputs[3]?.setValue('ben.example@example.org')
  }

  async function checkRole(wrapper: Awaited<ReturnType<typeof open>>['wrapper'], label: string): Promise<void> {
    const box = wrapper.findAll('input[type="checkbox"]').find((item) => wrapper.find(`label[for="${item.attributes('id') ?? ''}"]`).text() === label)
    await box?.setValue(true)
  }

  // Runs first: the views of the tests after it are never unmounted, and each registers with the unsaved-changes warning.
  it('IFALink_kd7_UserCreate_UnsavedChange_IsReportedOnceAnythingIsEntered_AndDroppedOnUnmount', async () => {
    installAdminApi(() => ({ ...USER_B, activationLink: 'https://admin.example.test/activate#token-0001', activationLinkExpiresAt: '2026-11-03T08:00:00Z' }))
    const { wrapper } = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await fill(wrapper)
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd7_UserCreate_UnsavedChange_IsClearedOnceTheUserIsCreated', async () => {
    installAdminApi(() => ({ ...USER_B, activationLink: 'https://admin.example.test/activate#token-0001', activationLinkExpiresAt: '2026-11-03T08:00:00Z' }))
    const { wrapper } = await open()
    await fill(wrapper)
    await checkRole(wrapper, 'General User')
    await wrapper.findAll('input[role="combobox"]')[1]?.trigger('focus')
    await flushPromises()
    await wrapper.findAll('[role="option"]')[0]?.trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(hasUnsavedChanges()).toBe(false)
    wrapper.unmount()
  })

  it('UserCreate_Submitted_PostsDetailsRolesAndScopeThenOpensUserWithLinkHeldOnce', async () => {
    const api = installAdminApi(() => ({ ...USER_B, activationLink: 'https://admin.example.test/activate#token-0001', activationLinkExpiresAt: '2026-11-03T08:00:00Z' }))
    const { wrapper, router } = await open()
    await fill(wrapper)
    await checkRole(wrapper, 'General User')
    // The first picker is the staff record (left empty), the second the branch of the data scope.
    await wrapper.findAll('input[role="combobox"]')[1]?.trigger('focus')
    await flushPromises()
    await wrapper.findAll('[role="option"]')[0]?.trigger('click')

    await wrapper.get('form').trigger('submit')
    await flushPromises()
    await vi.dynamicImportSettled()
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/admin/users', {
      email: 'ben.example@example.org',
      firstName: 'Ben',
      surname: 'Example',
      displayName: 'Ben Example',
      roles: ['GeneralUser'],
      scopes: [{ scopeType: 'Branch', scopeTargetId: TARGET }],
      isNational: false,
      staffRecordId: null,
    })
    expect(router.currentRoute.value.path).toBe(`/admin/users/${USER_B.id}`)
    expect(useIssuedLinkStore().link).toEqual({ userId: USER_B.id, activationLink: 'https://admin.example.test/activate#token-0001', expiresAt: '2026-11-03T08:00:00Z' })
    expect(router.currentRoute.value.fullPath).not.toContain('token')
  })

  it('UserCreate_ApiFieldErrors_ShownOnTheFieldsAndSummarised', async () => {
    installAdminApi(() => {
      throw problem(400, 'validation.failed', 'The request is not valid.', {
        email: ['Email must be a valid email address of at most 254 characters.'],
        surname: ['Surname is required.'],
        roles: ['At least one role is required.'],
        scopes: ['A General User takes at most one branch.'],
      })
    })
    const { wrapper } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-email"]').text()).toContain('Email must be a valid email address')
    expect(summary.get('a[href="#field-surname"]').text()).toBe('Surname is required.')
    expect(summary.text()).toContain('At least one role is required.')
    expect(document.activeElement).toBe(summary.element)
    const text = wrapper.text()
    expect(text).toContain('Email must be a valid email address')
    expect(text).toContain('Surname is required.')
    expect(text).toContain('At least one role is required.')
    expect(text).toContain('A General User takes at most one branch.')
    expect(wrapper.findAll('[aria-invalid="true"]').length).toBeGreaterThanOrEqual(2)
  })

  it('UserCreate_EmailInUse_ShownOnEmailField', async () => {
    installAdminApi(() => {
      throw problem(409, 'user.email-in-use', 'Another invited or active user already has this email address.')
    })
    const { wrapper } = await open()
    await fill(wrapper)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const email = wrapper.get('input[type="email"]')
    expect(email.attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('already has this email address')
    expect(wrapper.get('.error-summary a[href="#field-email"]').text()).toContain('already has this email address')
    expect(wrapper.find('.error-summary__message').exists()).toBe(false)
  })

  it('FR01_1a_29d_UserCreate_SendInvitation_WithTheExplanatoryLine', async () => {
    installAdminApi(() => USER_B)
    const { wrapper } = await open()

    const submit = wrapper.get('button[type="submit"]')
    expect(submit.text()).toBe('Send invitation')
    expect(submit.attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).toContain('The user is created as Invited and cannot sign in until they activate.')
    const note = wrapper.get(`#${submit.attributes('aria-describedby') ?? ''}`).text()
    expect(note).toContain('the activation link is shown once for you to pass on; it can be used once and expires')
  })

  it('FR01_1a_29d_UserCreate_EmailInUse_SendInvitationStaysUnavailableUntilTheEmailIsCorrected', async () => {
    const api = installAdminApi(() => {
      throw problem(409, 'user.email-in-use', 'Another invited or active user already has this email address.')
    })
    const { wrapper } = await open()
    await fill(wrapper)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const submit = wrapper.get('button[type="submit"]')
    expect(submit.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Send invitation stays unavailable until the email is corrected.')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(api.post).toHaveBeenCalledTimes(1)

    await wrapper.get('input[type="email"]').setValue('ben.other@example.org')
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.text()).not.toContain('stays unavailable')
  })

  it('UserCreate_EmailInUse_RefusedAsAFieldError_ShowsTheReasonNotTheProblemTitle', async () => {
    installAdminApi(() => {
      throw problem(400, 'user.email-in-use', 'The request is not valid.', { email: ['Another invited or active user already has this email address.'] })
    })
    const { wrapper } = await open()
    await fill(wrapper)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('input[type="email"]').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('.error-summary a[href="#field-email"]').text()).toContain('already has this email address')
    expect(wrapper.text()).not.toContain('The request is not valid.')
  })

  it('UserCreate_RefusedBeyondOwnAccess_ShowsNotPermittedMessageAndStaysOnForm', async () => {
    installAdminApi(() => {
      throw problem(403, 'access.beyond-own', 'You cannot give or change access beyond your own.')
    })
    const { wrapper, router } = await open()
    await fill(wrapper)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('.error-summary').text()).toContain('You are not permitted to do this. You cannot give or change access beyond your own.')
    expect(router.currentRoute.value.path).toBe('/admin/users/new')
  })

  it('E02_C08_UserCreate_OperationalAdministratorWithoutABusinessRole_ShowsTheRuleAtTheStaffRecord', async () => {
    installAdminApi(() => {
      throw problem(400, 'user.business-role', 'The request is not valid.', {
        staffRecordId: ['An Operational Administrator must be linked to an active staff record whose role type is Marketing Assistant or Broker Sales Desk Consultant (E02-C08).'],
      })
    })
    const { wrapper } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('.error-summary a[href="#field-staffRecordId"]').text()).toContain('Marketing Assistant or Broker Sales Desk Consultant')
  })

  it('UserCreate_Submitting_DisablesButtonAndSecondSubmitIsBlockedByIt', async () => {
    installAdminApi(() => new Promise(() => undefined))
    const { wrapper } = await open()

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('button[type="submit"]').text()).toBe('Sending invitation')
  })

  it('UserCreate_NationalOnlyForGeneralManager_SentOnlyWhenRoleHeld', async () => {
    const api = installAdminApi(() => ({ ...USER_B, activationLink: 'link-0001', activationLinkExpiresAt: '2026-11-03T08:00:00Z' }))
    const { wrapper } = await open()
    await fill(wrapper)
    await checkRole(wrapper, 'General Manager')
    const national = wrapper.findAll('input[type="checkbox"]').find((item) => wrapper.find(`label[for="${item.attributes('id') ?? ''}"]`).text() === 'National')
    await national?.setValue(true)

    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('/api/admin/users', expect.objectContaining({ roles: ['GeneralManager'], isNational: true }))
  })

  it('UserCreate_Page_HasBackAndExplainsLinkIsShownOnce', async () => {
    installAdminApi(() => ({}))
    const { wrapper } = await open()

    expect(wrapper.get('h1').text()).toBe('Invite user')
    expect(wrapper.find('.back-button').exists()).toBe(true)
    expect(wrapper.text()).toContain('shown once')
  })
})

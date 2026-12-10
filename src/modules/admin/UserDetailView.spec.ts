import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../composables/unsavedChanges'
import { createAppRouter } from '../../router'
import { problem } from '../../test/api'
import { FAKE_USER_ID, sampleMe, seedSession } from '../../test/session'
import { installAdminApi, sampleUser, USER_A, USER_B, USER_C } from './fixtures'
import { useIssuedLinkStore } from './issuedLink'
import UserDetailView from './UserDetailView.vue'

type Wrapper = VueWrapper

/** Every mounted view, so that no dialog from one test keeps its focus trap into the next. */
const mounted: Wrapper[] = []

async function open(user = USER_A): Promise<{ wrapper: Wrapper; router: ReturnType<typeof createAppRouter> }> {
  const router = createAppRouter(createMemoryHistory())
  await router.push(`/admin/users/${user.id}`)
  const wrapper = mount(UserDetailView, { global: { plugins: [router] }, attachTo: document.body })
  await flushPromises()
  mounted.push(wrapper)
  return { wrapper, router }
}

function button(wrapper: Wrapper, label: string) {
  return wrapper.findAll('button').find((item) => item.text() === label)
}

function checkbox(wrapper: Wrapper, label: string) {
  return wrapper.findAll('input[type="checkbox"]').find((item) => wrapper.find(`label[for="${item.attributes('id') ?? ''}"]`).text() === label)
}

describe('UserDetailView', () => {
  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  beforeEach(() => {
    setActivePinia(createPinia())
    seedSession(sampleMe({ permissions: ['admin.users'] }))
  })

  it('UserDetail_Loaded_ShowsHeaderStatusDetailsRolesAndScope', async () => {
    const api = installAdminApi(() => USER_A)

    const { wrapper } = await open()

    expect(api.get).toHaveBeenCalledWith(`/api/admin/users/${USER_A.id}`, { signal: expect.any(AbortSignal) })
    expect(wrapper.get('h1').text()).toBe('Ada Example')
    expect(wrapper.find('.back-button').exists()).toBe(true)
    expect(wrapper.get('.status-pill').text()).toBe('Active')
    expect(wrapper.text()).toContain('ada.example@example.org')
    expect((checkbox(wrapper, 'General User')?.element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.get('.lookup__chip').text()).toContain('Example Branch')
    expect(wrapper.text()).not.toContain(USER_A.scopes[0]?.scopeTargetId ?? 'missing')
    expect(wrapper.text()).toContain('The user has activated their account.')
  })

  it('UserDetail_NotFound_ShowsErrorStateNotAnotherTenantsData', async () => {
    installAdminApi(() => {
      throw problem(404, 'user.not-found', 'The user was not found.')
    })

    const { wrapper } = await open()

    expect(wrapper.get('[role="alert"]').text()).toContain('does not exist or is outside your scope')
  })

  it('UserDetail_Loading_ShowsLoadingState', async () => {
    installAdminApi(() => new Promise(() => undefined))
    const router = createAppRouter(createMemoryHistory())
    await router.push(`/admin/users/${USER_A.id}`)

    const wrapper = mount(UserDetailView, { global: { plugins: [router] } })

    expect(wrapper.get('[role="status"]').text()).toContain('Loading')
  })

  it('IFALink_kd7_UserDetail_UnsavedChange_IsReportedUntilSavedOrUnmounted', async () => {
    const updated = sampleUser({ displayName: 'Ada E. Example', version: 4 })
    installAdminApi((path, body) => (body === undefined ? USER_A : updated))
    const { wrapper } = await open()
    expect(hasUnsavedChanges()).toBe(false)

    await wrapper.findAll('input[type="text"]')[2]?.setValue('Ada E. Example')
    expect(hasUnsavedChanges()).toBe(true)
    await wrapper.findAll('input[type="text"]')[2]?.setValue(USER_A.displayName)
    expect(hasUnsavedChanges()).toBe(false)

    await wrapper.findAll('input[type="text"]')[2]?.setValue('Ada E. Example')
    await wrapper.findAll('form')[0]?.trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)

    await wrapper.findAll('input[type="text"]')[2]?.setValue('Ada F. Example')
    expect(hasUnsavedChanges()).toBe(true)
    wrapper.unmount()
    mounted.splice(mounted.indexOf(wrapper), 1)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('UserDetail_SaveDetails_PutsVersionAndShowsSuccess', async () => {
    const updated = sampleUser({ displayName: 'Ada E. Example', version: 4 })
    const api = installAdminApi((path, body) => (body === undefined ? USER_A : updated))
    const { wrapper } = await open()

    await wrapper.findAll('input[type="text"]')[2]?.setValue('Ada E. Example')
    await wrapper.findAll('form')[0]?.trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/users/${USER_A.id}`, { version: 3, firstName: 'Ada', surname: 'Example', displayName: 'Ada E. Example', staffRecordId: null })
    expect(wrapper.get('[role="status"]').text()).toContain('Details saved.')
    expect(wrapper.get('h1').text()).toBe('Ada E. Example')
  })

  it('UserDetail_StaleVersion409_AsksToReloadAndReloadRestoresLatest', async () => {
    let latest = USER_A
    const api = installAdminApi((path, body) => {
      if (body !== undefined) {
        throw problem(409, 'concurrency.stale', 'The user was changed since it was read. Reload and try again.')
      }
      return latest
    })
    const { wrapper } = await open()
    await wrapper.findAll('input[type="text"]')[0]?.setValue('Adaline')
    await wrapper.findAll('form')[0]?.trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('changed by someone else')

    latest = sampleUser({ firstName: 'Adele', version: 5 })
    await button(wrapper, 'Reload latest details')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.filter(([path]) => path.startsWith('/api/admin/users'))).toHaveLength(2)
    expect((wrapper.findAll('input[type="text"]')[0]?.element as HTMLInputElement).value).toBe('Adele')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('UserDetail_DetailsFieldErrors_ShownOnFields', async () => {
    installAdminApi((path, body) => {
      if (body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { firstName: ['First name is required.'] })
      }
      return USER_A
    })
    const { wrapper } = await open()

    await wrapper.findAll('form')[0]?.trigger('submit')
    await flushPromises()

    expect(wrapper.findAll('input[type="text"]')[0]?.attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('First name is required.')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a[href="#field-firstName"]').text()).toBe('First name is required.')
    expect(document.activeElement).toBe(summary.element)
  })

  it('UserDetail_SaveRoles_SendsRolesWithScopeAndShowsSuccess', async () => {
    const updated = sampleUser({ roles: ['GeneralUser', 'OperationalManager'], version: 4 })
    const api = installAdminApi((path, body) => (body === undefined ? USER_A : updated))
    const { wrapper } = await open()

    await checkbox(wrapper, 'Operational Manager')?.setValue(true)
    await button(wrapper, 'Save roles')?.trigger('click')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/users/${USER_A.id}/roles`, {
      roles: ['OperationalManager', 'GeneralUser'],
      scopes: [{ scopeType: 'Branch', scopeTargetId: USER_A.scopes[0]?.scopeTargetId }],
      isNational: false,
    })
    expect(wrapper.get('[role="status"]').text()).toContain('Roles saved.')
  })

  it('UserDetail_RolesBreakCardinality_ShowsApiMessageAgainstScope', async () => {
    installAdminApi((path, body) => {
      if (body !== undefined) {
        throw problem(400, 'scope.cardinality', 'The request is not valid.', { scopes: ['A General User takes at most 1 branch scope.'] })
      }
      return USER_A
    })
    const { wrapper } = await open()

    await button(wrapper, 'Save roles')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('A General User takes at most 1 branch scope.')
  })

  it('E02_C08_UserDetail_LinkedStaffRecord_IsShownAndSentBackWithTheDetails', async () => {
    const api = installAdminApi((path, body) => (body === undefined ? USER_B : USER_B))
    const { wrapper } = await open(USER_B)

    expect(wrapper.text()).toContain('Staff record (business role)')
    expect(wrapper.text()).toContain('Ben Example')
    await wrapper.findAll('form')[0]?.trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/users/${USER_B.id}`, {
      version: USER_B.version,
      firstName: 'Ben',
      surname: 'Example',
      displayName: 'Ben Example',
      staffRecordId: USER_B.staffRecordId,
    })
  })

  it('E02_C08_UserDetail_RolesRefusedForTheBusinessRole_ShowsTheRuleAtTheStaffRecord', async () => {
    installAdminApi((path, body) => {
      if (body !== undefined) {
        throw problem(400, 'user.business-role', 'The request is not valid.', {
          staffRecordId: ['An Operational Administrator must be linked to an active staff record whose role type is Marketing Assistant or Broker Sales Desk Consultant (E02-C08).'],
        })
      }
      return USER_A
    })
    const { wrapper } = await open()

    await checkbox(wrapper, 'Operational Administrator')?.setValue(true)
    await button(wrapper, 'Save roles')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Marketing Assistant or Broker Sales Desk Consultant (E02-C08)')
    expect(wrapper.get('.error-summary a[href="#field-staffRecordId"]').text()).toContain('(E02-C08)')
  })

  it('UserDetail_RolesRefused403_ShowsNotPermittedAndKeepsPage', async () => {
    installAdminApi((path, body) => {
      if (body !== undefined) {
        throw problem(403, 'access.beyond-own', 'You cannot give or change access beyond your own.')
      }
      return USER_A
    })
    const { wrapper } = await open()

    await button(wrapper, 'Save roles')?.trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="alert"]').text()).toContain('You are not permitted to do this. You cannot give or change access beyond your own.')
    expect(wrapper.get('h1').text()).toBe('Ada Example')
  })

  it('UserDetail_SaveScope_PutsScopesAndFlag', async () => {
    const api = installAdminApi((path, body) => (body === undefined ? USER_A : sampleUser({ scopes: [], version: 4 })))
    const { wrapper } = await open()

    await wrapper.get('[aria-label="Remove Example Branch"]').trigger('click')
    await button(wrapper, 'Save scope')?.trigger('click')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith(`/api/admin/users/${USER_A.id}/scopes`, { scopes: [], isNational: false })
    expect(wrapper.get('[role="status"]').text()).toContain('Data scope saved.')
  })

  it('UserDetail_OwnRecord_RolesAndScopeCannotBeChanged', async () => {
    seedSession(sampleMe({ userId: USER_A.id, permissions: ['admin.users'] }))
    installAdminApi(() => USER_A)

    const { wrapper } = await open()

    expect(wrapper.text()).toContain('You cannot change your own roles or data scope.')
    expect(button(wrapper, 'Save roles')).toBeUndefined()
    expect(button(wrapper, 'Save scope')).toBeUndefined()
    expect(checkbox(wrapper, 'General User')?.attributes('disabled')).toBeDefined()
  })

  it('UserDetail_InvitedUser_ShowsInvitationExpiryAndResendShowsNewLinkOnce', async () => {
    const api = installAdminApi((path, body) => {
      if (path.endsWith('/invitations')) {
        return { ...USER_B, activationLink: 'https://admin.example.test/activate#token-0002', activationLinkExpiresAt: '2026-11-10T08:00:00Z' }
      }
      return body === undefined ? USER_B : {}
    })
    const { wrapper } = await open(USER_B)
    expect(wrapper.text()).toContain('The activation link expires on')

    await button(wrapper, 'Resend invitation')?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/users/${USER_B.id}/invitations`)
    expect((wrapper.get('#activation-link').element as HTMLInputElement).value).toBe('https://admin.example.test/activate#token-0002')
    expect(wrapper.text()).toContain('The previous link no longer works.')
  })

  it('UserDetail_RevokeInvitation_AsksThenDeletesAndReloads', async () => {
    let revoked = false
    const api = installAdminApi((path) => {
      if (path.endsWith('/invitations/current')) {
        revoked = true
        return undefined
      }
      return revoked ? { ...USER_B, invitation: null } : USER_B
    })
    const { wrapper } = await open(USER_B)

    await button(wrapper, 'Revoke invitation')?.trigger('click')
    expect(wrapper.get('dialog').text()).toContain('Revoke the activation link?')
    expect(api.delete).not.toHaveBeenCalled()
    await wrapper.findAll('dialog button')[1]?.trigger('click')
    await flushPromises()

    expect(api.delete).toHaveBeenCalledWith(`/api/admin/users/${USER_B.id}/invitations/current`)
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(wrapper.text()).toContain('There is no usable activation link.')
    expect(wrapper.get('[role="status"]').text()).toContain('revoked')
    expect(button(wrapper, 'Revoke invitation')).toBeUndefined()
  })

  it('UserDetail_RevokeWithNoOpenInvitation409_ShowsMessageInsideDialog', async () => {
    installAdminApi((path) => {
      if (path.endsWith('/invitations/current')) {
        throw problem(409, 'invitation.none-open', 'The user has no open activation link to revoke.')
      }
      return USER_B
    })
    const { wrapper } = await open(USER_B)

    await button(wrapper, 'Revoke invitation')?.trigger('click')
    await wrapper.findAll('dialog button')[1]?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog [role="alert"]').text()).toContain('no open activation link')
  })

  it('UserDetail_Deactivate_RequiresAReasonThenPostsItTrimmedAndShowsInactive', async () => {
    const api = installAdminApi((path) => (path.endsWith('/deactivate') ? sampleUser({ status: 'Inactive', version: 4 }) : USER_A))
    const { wrapper } = await open()

    await button(wrapper, 'Deactivate')?.trigger('click')
    expect(wrapper.get('dialog').text()).toContain('Deactivate this user?')
    const confirm = wrapper.findAll('dialog button')[1]
    expect(wrapper.get('textarea').attributes('maxlength')).toBe('1000')
    expect(confirm?.attributes('disabled')).toBeDefined()
    await wrapper.get('textarea').setValue('   ')
    expect(confirm?.attributes('disabled')).toBeDefined()
    await wrapper.get('textarea').setValue('  Left the firm  ')
    await confirm?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/users/${USER_A.id}/deactivate`, { reason: 'Left the firm' })
    expect(wrapper.get('.status-pill').text()).toBe('Inactive')
    expect(wrapper.find('dialog').exists()).toBe(false)
    expect(button(wrapper, 'Reactivate')).toBeDefined()
    expect(button(wrapper, 'Deactivate')).toBeUndefined()
  })

  it('UserDetail_DeactivateReasonRefused400_ShowsTheReasonErrorInDialog', async () => {
    installAdminApi((path) => {
      if (path.endsWith('/deactivate')) {
        throw problem(400, 'validation.failed', 'The request is invalid.', { reason: ['The reason must be at most 1000 characters.'] })
      }
      return USER_A
    })
    const { wrapper } = await open()

    await button(wrapper, 'Deactivate')?.trigger('click')
    await wrapper.get('textarea').setValue('Left the firm')
    await wrapper.findAll('dialog button')[1]?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog [role="alert"]').text()).toContain('The reason must be at most 1000 characters.')
    expect(wrapper.get('.status-pill').text()).toBe('Active')
  })

  it('UserDetail_DeactivateLastSystemAdministrator409_ShowsReasonInDialog', async () => {
    installAdminApi((path) => {
      if (path.endsWith('/deactivate')) {
        throw problem(409, 'user.last-system-administrator', 'The organisation must keep at least one active System Administrator.')
      }
      return USER_A
    })
    const { wrapper } = await open()

    await button(wrapper, 'Deactivate')?.trigger('click')
    await wrapper.get('textarea').setValue('Left the firm')
    await wrapper.findAll('dialog button')[1]?.trigger('click')
    await flushPromises()

    expect(wrapper.get('dialog [role="alert"]').text()).toContain('at least one active System Administrator')
    expect(wrapper.get('.status-pill').text()).toBe('Active')
  })

  it('UserDetail_DeactivateCancelled_PostsNothing', async () => {
    const api = installAdminApi(() => USER_A)
    const { wrapper } = await open()

    await button(wrapper, 'Deactivate')?.trigger('click')
    await wrapper.findAll('dialog button')[0]?.trigger('click')

    expect(api.post).not.toHaveBeenCalled()
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('UserDetail_Reactivate_PostsAndShowsNewLink', async () => {
    const api = installAdminApi((path) =>
      path.endsWith('/reactivate')
        ? { ...USER_C, status: 'Invited', invitation: { state: 'Pending', expiresAt: '2026-11-03T08:00:00Z' }, activationLink: 'https://admin.example.test/activate#token-0003', activationLinkExpiresAt: '2026-11-03T08:00:00Z' }
        : USER_C,
    )
    const { wrapper } = await open(USER_C)

    await button(wrapper, 'Reactivate')?.trigger('click')
    await flushPromises()
    expect(api.post).not.toHaveBeenCalled()
    const confirm = wrapper.findAll('dialog button').find((item) => item.text() === 'Reactivate')
    await confirm?.trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith(`/api/admin/users/${USER_C.id}/reactivate`)
    expect(wrapper.get('.status-pill').text()).toBe('Invited')
    expect((wrapper.get('#activation-link').element as HTMLInputElement).value).toContain('token-0003')
    expect(wrapper.get('dialog h2').text()).toBe(`Invitation sent to ${USER_C.displayName}`)
  })

  it('FR01_1g_29g_Reactivate_AsksForConfirmationNamingTheUserAndTheirRoles_CancelSendsNothing', async () => {
    const api = installAdminApi(() => USER_C)
    const { wrapper } = await open(USER_C)

    await button(wrapper, 'Reactivate')?.trigger('click')
    await flushPromises()

    const dialog = wrapper.get('dialog')
    expect(dialog.get('h2').text()).toBe(`Reactivate ${USER_C.displayName}?`)
    expect(dialog.text()).toContain('invited again on the same record')
    expect(dialog.text()).toContain('recorded in the audit trail')
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Cancel')?.trigger('click')
    await flushPromises()

    expect(api.post).not.toHaveBeenCalled()
    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('FR01_1g_Reactivate_Refused_ShowsTheReasonInsideTheDialog', async () => {
    installAdminApi((path) => {
      if (path.endsWith('/reactivate')) {
        throw problem(403, 'permission.not-granted', 'Not permitted.')
      }
      return USER_C
    })
    const { wrapper } = await open(USER_C)

    await button(wrapper, 'Reactivate')?.trigger('click')
    await flushPromises()
    await wrapper.findAll('dialog button').find((item) => item.text() === 'Reactivate')?.trigger('click')
    await flushPromises()

    expect(wrapper.find('dialog [role="alert"]').exists()).toBe(true)
  })

  it('UserDetail_LinkIssuedAtCreation_IsShownThenForgottenOnLeaving', async () => {
    installAdminApi(() => USER_B)
    useIssuedLinkStore().set({ userId: USER_B.id, activationLink: 'https://admin.example.test/activate#token-0004', expiresAt: '2026-11-03T08:00:00Z' })

    const { wrapper } = await open(USER_B)
    expect((wrapper.get('#activation-link').element as HTMLInputElement).value).toContain('token-0004')

    wrapper.unmount()
    expect(useIssuedLinkStore().link).toBeNull()
  })

  it('UserDetail_LinkIssuedForAnotherUser_IsNotShown', async () => {
    installAdminApi(() => USER_A)
    useIssuedLinkStore().set({ userId: USER_B.id, activationLink: 'link-0005', expiresAt: '2026-11-03T08:00:00Z' })

    const { wrapper } = await open()

    expect(wrapper.find('#activation-link').exists()).toBe(false)
  })

  it('UserDetail_WithoutAdminUsersPermission_HidesEveryAction', async () => {
    seedSession(sampleMe({ userId: FAKE_USER_ID, permissions: ['audit.view'] }))
    installAdminApi(() => USER_B)

    const { wrapper } = await open(USER_B)

    for (const label of ['Deactivate', 'Reactivate', 'Save details', 'Save roles', 'Save scope', 'Resend invitation', 'Revoke invitation']) {
      expect(button(wrapper, label)).toBeUndefined()
    }
    expect(wrapper.findAll('input[type="text"]').every((input) => input.attributes('disabled') !== undefined)).toBe(true)
  })
})

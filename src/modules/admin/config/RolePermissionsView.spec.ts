import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, CARDINALITY, CASE_ASSIGNMENT_RULES, giveDialogReason, HISTORY_ENTRY, MATRIX, openAt, unmountAll } from './fixtures'
import RolePermissionsView from './RolePermissionsView.vue'

const PERMISSIONS = ['admin.permissions', 'admin.roles', 'audit.view']

function serve(onPut?: (path: string, body: unknown) => unknown) {
  return installFakeApi((path, body) => {
    if (path === '/api/admin/role-permissions') {
      return body === undefined ? { items: MATRIX } : onPut?.(path, body)
    }
    if (path === '/api/admin/role-cardinality') {
      return body === undefined ? { items: CARDINALITY } : onPut?.(path, body)
    }
    if (path === '/api/admin/case-assignment-rules') {
      return body === undefined ? { items: CASE_ASSIGNMENT_RULES } : onPut?.(path, body)
    }
    throw problem(404, 'not-found', 'Not found.')
  })
}

describe('RolePermissionsView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('RolePermissions_Loaded_ShowsRolesAcrossAndCodesGroupedByArea', async () => {
    serve()

    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    const header = wrapper.findAll('thead th').find((cell) => cell.text().includes('System Administrator'))
    expect(header?.get('abbr').text()).toBe('SA')
    expect(wrapper.get('.legend').text()).toContain('OM Operational Manager')
    expect(wrapper.findAll('tbody th[scope="colgroup"]').map((cell) => cell.text())).toEqual(['Administration', 'Audit'])
    const box = wrapper.get('input[aria-label="admin.users for System Administrator"]').element as HTMLInputElement
    expect(box.checked).toBe(true)
    expect(wrapper.text()).toContain('Administration Manager only')
    expect(wrapper.get('a[href="/admin/audit?entityType=RolePermissionEntry"]').text()).toBe('audit viewer')
    expect(wrapper.text()).toContain('Saving asks for the reason for the changes')
  })

  it('BRS17_Notifications_LockedCells_AreDisabledWithTheirReason_AndCannotBeChanged', async () => {
    const locked = [
      { id: '00000000-0000-4000-8000-000000000105', systemRole: 'SystemAdministrator', permissionCode: 'config.notifications.manage', granted: true, qualifier: null, version: 6, lockedReason: 'The System Administrator always keeps this permission.' },
      { id: '00000000-0000-4000-8000-000000000106', systemRole: 'OperationalManager', permissionCode: 'config.notifications.manage', granted: false, qualifier: null, version: 7, lockedReason: 'Held by the System Administrator only; it cannot be granted to another role.' },
    ]
    installFakeApi((path, body) => {
      if (path === '/api/admin/role-permissions' && body === undefined) {
        return { items: [{ ...MATRIX[0], lockedReason: 'The System Administrator always keeps this permission.' }, ...MATRIX.slice(1), ...locked] }
      }
      if (path === '/api/admin/role-cardinality') {
        return { items: CARDINALITY }
      }
      throw problem(404, 'not-found', 'Not found.')
    })
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    const kept = wrapper.get('input[aria-label="config.notifications.manage for System Administrator"]')
    const refused = wrapper.get('input[aria-label="config.notifications.manage for Operational Manager"]')
    const existing = wrapper.get('input[aria-label="admin.users for System Administrator"]')
    for (const box of [kept, refused, existing]) {
      expect(box.attributes('disabled')).toBeDefined()
      expect(document.getElementById(box.attributes('aria-describedby') ?? 'missing')?.textContent).toContain('Locked')
    }
    expect(document.getElementById(refused.attributes('aria-describedby') ?? 'missing')?.textContent).toContain('Held by the System Administrator only')
    // An unlocked cell stays editable.
    expect(wrapper.get('input[aria-label="admin.users for Operational Manager"]').attributes('disabled')).toBeUndefined()

    await refused.trigger('change')
    expect((refused.element as HTMLInputElement).checked).toBe(false)
    expect(wrapper.get('.matrix-status').text()).toBe('No unsaved changes.')
    expect(wrapper.text()).toContain('which no other role may hold. Locked cells cannot be changed.')
  })

  it('RolePermissions_ToggleTwice_ReturnsToNoPendingChanges', async () => {
    serve()
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)
    const box = wrapper.get('input[aria-label="admin.users for Operational Manager"]')

    await box.setValue(true)
    expect(wrapper.get('.matrix-status').text()).toBe('1 unsaved change.')
    expect(wrapper.get('.unsaved').text()).toContain('Operational Manager: admin.users switched on.')
    expect(wrapper.get('.unsaved').text()).toContain('Saving changes what every Operational Manager can do from their next request.')
    expect(box.element.closest('tr')?.classList.contains('matrix__row--changed')).toBe(true)
    expect(buttonNamed(wrapper, 'Save 1 change')?.attributes('disabled')).toBeUndefined()
    await box.setValue(false)

    expect(wrapper.get('.matrix-status').text()).toBe('No unsaved changes.')
    expect(wrapper.find('.unsaved').exists()).toBe(false)
    expect(buttonNamed(wrapper, 'Save changes')?.attributes('disabled')).toBeDefined()
  })

  it('RolePermissions_SaveAfterConfirming_SendsEveryPendingChangeWithItsVersion', async () => {
    const api = serve((_path, body) => ({ items: MATRIX.map((cell) => (cell.id === MATRIX[2]?.id ? { ...cell, granted: true, version: 5 } : cell)), received: body }))
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    await wrapper.get('input[aria-label="admin.users for Operational Manager"]').setValue(true)
    await wrapper.get('input[aria-label="admin.users for System Administrator"]').setValue(false)
    await buttonNamed(wrapper, 'Save 2 changes')?.trigger('click')
    expect(document.body.textContent).toContain('2 cells change')
    await giveDialogReason('  Branch managers administer users  ')
    ;[...document.querySelectorAll('button')].find((item) => item.textContent === 'Save changes' && item.closest('dialog') !== null)?.click()
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith('/api/admin/role-permissions', {
      changes: [
        { systemRole: 'OperationalManager', permissionCode: 'admin.users', granted: true, version: 4 },
        { systemRole: 'SystemAdministrator', permissionCode: 'admin.users', granted: false, version: 2 },
      ],
      reason: 'Branch managers administer users',
    })
    expect(wrapper.text()).toContain('The role permissions were saved.')
    expect(wrapper.get('.matrix-status').text()).toContain('No unsaved changes.')
  })

  it('RolePermissions_StaleVersion_ShowsReloadAndKeepsTheMatrix', async () => {
    serve(() => {
      throw problem(409, 'concurrency.stale', 'The role permissions were changed since they were read. Reload and try again.')
    })
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    await wrapper.get('input[aria-label="admin.users for Operational Manager"]').setValue(true)
    await buttonNamed(wrapper, 'Save 1 change')?.trigger('click')
    await giveDialogReason('Review')
    ;[...document.querySelectorAll('button')].find((item) => item.textContent === 'Save changes' && item.closest('dialog') !== null)?.click()
    await flushPromises()

    expect(wrapper.text()).toContain('was changed by someone else')
    expect(buttonNamed(wrapper, 'Reload latest details')).toBeDefined()
  })

  it('RolePermissions_BeyondOwnPermissions_ShowsTheRefusalFromTheApi', async () => {
    serve(() => {
      throw problem(403, 'access.beyond-own', 'You cannot grant or change permissions beyond your own.')
    })
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    await wrapper.get('input[aria-label="admin.users for Operational Manager"]').setValue(true)
    await buttonNamed(wrapper, 'Save 1 change')?.trigger('click')
    await giveDialogReason('Review')
    ;[...document.querySelectorAll('button')].find((item) => item.textContent === 'Save changes' && item.closest('dialog') !== null)?.click()
    await flushPromises()

    expect(wrapper.text()).toContain('You are not permitted to do this. You cannot grant or change permissions beyond your own.')
  })

  it('RolePermissions_SaveWithoutAReason_KeepsTheConfirmButtonDisabled', async () => {
    const api = serve(() => ({ items: MATRIX }))
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    await wrapper.get('input[aria-label="admin.users for Operational Manager"]').setValue(true)
    await buttonNamed(wrapper, 'Save 1 change')?.trigger('click')
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((item) => item.textContent === 'Save changes')
    confirm?.click()
    await flushPromises()

    expect(document.querySelector('dialog label')?.textContent).toBe('Reason for the change (required)')
    expect(confirm?.disabled).toBe(true)
    expect(api.put).not.toHaveBeenCalled()
  })

  it('RolePermissions_SearchPermissions_ShowsOnlyTheMatchingCodes', async () => {
    serve()
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    await wrapper.get('#permission-search').setValue('audit')

    expect(wrapper.findAll('tbody th[scope="colgroup"]').map((cell) => cell.text())).toEqual(['Audit'])
    await wrapper.get('#permission-search').setValue('nothing-like-this')
    expect(wrapper.text()).toContain('No permission contains "nothing-like-this".')
  })

  it('RolePermissions_ShowChangeHistory_ListsChangesWithTheCellNameActorAndReason', async () => {
    const api = installFakeApi((path) => {
      if (path === '/api/admin/role-permissions') {
        return { items: MATRIX }
      }
      if (path === '/api/admin/role-cardinality') {
        return { items: CARDINALITY }
      }
      if (path.startsWith('/api/admin/role-permissions/history')) {
        return { items: [{ ...HISTORY_ENTRY, entityId: MATRIX[0]?.id ?? null }], nextCursor: null }
      }
      throw problem(404, 'not-found', 'Not found.')
    })
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)
    expect(api.get.mock.calls.map(([path]) => path).filter((path) => path.includes('/history'))).toEqual([])

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/role-permissions/history?limit=50')
    const row = wrapper.findAll('tbody tr').map((item) => item.text()).find((text) => text.includes('Grant for audit support'))
    expect(row).toContain('Nomsa Dlamini')
    expect(row).toContain(`${MATRIX[0]?.permissionCode ?? ''} for`)
  })

  it('RolePermissions_CardinalityEdited_SendsOnlyTheChangedRulesWithTheReason', async () => {
    const api = serve(() => ({ items: CARDINALITY }))
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    await wrapper.get('input[aria-label="Maximum for Operational Manager in Branch"]').setValue('4')
    await buttonNamed(wrapper, 'Save rules')?.trigger('click')
    expect(document.body.textContent).toContain('1 rule changes, all or none.')
    await giveDialogReason('  Four branches during the merger  ')
    ;[...document.querySelectorAll('button')].find((item) => item.textContent === 'Save rules' && item.closest('dialog') !== null)?.click()
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith('/api/admin/role-cardinality', {
      changes: [{ systemRole: 'OperationalManager', scopeType: 'Branch', allowed: true, minimum: 0, maximum: 4, version: 6 }],
      reason: 'Four branches during the merger',
    })
    expect(wrapper.text()).toContain('The role cardinality rules were saved.')
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('RolePermissions_ARefusedReason_KeepsTheDialogOpen_WithTheRefusalAndTheReasonAsTyped', async () => {
    serve(() => {
      throw problem(400, 'validation.failed', 'The request is not valid.', { reason: ['The reason must be at most 1000 characters.'] })
    })
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    await wrapper.get('input[aria-label="admin.users for Operational Manager"]').setValue(true)
    await buttonNamed(wrapper, 'Save 1 change')?.trigger('click')
    await giveDialogReason('Review of the access model')
    ;[...document.querySelectorAll('button')].find((item) => item.textContent === 'Save changes' && item.closest('dialog') !== null)?.click()
    await flushPromises()

    const dialog = document.querySelector('dialog')
    expect(dialog).not.toBeNull()
    expect(dialog?.querySelector('[role="alert"]')?.textContent).toContain('The reason must be at most 1000 characters.')
    expect(dialog?.querySelector('textarea')?.value).toBe('Review of the access model')
  })

  it('RolePermissions_AMinimumThatIsNotAWholeNumber_IsMarked_ListedOnSave_AndNeverSentAsZero', async () => {
    const api = serve(() => ({ items: CARDINALITY }))
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)
    const minimum = wrapper.get('input[aria-label="Minimum for Operational Manager in Branch"]')

    await minimum.setValue('')
    await wrapper.get('input[aria-label="Maximum for Operational Manager in Branch"]').setValue('4')
    await buttonNamed(wrapper, 'Save rules')?.trigger('click')
    await flushPromises()

    expect(minimum.attributes('aria-invalid')).toBe('true')
    const summary = wrapper.get('.error-summary')
    expect(summary.get('a').text()).toBe('Minimum for Operational Manager in Branch: enter a whole number, 0 or more.')
    expect(summary.get('a').attributes('href')).toBe(`#${minimum.attributes('id') ?? 'missing'}`)
    expect(document.querySelector('dialog')).toBeNull()
    expect(api.put).not.toHaveBeenCalled()

    // Put right, the save goes ahead with the number given.
    await minimum.setValue('1')
    await buttonNamed(wrapper, 'Save rules')?.trigger('click')
    expect(document.body.textContent).toContain('1 rule changes, all or none.')
  })

  it('IFALink_kd22_RolePermissions_UnsavedChange_IsReportedUntilRevertedOrSaved', async () => {
    serve(() => ({ items: MATRIX.map((item) => ({ ...item })) }))
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    const cell = wrapper.get('input[aria-label="admin.users for Operational Manager"]')
    await cell.setValue(true)
    expect(hasUnsavedChanges()).toBe(true)
    await cell.setValue(false)
    expect(hasUnsavedChanges()).toBe(false)

    const maximum = wrapper.get('input[aria-label="Maximum for Operational Manager in Branch"]')
    await maximum.setValue('4')
    expect(hasUnsavedChanges()).toBe(true)
    await maximum.setValue('2')
    expect(hasUnsavedChanges()).toBe(false)

    await cell.setValue(true)
    await buttonNamed(wrapper, 'Save 1 change')?.trigger('click')
    await giveDialogReason('Branch managers administer users')
    ;[...document.querySelectorAll('button')].find((item) => item.textContent === 'Save changes' && item.closest('dialog') !== null)?.click()
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd22_RolePermissions_AUserWhoCannotEditEither_IsNeverUnsaved', async () => {
    serve()
    await openAt(RolePermissionsView, '/admin/role-permissions', ['audit.view'])
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('RolePermissions_CardinalitySaveWithoutAReason_KeepsTheConfirmButtonDisabled', async () => {
    const api = serve(() => ({ items: CARDINALITY }))
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    await wrapper.get('input[aria-label="Maximum for Operational Manager in Branch"]').setValue('4')
    await buttonNamed(wrapper, 'Save rules')?.trigger('click')
    const confirm = [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((item) => item.textContent === 'Save rules')
    confirm?.click()
    await flushPromises()

    expect(document.querySelector('dialog label')?.textContent).toBe('Reason for the change (required)')
    expect(confirm?.disabled).toBe(true)
    expect(api.put).not.toHaveBeenCalled()
  })

  it('RolePermissions_ShowCardinalityChangeHistory_NamesTheRoleAndScopeType', async () => {
    const api = installFakeApi((path) => {
      if (path === '/api/admin/role-permissions') {
        return { items: MATRIX }
      }
      if (path === '/api/admin/role-cardinality') {
        return { items: CARDINALITY }
      }
      if (path.startsWith('/api/admin/role-cardinality/history')) {
        return { items: [{ ...HISTORY_ENTRY, entityType: 'RoleCardinality', entityId: CARDINALITY[1]?.id ?? null, reason: 'Merger complete' }], nextCursor: null }
      }
      throw problem(404, 'not-found', 'Not found.')
    })
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)
    const section = wrapper.findAll('section').find((item) => item.find('h2').text() === 'Role cardinality change history')

    await section?.findAll('button').find((item) => item.text() === 'Show change history')?.trigger('click')
    await flushPromises()

    expect(api.get.mock.calls.map(([path]) => path)).toContain('/api/admin/role-cardinality/history?limit=50')
    expect(api.get.mock.calls.map(([path]) => path).filter((path) => path.startsWith('/api/admin/role-permissions/history'))).toEqual([])
    const table = wrapper.get('[role="region"][aria-label="Change history of the role cardinality"]')
    expect(table.text()).toContain('Merger complete')
    expect(table.text()).toContain('Operational Manager in Branch')
  })

  it('RolePermissions_LoadFails_ShowsTheErrorWithCorrelationAndRetry', async () => {
    installFakeApi(() => {
      throw problem(500, 'server.error', 'The role permissions could not be read.')
    })

    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', PERMISSIONS)

    expect(wrapper.text()).toContain('The role permissions could not be read.')
    expect(wrapper.text()).toContain('corr-0001')
  })

  it('RolePermissions_AdminRolesOnly_ShowsAndReadsTheCardinalityButNotTheMatrix', async () => {
    const api = serve()
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', ['admin.roles'])

    expect(wrapper.find('#cardinality-heading').exists()).toBe(true)
    // The case assignment rules sit below role cardinality, under admin.roles too (28 November 2026).
    expect(wrapper.find('#assignment-rules-heading').exists()).toBe(true)
    expect(wrapper.find('#matrix-heading').exists()).toBe(false)
    const paths = api.get.mock.calls.map(([path]) => path)
    expect(paths).toContain('/api/admin/role-cardinality')
    expect(paths).toContain('/api/admin/case-assignment-rules')
    expect(paths).not.toContain('/api/admin/role-permissions')
  })

  it('RolePermissions_AdminPermissionsOnly_ShowsAndReadsTheMatrixButNotTheCardinality', async () => {
    const api = serve()
    const { wrapper } = await openAt(RolePermissionsView, '/admin/role-permissions', ['admin.permissions'])

    expect(wrapper.find('#matrix-heading').exists()).toBe(true)
    expect(wrapper.find('#cardinality-heading').exists()).toBe(false)
    expect(wrapper.find('#assignment-rules-heading').exists()).toBe(false)
    const paths = api.get.mock.calls.map(([path]) => path)
    expect(paths).toContain('/api/admin/role-permissions')
    expect(paths).not.toContain('/api/admin/role-cardinality')
    expect(paths).not.toContain('/api/admin/case-assignment-rules')
    expect(paths).not.toContain('/api/admin/role-cardinality/history?limit=50')
  })
})

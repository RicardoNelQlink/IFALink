import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, HISTORY_ENTRY, openAt, unmountAll } from './fixtures'
import { changedPreferences, draftOf, type NotificationPreference, type NotificationPreferences } from './notificationPreferences'
import NotificationPreferencesView from './NotificationPreferencesView.vue'
import { ADMINISTRATION_PERMISSIONS } from '../../../router/navigation'

const PERMISSIONS = ['config.notifications.manage']
const ROUTE = '/api/admin/notification-preferences'
const PREFERENCE_ID = '00000000-0000-4000-8000-000000000a01'

const CASE_ASSIGNED: NotificationPreference = {
  type: 'CaseAssigned',
  name: 'Case assigned',
  description: 'A case is assigned to the recipient.',
  mandatory: true,
  mandatoryReason: 'the user a case or task is assigned or reassigned to is always notified.',
  enabled: true,
  version: null,
  id: null,
}
const SLA_BREACHED: NotificationPreference = {
  type: 'SlaBreached',
  name: 'SLA breached',
  description: 'A task breaches its SLA.',
  mandatory: true,
  mandatoryReason: 'an SLA breach always notifies the assigned user and escalates to the Operational Manager.',
  enabled: true,
  version: null,
  id: null,
}
const FORM_READ: NotificationPreference = {
  type: 'ApplicationFormRead',
  name: 'Application form read',
  description: 'The application form the recipient uploaded has been read.',
  mandatory: false,
  mandatoryReason: null,
  enabled: true,
  // Every optional type has its row from onboarding, so it always has a version.
  version: 2,
  id: '00000000-0000-4000-8000-000000000a02',
}
const INFECTED: NotificationPreference = {
  type: 'UploadInfected',
  name: 'Upload refused by the malware scan',
  description: 'A file the recipient uploaded was found to contain malware.',
  mandatory: false,
  mandatoryReason: null,
  enabled: false,
  version: 12,
  id: PREFERENCE_ID,
}

const PREFERENCES: NotificationPreferences = { items: [CASE_ASSIGNED, SLA_BREACHED, FORM_READ, INFECTED] }

type Wrapper = Awaited<ReturnType<typeof openAt>>['wrapper']

function switchNamed(wrapper: Wrapper, name: string) {
  const label = wrapper.findAll('[id$="-name"]').find((item) => item.text() === name)
  const found = wrapper.find(`[role="switch"][aria-labelledby="${label?.attributes('id') ?? 'missing'}"]`)
  if (!found.exists()) {
    throw new Error(`No switch named ${name}`)
  }
  return found
}

async function giveReason(wrapper: Wrapper, reason: string): Promise<void> {
  await wrapper.get('form[aria-label="Notification preferences"] textarea').setValue(reason)
}

async function submit(wrapper: Wrapper): Promise<void> {
  await wrapper.get('form[aria-label="Notification preferences"]').trigger('submit')
  await flushPromises()
}

describe('NotificationPreferencesView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('BRS17_Notifications_Loading_ShowsTheLoadingState', async () => {
    installFakeApi(() => new Promise(() => undefined))

    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
  })

  it('BRS17_Notifications_LoadFailed_ShowsTheErrorWithARetry', async () => {
    let calls = 0
    installFakeApi(() => {
      calls += 1
      if (calls === 1) {
        throw problem(500, 'server.error', 'The preferences could not be loaded.')
      }
      return PREFERENCES
    })
    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    expect(wrapper.text()).toContain('The preferences could not be loaded.')
    await buttonNamed(wrapper, 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Application form read')
  })

  it('BRS17_Notifications_NoTypes_ShowsTheEmptyState', async () => {
    installFakeApi(() => ({ items: [] }))

    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    expect(wrapper.text()).toContain('No notification types are available.')
    expect(wrapper.find('[role="switch"]').exists()).toBe(false)
  })

  it('BRS17_Notifications_Loaded_ShowsMandatoryTypesOnAndLockedWithTheirReason_AndOptionalTypesAsSwitches', async () => {
    installFakeApi(() => PREFERENCES)

    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    const mandatory = switchNamed(wrapper, 'Case assigned')
    expect(mandatory.attributes('aria-checked')).toBe('true')
    expect(mandatory.attributes('disabled')).toBeDefined()
    expect(switchNamed(wrapper, 'SLA breached').attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('Mandatory: the user a case or task is assigned or reassigned to is always notified.')
    expect(wrapper.text()).toContain('Always on')
    expect(switchNamed(wrapper, 'Application form read').attributes('aria-checked')).toBe('true')
    expect(switchNamed(wrapper, 'Application form read').attributes('disabled')).toBeUndefined()
    expect(switchNamed(wrapper, 'Upload refused by the malware scan').attributes('aria-checked')).toBe('false')
    // Each switch is described by the type's description.
    const described = switchNamed(wrapper, 'Application form read').attributes('aria-describedby') ?? ''
    expect(document.getElementById(described.split(' ')[0] ?? '')?.textContent).toContain('has been read')
  })

  it('BRS17_Notifications_AMandatorySwitch_CannotBeTurnedOff', async () => {
    const fake = installFakeApi(() => PREFERENCES)
    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    await switchNamed(wrapper, 'Case assigned').trigger('click')
    await giveReason(wrapper, 'Try to switch it off')
    await submit(wrapper)

    expect(switchNamed(wrapper, 'Case assigned').attributes('aria-checked')).toBe('true')
    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('The notification preferences were not changed.')
  })

  it('BRS17_Notifications_SwitchingTypes_SendsOnlyTheChangedOptionalTypesWithTheirVersionsAndTheReason', async () => {
    const saved: NotificationPreferences = { items: [CASE_ASSIGNED, SLA_BREACHED, { ...FORM_READ, enabled: false, version: 3 }, { ...INFECTED, enabled: true, version: 13 }] }
    const fake = installFakeApi((path, body) => (path === ROUTE && body !== undefined ? saved : PREFERENCES))
    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    await switchNamed(wrapper, 'Application form read').trigger('click')
    await switchNamed(wrapper, 'Upload refused by the malware scan').trigger('click')
    expect(wrapper.text()).toContain('2 notification types are changed.')
    expect(hasUnsavedChanges()).toBe(true)
    await giveReason(wrapper, '  Capture team prefers the case list  ')
    await submit(wrapper)

    expect(fake.put).toHaveBeenCalledWith(ROUTE, {
      preferences: [
        { type: 'ApplicationFormRead', enabled: false, version: 2 },
        { type: 'UploadInfected', enabled: true, version: 12 },
      ],
      reason: 'Capture team prefers the case list',
    })
    expect(wrapper.text()).toContain('They apply to notifications generated from now on.')
    expect(switchNamed(wrapper, 'Application form read').attributes('aria-checked')).toBe('false')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('BRS17_Notifications_AChangeWithoutAReason_IsNotSent', async () => {
    const fake = installFakeApi(() => PREFERENCES)
    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    await switchNamed(wrapper, 'Application form read').trigger('click')
    await submit(wrapper)

    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('A reason for the change is required.')
  })

  it('BRS17_Notifications_AStaleVersion_ShowsTheRefusalAndOffersAReload', async () => {
    installFakeApi((path, body) => {
      if (path === ROUTE && body !== undefined) {
        throw problem(409, 'concurrency.stale', 'The notification preferences were changed since they were read.')
      }
      return PREFERENCES
    })
    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    await switchNamed(wrapper, 'Upload refused by the malware scan').trigger('click')
    await giveReason(wrapper, 'Back on')
    await submit(wrapper)

    expect(wrapper.text()).toContain('This notification preference was changed by someone else since you opened it.')
    expect(buttonNamed(wrapper, 'Reload latest details')).toBeDefined()
  })

  it('BRS17_Notifications_DiscardChanges_ReturnsTheSwitchesToTheSavedPreferences', async () => {
    installFakeApi(() => PREFERENCES)
    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    await switchNamed(wrapper, 'Application form read').trigger('click')
    await buttonNamed(wrapper, 'Discard changes')?.trigger('click')

    expect(switchNamed(wrapper, 'Application form read').attributes('aria-checked')).toBe('true')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('BRS17_Notifications_ChangeHistory_NamesTheTypeOfEachChange', async () => {
    const fake = installFakeApi((path) =>
      path.startsWith(`${ROUTE}/history`)
        ? { items: [{ ...HISTORY_ENTRY, entityType: 'NotificationPreference', entityId: PREFERENCE_ID, beforeValues: '{"enabled":true}', afterValues: '{"enabled":false}', reason: 'Too many messages' }], nextCursor: null }
        : PREFERENCES,
    )
    const { wrapper } = await openAt(NotificationPreferencesView, '/admin/notifications', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.map(([path]) => path)).toContain(`${ROUTE}/history?limit=50`)
    const history = wrapper.get('[role="region"][aria-label="Change history of the notification preferences"]')
    expect(history.text()).toContain('Too many messages')
    expect(history.text()).toContain('Upload refused by the malware scan')
  })

  it('BRS17_Notifications_ChangedPreferences_LeaveOutMandatoryAndUnchangedTypes', () => {
    const draft = { ...draftOf(PREFERENCES.items), CaseAssigned: false, ApplicationFormRead: false }

    expect(draftOf(PREFERENCES.items)).toEqual({ CaseAssigned: true, SlaBreached: true, ApplicationFormRead: true, UploadInfected: false })
    expect(changedPreferences(PREFERENCES.items, draft)).toEqual([{ type: 'ApplicationFormRead', enabled: false, version: 2 }])
  })

  it('BRS17_Notifications_ThePermission_OpensTheAdministrationMenu', () => {
    expect(ADMINISTRATION_PERMISSIONS).toContain('config.notifications.manage')
  })
})

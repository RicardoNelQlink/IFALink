import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { RETAINED_INDEFINITELY, type AutomaticDeletionSetting } from './automaticDeletion'
import { openAt, unmountAll } from './fixtures'
import RetentionView from './RetentionView.vue'

const PERMISSIONS = ['config.retention.manage']
const ROUTE = '/api/admin/retention/automatic-deletion'

const OFF: AutomaticDeletionSetting = { enabled: false, isDefault: true, version: null, retainedIndefinitely: true, retention: RETAINED_INDEFINITELY }
const ON: AutomaticDeletionSetting = { enabled: true, isDefault: false, version: 3, retainedIndefinitely: false, retention: null }

const DOCUMENTS = {
  defaultPeriodYears: 7,
  minimumPeriodYears: 1,
  maximumPeriodYears: 100,
  anchors: [],
  documentTypes: [{ documentTypeId: '00000000-0000-4000-8000-000000000901', code: 'APPLICATION', name: 'Application form', isActive: true, periodYears: 7, isDefault: true, version: null }],
  automaticDeletionEnabled: false,
}
const RECORDS = {
  periodYears: 7,
  endActions: ['Anonymise', 'Delete'],
  recordTypes: [{ recordType: 'Case', endAction: 'Anonymise', anchor: 'CaseClosed', isDefault: true, version: null }],
  automaticDeletionEnabled: false,
}
const FOLDER = { pattern: '{branch}', isDefault: true, version: null, tokens: ['{branch}'] }

function api(setting: unknown, overrides: (path: string, body?: unknown) => unknown = () => undefined) {
  return installFakeApi((path, body) => {
    const custom = overrides(path, body)
    if (custom !== undefined) {
      return custom
    }
    switch (path) {
      case ROUTE:
        return setting
      case '/api/admin/retention':
        return DOCUMENTS
      case '/api/admin/retention/record-types':
        return RECORDS
      default:
        return FOLDER
    }
  })
}

type Wrapper = Awaited<ReturnType<typeof openAt>>['wrapper']

function section(wrapper: Wrapper) {
  return wrapper.get('section[aria-labelledby="automatic-deletion-heading"]')
}

function switchOf(wrapper: Wrapper) {
  return section(wrapper).get('[role="switch"]')
}

async function giveReason(wrapper: Wrapper, reason: string): Promise<void> {
  await wrapper.get('form[aria-label="Automatic deletion at the end of retention"] textarea').setValue(reason)
}

async function submit(wrapper: Wrapper): Promise<void> {
  await wrapper.get('form[aria-label="Automatic deletion at the end of retention"]').trigger('submit')
  await flushPromises()
}

function dialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('dialog')
}

function dialogButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((item) => item.textContent.trim() === label)
}

describe('AutomaticDeletionSection', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('FR08_4_Off_ShowsTheLabelledSwitchOff_AndRetainedIndefinitelyWhereverTheEndOfRetentionIsShown', async () => {
    api(OFF)

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    const control = switchOf(wrapper)
    expect(control.attributes('aria-checked')).toBe('false')
    const label = wrapper.get(`label[for="${control.attributes('id') ?? 'missing'}"]`)
    expect(label.text()).toBe('Automatic deletion at the end of retention')
    expect(section(wrapper).text()).toContain('Off')
    // Figma frames 42b and 42d.
    expect(section(wrapper).text()).toContain('Off: nothing is deleted or anonymised at the end of a retention period.')
    expect(wrapper.get('[data-testid="document-retention-end"]').text()).toBe('At the end of the period: nothing is deleted or anonymised while automatic deletion is off.')
    expect(wrapper.get('[data-testid="record-retention-end"]').text()).toContain(RETAINED_INDEFINITELY)
    // The periods stay editable while it is off.
    const period = wrapper.get('form[aria-label="Document retention periods"] input[type="number"]')
    expect(period.attributes('disabled')).toBeUndefined()
  })

  it('FR08_4_On_ShowsTheSwitchOn_AndNoRetainedIndefinitelyText', async () => {
    api(ON, (path) => {
      if (path === '/api/admin/retention') {
        return { ...DOCUMENTS, automaticDeletionEnabled: true }
      }
      return path === '/api/admin/retention/record-types' ? { ...RECORDS, automaticDeletionEnabled: true } : undefined
    })

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(switchOf(wrapper).attributes('aria-checked')).toBe('true')
    expect(section(wrapper).text()).toContain('On')
    expect(wrapper.find('[data-testid="document-retention-end"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="record-retention-end"]').exists()).toBe(false)
  })

  it('FR08_4_Loading_ShowsTheLoadingState', async () => {
    api(new Promise(() => undefined))

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(section(wrapper).find('[aria-busy="true"]').exists()).toBe(true)
  })

  it('FR08_4_LoadFails_ShowsAnErrorWithRetry', async () => {
    const fake = api(OFF, (path, body) => {
      if (path === ROUTE && body === undefined) {
        throw problem(500, 'server.error', 'The setting could not be loaded.')
      }
      return undefined
    })

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(section(wrapper).text()).toContain('The setting could not be loaded.')
    const before = fake.get.mock.calls.filter(([path]) => path === ROUTE).length
    await section(wrapper).findAll('button').find((item) => item.text() === 'Try again' || item.text() === 'Retry')?.trigger('click')
    await flushPromises()
    expect(fake.get.mock.calls.filter(([path]) => path === ROUTE).length).toBe(before + 1)
  })

  it('FR08_4_AResponseWithoutTheSetting_ShowsTheEmptyState', async () => {
    api({})

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(section(wrapper).text()).toContain('The automatic deletion setting is not available.')
    expect(section(wrapper).find('[role="switch"]').exists()).toBe(false)
  })

  it('FR08_4_Enabling_NeedsAReason_ThenAConfirmationSayingWhatTheNightlyRunWillDo_ThenSendsTheVersionAndReason', async () => {
    const fake = api(OFF, (path, body) => (path === ROUTE && body !== undefined ? ON : undefined))
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await switchOf(wrapper).trigger('click')
    expect(switchOf(wrapper).attributes('aria-checked')).toBe('true')
    expect(hasUnsavedChanges()).toBe(true)
    await submit(wrapper)

    expect(section(wrapper).text()).toContain('A reason for the change is required.')
    expect(dialog()).toBeNull()
    expect(fake.put).not.toHaveBeenCalled()

    await giveReason(wrapper, '  Retention policy approved by the board  ')
    await submit(wrapper)

    const warning = dialog()?.textContent ?? ''
    expect(warning).toContain('Every record and document already past its retention period will be deleted or anonymised by the next nightly run')
    expect(warning).toContain('This includes migrated history.')
    expect(warning).toContain('It cannot be undone.')
    expect(warning).toContain('Items under a legal hold are kept.')
    expect(fake.put).not.toHaveBeenCalled()
    dialogButton('Turn on automatic deletion')?.click()
    await flushPromises()

    expect(fake.put).toHaveBeenCalledWith(ROUTE, { enabled: true, version: null, reason: 'Retention policy approved by the board' })
    expect(dialog()).toBeNull()
    expect(section(wrapper).text()).toContain('Automatic deletion is on.')
    expect(wrapper.find('[data-testid="document-retention-end"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="record-retention-end"]').exists()).toBe(false)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('FR08_4_CancellingTheConfirmation_SendsNothing', async () => {
    const fake = api(OFF)
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await switchOf(wrapper).trigger('click')
    await giveReason(wrapper, 'Retention policy approved')
    await submit(wrapper)
    dialogButton('Cancel')?.click()
    await flushPromises()

    expect(dialog()).toBeNull()
    expect(fake.put).not.toHaveBeenCalled()
  })

  it('FR08_4_Disabling_NeedsAReason_AndIsSentWithoutAConfirmation', async () => {
    const fake = api(ON, (path, body) => (path === ROUTE && body !== undefined ? { ...OFF, isDefault: false, version: 4 } : undefined))
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await switchOf(wrapper).trigger('click')
    await giveReason(wrapper, 'Paused pending legal review')
    await submit(wrapper)

    expect(dialog()).toBeNull()
    expect(fake.put).toHaveBeenCalledWith(ROUTE, { enabled: false, version: 3, reason: 'Paused pending legal review' })
    expect(switchOf(wrapper).attributes('aria-checked')).toBe('false')
    expect(wrapper.get('[data-testid="document-retention-end"]').text()).toBe('At the end of the period: nothing is deleted or anonymised while automatic deletion is off.')
  })

  it('FR08_4_AStaleVersion_ShowsTheRefusal', async () => {
    api(ON, (path, body) => {
      if (path === ROUTE && body !== undefined) {
        throw problem(409, 'concurrency.stale', 'The automatic deletion setting was changed since it was read.')
      }
      return undefined
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await switchOf(wrapper).trigger('click')
    await giveReason(wrapper, 'Paused')
    await submit(wrapper)

    expect(section(wrapper).text()).toContain('This automatic deletion setting was changed by someone else since you opened it.')
    expect(switchOf(wrapper).attributes('aria-checked')).toBe('false')
  })

  it('FR08_4_NothingChanged_SendsNothing', async () => {
    const fake = api(OFF)
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await submit(wrapper)

    expect(fake.put).not.toHaveBeenCalled()
    expect(section(wrapper).text()).toContain('Automatic deletion was not changed.')
  })
})

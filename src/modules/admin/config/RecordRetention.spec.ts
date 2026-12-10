import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, HISTORY_ENTRY, openAt, unmountAll } from './fixtures'
import type { RecordRetentionSettings } from './recordRetention'
import RetentionView from './RetentionView.vue'

const PERMISSIONS = ['config.retention.manage']
const RECORD_TYPES = '/api/admin/retention/record-types'

const SETTINGS: RecordRetentionSettings = {
  periodYears: 7,
  endActions: ['Anonymise', 'Delete'],
  recordTypes: [
    { recordType: 'Client', endAction: 'Anonymise', anchor: 'PolicyTerminatedOrCaseClosedWithoutPolicy', isDefault: true, version: null },
    { recordType: 'Policy', endAction: 'Anonymise', anchor: 'PolicyTerminatedOrCaseClosedWithoutPolicy', isDefault: true, version: null },
    { recordType: 'Case', endAction: 'Anonymise', anchor: 'CaseClosed', isDefault: false, version: 3 },
    { recordType: 'BrokerRelationship', endAction: 'Anonymise', anchor: 'LastActiveContractTerminated', isDefault: false, version: 2 },
  ],
}

const FOLDER = { pattern: '{branch}', isDefault: true, version: null, tokens: ['{branch}'] }
const DOCUMENTS = { defaultPeriodYears: 7, minimumPeriodYears: 1, maximumPeriodYears: 30, anchors: [], documentTypes: [] }

function api(overrides: (path: string, body?: unknown) => unknown = () => undefined) {
  return installFakeApi((path, body) => {
    const custom = overrides(path, body)
    if (custom !== undefined) {
      return custom
    }
    if (path === RECORD_TYPES) {
      return SETTINGS
    }
    return path === '/api/admin/retention' ? DOCUMENTS : FOLDER
  })
}

function selectFor(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], recordType: string): HTMLSelectElement {
  const label = wrapper.findAll('label').find((item) => item.text().startsWith('End action for ' + recordType))
  return document.getElementById(label?.attributes('for') ?? 'missing') as HTMLSelectElement
}

async function choose(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], recordType: string, value: string): Promise<void> {
  const element = selectFor(wrapper, recordType)
  element.value = value
  element.dispatchEvent(new Event('change'))
  await flushPromises()
}

async function submit(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper']): Promise<void> {
  await wrapper.get('form[aria-label="Record retention end actions"]').trigger('submit')
  await flushPromises()
}

async function giveReason(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], reason: string): Promise<void> {
  await wrapper.get('form[aria-label="Record retention end actions"] textarea').setValue(reason)
}

describe('RecordRetentionSection', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('RecordRetention_Loaded_ShowsTheFourRecordTypesAndNoTaskRow', async () => {
    api()

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    const table = wrapper.get('table[aria-label="End actions by record type"], [aria-label="End actions by record type"]')
    const rows = table.findAll('tbody tr').map((row) => row.text())
    expect(rows).toHaveLength(4)
    expect(rows[0]).toContain('Client')
    expect(rows[0]).toContain('Default')
    expect(rows[2]).toContain('Case (its tasks follow the case)')
    expect(rows[3]).toContain('Broker relationship information')
    expect(rows.join(' ')).not.toMatch(/\bTask\b(?! )/)
    expect(selectFor(wrapper, 'Client').value).toBe('Anonymise')
  })

  it('RecordRetention_Loading_ShowsTheLoadingState', async () => {
    installFakeApi((path) => (path === RECORD_TYPES ? new Promise(() => undefined) : path === '/api/admin/retention' ? DOCUMENTS : FOLDER))

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(wrapper.get('section[aria-labelledby="record-retention-heading"]').find('[aria-busy="true"]').exists()).toBe(true)
  })

  it('RecordRetention_LoadFails_ShowsAnErrorWithRetry', async () => {
    const fake = api((path) => {
      if (path === RECORD_TYPES) {
        throw problem(500, 'server.error', 'The end actions could not be loaded.')
      }
      return undefined
    })

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)
    const section = wrapper.get('section[aria-labelledby="record-retention-heading"]')

    expect(section.text()).toContain('The end actions could not be loaded.')
    const before = fake.get.mock.calls.filter(([path]) => path === RECORD_TYPES).length
    await (section.findAll('button').find((item) => item.text() === 'Try again' || item.text() === 'Retry'))?.trigger('click')
    await flushPromises()
    expect(fake.get.mock.calls.filter(([path]) => path === RECORD_TYPES).length).toBe(before + 1)
  })

  it('RecordRetention_NoRecordTypes_ShowsTheEmptyStateWithoutSave', async () => {
    api((path) => (path === RECORD_TYPES ? { ...SETTINGS, recordTypes: [] } : undefined))

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(wrapper.text()).toContain('There are no record types to configure.')
    expect(buttonNamed(wrapper, 'Save end actions')).toBeUndefined()
  })

  it('RecordRetention_Save_SendsOnlyTheChangedTypesWithVersionsAndReason', async () => {
    const fake = api((path, body) => (path === RECORD_TYPES && body !== undefined ? { ...SETTINGS, recordTypes: SETTINGS.recordTypes.map((item) => (item.recordType === 'Case' ? { ...item, endAction: 'Delete', version: 4, isDefault: false } : item)) } : undefined))
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await choose(wrapper, 'Case', 'Delete')
    await giveReason(wrapper, '  Cases are removed after seven years  ')
    await submit(wrapper)

    expect(fake.put).toHaveBeenCalledWith(RECORD_TYPES, {
      recordTypes: [{ recordType: 'Case', version: 3, endAction: 'Delete' }],
      reason: 'Cases are removed after seven years',
    })
    expect(wrapper.text()).toContain('The end actions were saved.')
    expect(selectFor(wrapper, 'Case').value).toBe('Delete')
  })

  it('IFALink_kd22_RecordRetention_UnsavedEndAction_IsReportedUntilRevertedOrSaved', async () => {
    api((path, body) => (path === RECORD_TYPES && body !== undefined ? { ...SETTINGS, recordTypes: SETTINGS.recordTypes.map((item) => (item.recordType === 'Case' ? { ...item, endAction: 'Delete', version: 4 } : item)) } : undefined))
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await choose(wrapper, 'Case', 'Delete')
    expect(hasUnsavedChanges()).toBe(true)
    await choose(wrapper, 'Case', 'Anonymise')
    expect(hasUnsavedChanges()).toBe(false)

    await choose(wrapper, 'Case', 'Delete')
    await giveReason(wrapper, 'Cases are removed after seven years')
    await submit(wrapper)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('RecordRetention_NothingChanged_SendsNothing', async () => {
    const fake = api()
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await submit(wrapper)

    expect(fake.put).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('No end actions were changed.')
  })

  it('RecordRetention_RefusedCombination_ShowsTheMessageAgainstTheParentRecordType', async () => {
    api((path, body) => {
      if (path === RECORD_TYPES && body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { Policy: ['Policy can be Delete only when Case is Delete too.'] })
      }
      return undefined
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await choose(wrapper, 'Policy', 'Delete')
    await giveReason(wrapper, 'Policies are removed')
    await submit(wrapper)

    const rows = wrapper.get('[aria-label="End actions by record type"]').findAll('tbody tr')
    expect(rows[1]?.text()).toContain('Policy can be Delete only when Case is Delete too.')
    expect(rows[0]?.text()).not.toContain('Policy can be Delete')
    expect(rows[2]?.text()).not.toContain('Policy can be Delete')
    expect(selectFor(wrapper, 'Policy').getAttribute('aria-invalid')).toBe('true')
  })

  it('RecordRetention_ClientDeleteRefused_ShowsTheMessageAgainstClient', async () => {
    api((path, body) => {
      if (path === RECORD_TYPES && body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { Client: ['Client can be Delete only when Policy is Delete too.'] })
      }
      return undefined
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await choose(wrapper, 'Client', 'Delete')
    await giveReason(wrapper, 'Clients are removed')
    await submit(wrapper)

    expect(wrapper.get('[aria-label="End actions by record type"]').findAll('tbody tr')[0]?.text()).toContain('Client can be Delete only when Policy is Delete too.')
  })

  it('RecordRetention_EntryError_ShowsOnTheRowThatWasSent', async () => {
    api((path, body) => {
      if (path === RECORD_TYPES && body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { 'recordTypes[1].endAction': ['The end action is one of Anonymise, Delete.'] })
      }
      return undefined
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await choose(wrapper, 'Client', 'Delete')
    await choose(wrapper, 'Case', 'Delete')
    await giveReason(wrapper, 'Reason')
    await submit(wrapper)

    const rows = wrapper.get('[aria-label="End actions by record type"]').findAll('tbody tr')
    expect(rows[0]?.text()).not.toContain('The end action is one of')
    expect(rows[2]?.text()).toContain('The end action is one of')
  })

  it('RecordRetention_SaveRefusedWithoutAReason_ShowsTheMessageOnTheReasonField', async () => {
    api((path, body) => {
      if (path === RECORD_TYPES && body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { reason: ['A reason for the change is required.'] })
      }
      return undefined
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await choose(wrapper, 'Case', 'Delete')
    await submit(wrapper)

    const reason = wrapper.get('form[aria-label="Record retention end actions"] textarea')
    expect(reason.attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('A reason for the change is required.')
  })

  it('RecordRetention_StaleVersion_OffersToReloadAndReloads', async () => {
    const fake = api((path, body) => {
      if (path === RECORD_TYPES && body !== undefined) {
        throw problem(409, 'concurrency.stale', 'A record type was changed since it was read.')
      }
      return undefined
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await choose(wrapper, 'Case', 'Delete')
    await giveReason(wrapper, 'Reason')
    await submit(wrapper)
    expect(wrapper.text()).toContain('changed by someone else')
    const before = fake.get.mock.calls.filter(([path]) => path === RECORD_TYPES).length
    await buttonNamed(wrapper, 'Reload latest details')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.filter(([path]) => path === RECORD_TYPES).length).toBe(before + 1)
  })

  it('RecordRetention_ShowChangeHistory_ReadsTheRetentionHistory', async () => {
    const fake = api((path) =>
      path.startsWith('/api/admin/retention/history') ? { items: [{ ...HISTORY_ENTRY, entityType: 'RecordRetentionSetting', action: 'Updated', reason: 'Cases removed' }], nextCursor: null } : undefined,
    )
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.map(([path]) => path)).toContain('/api/admin/retention/history?limit=50')
    expect(wrapper.text()).toContain('Cases removed')
  })
})

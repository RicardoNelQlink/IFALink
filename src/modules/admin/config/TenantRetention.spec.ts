import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { RETAINED_INDEFINITELY } from './automaticDeletion'
import { openAt, unmountAll } from './fixtures'
import RetentionView from './RetentionView.vue'
import { periodOf, settingLabel, type TenantRetentionSetting } from './tenantRetention'

const PERMISSIONS = ['config.retention.manage']
const ROUTE = '/api/admin/retention/setting'
const BOUNDS = { defaultPeriodYears: 7, minimumPeriodYears: 1, maximumPeriodYears: 100 }

const DEFAULT: TenantRetentionSetting = { indefinite: false, periodYears: 7, isDefault: true, version: 1, retention: null, ...BOUNDS }
const TEN_YEARS: TenantRetentionSetting = { indefinite: false, periodYears: 10, isDefault: false, version: 2, retention: null, ...BOUNDS }
const INDEFINITE: TenantRetentionSetting = { indefinite: true, periodYears: null, isDefault: false, version: 3, retention: 'Retained indefinitely', ...BOUNDS }

const DOCUMENTS = {
  ...BOUNDS,
  anchors: [],
  documentTypes: [{ documentTypeId: '00000000-0000-4000-8000-000000000901', code: 'APPLICATION', name: 'Application form', isActive: true, periodYears: 7, isDefault: true, version: null }],
  automaticDeletionEnabled: false,
  retentionIndefinite: false,
}
const RECORDS = {
  periodYears: 7 as number | null,
  endActions: ['Anonymise', 'Delete'],
  recordTypes: [{ recordType: 'Case', endAction: 'Anonymise', anchor: 'CaseClosed', isDefault: true, version: null }],
  automaticDeletionEnabled: false,
}
const SWITCH_OFF = { enabled: false, isDefault: true, version: null, retainedIndefinitely: true, retention: RETAINED_INDEFINITELY }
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
      case '/api/admin/retention/automatic-deletion':
        return SWITCH_OFF
      case '/api/admin/retention':
        return DOCUMENTS
      case '/api/admin/retention/record-types':
        return RECORDS
      default:
        return path.startsWith('/api/admin/retention/history') ? { items: [], nextCursor: null } : FOLDER
    }
  })
}

type Wrapper = Awaited<ReturnType<typeof openAt>>['wrapper']
const FORM = 'form[aria-label="Retention period of the organisation"]'

function section(wrapper: Wrapper) {
  return wrapper.get('section[aria-labelledby="tenant-retention-heading"]')
}

function radio(wrapper: Wrapper, value: 'period' | 'indefinite') {
  return wrapper.get(`${FORM} input[type="radio"][value="${value}"]`)
}

function period(wrapper: Wrapper) {
  return wrapper.get(`${FORM} input[type="number"]`)
}

async function giveReason(wrapper: Wrapper, reason: string): Promise<void> {
  await wrapper.get(`${FORM} textarea`).setValue(reason)
}

async function submit(wrapper: Wrapper): Promise<void> {
  await wrapper.get(FORM).trigger('submit')
  await flushPromises()
}

function open() {
  return openAt(RetentionView, '/admin/retention', PERMISSIONS)
}

describe('TenantRetentionSection', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('ADR0056_Default_ShowsSevenYearsChosenWithTheBoundsFromTheApi', async () => {
    api(DEFAULT)

    const { wrapper } = await open()

    expect(section(wrapper).text()).toContain('Default: 7 years')
    expect((radio(wrapper, 'period').element as HTMLInputElement).checked).toBe(true)
    expect((radio(wrapper, 'indefinite').element as HTMLInputElement).checked).toBe(false)
    expect((period(wrapper).element as HTMLInputElement).value).toBe('7')
    expect(period(wrapper).attributes('disabled')).toBeUndefined()
    expect(section(wrapper).text()).toContain('7 years by default; a whole number from 1 to 100.')
    expect(wrapper.get('[data-testid="tenant-retention-effect"]').text()).toContain('A change between periods moves no retention date already computed.')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('ADR0056_Indefinite_ShowsIndefiniteChosen_ThePeriodNotUsed_AndRetainedIndefinitelyOnThePage', async () => {
    api(INDEFINITE, (path) => {
      if (path === '/api/admin/retention') {
        return { ...DOCUMENTS, retentionIndefinite: true }
      }
      return path === '/api/admin/retention/record-types' ? { ...RECORDS, periodYears: null } : undefined
    })

    const { wrapper } = await open()

    expect(section(wrapper).text()).toContain('Indefinite')
    expect(section(wrapper).text()).not.toContain('Default:')
    expect((radio(wrapper, 'indefinite').element as HTMLInputElement).checked).toBe(true)
    expect(period(wrapper).attributes('disabled')).toBeDefined()
    expect(section(wrapper).text()).toContain('Not used while the setting is Indefinite.')
    expect(wrapper.get('[data-testid="tenant-retention-effect"]').text()).toContain('Changing back to a period computes each retention date from its stored start date.')
    expect(wrapper.get('[data-testid="document-retention-end"]').text()).toBe('At the end of the period: Retained indefinitely.')
    const records = wrapper.get('section[aria-labelledby="record-retention-heading"]').text()
    expect(records).toContain('Retained indefinitely: no end action is taken while the retention setting is Indefinite.')
    expect(records).not.toContain('null')
  })

  it('ADR0056_APeriodWithAutomaticDeletionOff_KeepsTheSwitchWording', async () => {
    api(TEN_YEARS, (path) => (path === '/api/admin/retention/record-types' ? { ...RECORDS, periodYears: 10 } : undefined))

    const { wrapper } = await open()

    expect(section(wrapper).text()).toContain('10 years')
    expect(wrapper.get('[data-testid="document-retention-end"]').text()).toBe('At the end of the period: nothing is deleted or anonymised while automatic deletion is off.')
    expect(wrapper.get('section[aria-labelledby="record-retention-heading"]').text()).toContain('Records are kept for 10 years from the event shown.')
  })

  it('ADR0056_Loading_ShowsTheLoadingState', async () => {
    api(new Promise(() => undefined))

    const { wrapper } = await open()

    expect(section(wrapper).find('[aria-busy="true"]').exists()).toBe(true)
    expect(wrapper.find(FORM).exists()).toBe(false)
  })

  it('ADR0056_LoadFails_ShowsAnErrorWithRetry', async () => {
    const fake = api(DEFAULT, (path, body) => {
      if (path === ROUTE && body === undefined) {
        throw problem(500, 'server.error', 'The setting could not be loaded.')
      }
      return undefined
    })

    const { wrapper } = await open()

    expect(section(wrapper).text()).toContain('The setting could not be loaded.')
    const before = fake.get.mock.calls.filter(([path]) => path === ROUTE).length
    await section(wrapper).findAll('button').find((item) => item.text() === 'Try again' || item.text() === 'Retry')?.trigger('click')
    await flushPromises()
    expect(fake.get.mock.calls.filter(([path]) => path === ROUTE).length).toBe(before + 1)
  })

  it('ADR0056_AResponseWithoutTheSetting_ShowsTheEmptyState', async () => {
    api({})

    const { wrapper } = await open()

    expect(section(wrapper).text()).toContain('The retention setting is not available.')
    expect(wrapper.find(FORM).exists()).toBe(false)
  })

  it('ADR0056_SettingIndefinite_NeedsAReason_ThenSendsNoPeriodWithTheVersionAndReason', async () => {
    const fake = api(DEFAULT, (path, body) => (path === ROUTE && body !== undefined ? INDEFINITE : undefined))
    const { wrapper } = await open()

    await radio(wrapper, 'indefinite').setValue(true)
    expect(period(wrapper).attributes('disabled')).toBeDefined()
    expect(hasUnsavedChanges()).toBe(true)
    await submit(wrapper)

    expect(section(wrapper).text()).toContain('Not saved. Check the period and the reason.')
    expect(section(wrapper).text()).toContain('A reason for the change is required.')
    expect(fake.put).not.toHaveBeenCalled()

    await giveReason(wrapper, '  Client instruction of 19 November  ')
    await submit(wrapper)

    expect(fake.put).toHaveBeenCalledWith(ROUTE, { indefinite: true, periodYears: null, version: 1, reason: 'Client instruction of 19 November' })
    expect(section(wrapper).text()).toContain('The retention setting is Indefinite.')
    expect(wrapper.get('[data-testid="document-retention-end"]').text()).toBe('At the end of the period: Retained indefinitely.')
    expect(wrapper.get('section[aria-labelledby="record-retention-heading"]').text()).toContain('no end action is taken while the retention setting is Indefinite')
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('ADR0056_SettingAPeriod_SendsTheWholeYears_AndReadsThePeriodsAgain', async () => {
    const fake = api(DEFAULT, (path, body) => (path === ROUTE && body !== undefined ? TEN_YEARS : undefined))
    const { wrapper } = await open()
    const reads = (): number => fake.get.mock.calls.filter(([path]) => path === '/api/admin/retention').length
    const before = reads()

    await period(wrapper).setValue('10')
    await giveReason(wrapper, 'Policy review')
    await submit(wrapper)

    expect(fake.put).toHaveBeenCalledWith(ROUTE, { indefinite: false, periodYears: 10, version: 1, reason: 'Policy review' })
    expect(section(wrapper).text()).toContain('The retention setting is 10 years.')
    expect(section(wrapper).text()).not.toContain('Default:')
    expect(wrapper.get('section[aria-labelledby="record-retention-heading"]').text()).toContain('Records are kept for 10 years from the event shown.')
    expect(reads()).toBe(before + 1)
  })

  it('ADR0056_SavingTheSetting_KeepsUnsavedDocumentPeriods', async () => {
    const fake = api(DEFAULT, (path, body) => (path === ROUTE && body !== undefined ? TEN_YEARS : undefined))
    const { wrapper } = await open()
    const reads = (): number => fake.get.mock.calls.filter(([path]) => path === '/api/admin/retention').length
    const before = reads()
    const documentPeriod = wrapper.get('form[aria-label="Document retention periods"] input[type="number"]')
    await documentPeriod.setValue('12')

    await period(wrapper).setValue('10')
    await giveReason(wrapper, 'Policy review')
    await submit(wrapper)

    expect(reads()).toBe(before)
    expect((documentPeriod.element as HTMLInputElement).value).toBe('12')
  })

  it('ADR0056_FromIndefiniteToAPeriod_OffersTheDefaultPeriod', async () => {
    const fake = api(INDEFINITE, (path, body) => (path === ROUTE && body !== undefined ? { ...DEFAULT, isDefault: false, version: 4 } : undefined))
    const { wrapper } = await open()

    await radio(wrapper, 'period').setValue(true)
    expect((period(wrapper).element as HTMLInputElement).value).toBe('7')
    expect(period(wrapper).attributes('disabled')).toBeUndefined()
    await giveReason(wrapper, 'Back to the default')
    await submit(wrapper)

    expect(fake.put).toHaveBeenCalledWith(ROUTE, { indefinite: false, periodYears: 7, version: 3, reason: 'Back to the default' })
  })

  it.each(['0', '101', '7.5', ''])('ADR0056_APeriodOutsideTheBounds_%s_IsShownBesideTheFieldAndNothingIsSent', async (value) => {
    const fake = api(TEN_YEARS)
    const { wrapper } = await open()

    await period(wrapper).setValue(value)
    await giveReason(wrapper, 'Policy review')
    await submit(wrapper)

    expect(fake.put).not.toHaveBeenCalled()
    expect(section(wrapper).text()).toContain('Enter a whole number of years from 1 to 100.')
    expect(period(wrapper).attributes('aria-invalid')).toBe('true')
  })

  it('ADR0056_FieldErrorsOfA400_AreShownBesideTheirFields', async () => {
    api(DEFAULT, (path, body) => {
      if (path === ROUTE && body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', {
          periodYears: ['Enter a whole number of years from 1 to 100.'],
          reason: ['The reason must be at most 1000 characters.'],
        })
      }
      return undefined
    })
    const { wrapper } = await open()

    await period(wrapper).setValue('9')
    await giveReason(wrapper, 'Policy review')
    await submit(wrapper)

    // The summary lists both problems in page order, each linking to its field.
    const reasonId = wrapper.get(`${FORM} textarea`).attributes('id') ?? 'missing'
    expect(section(wrapper).findAll('.error-summary a').map((link) => link.attributes('href'))).toEqual(['#field-periodYears', `#${reasonId}`])
    expect(period(wrapper).attributes('aria-invalid')).toBe('true')
    expect(section(wrapper).text()).toContain('Enter a whole number of years from 1 to 100.')
    expect(wrapper.get(`${FORM} textarea`).attributes('aria-invalid')).toBe('true')
    expect(section(wrapper).text()).toContain('The reason must be at most 1000 characters.')
    expect((period(wrapper).element as HTMLInputElement).value).toBe('9')
  })

  it('ADR0056_AStaleVersion_ShowsTheRefusalAndReloadsTheLatestSetting', async () => {
    let stored: TenantRetentionSetting = DEFAULT
    const fake = api(DEFAULT, (path, body) => {
      if (path !== ROUTE) {
        return undefined
      }
      if (body !== undefined) {
        stored = INDEFINITE
        throw problem(409, 'concurrency.stale', 'The retention setting was changed since it was read. Reload and try again.')
      }
      return stored
    })
    const { wrapper } = await open()

    await period(wrapper).setValue('9')
    await giveReason(wrapper, 'Policy review')
    await submit(wrapper)

    expect(section(wrapper).text()).toContain('This retention setting was changed by someone else since you opened it.')
    expect((period(wrapper).element as HTMLInputElement).value).toBe('9')
    await section(wrapper).findAll('button').find((item) => item.text() === 'Reload latest details')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.filter(([path]) => path === ROUTE).length).toBe(2)
    expect((radio(wrapper, 'indefinite').element as HTMLInputElement).checked).toBe(true)
    expect(section(wrapper).text()).not.toContain('changed by someone else')
  })

  it('ADR0056_NothingChanged_SendsNothing', async () => {
    const fake = api(DEFAULT)
    const { wrapper } = await open()

    await submit(wrapper)

    expect(fake.put).not.toHaveBeenCalled()
    expect(section(wrapper).text()).toContain('The retention setting was not changed.')
  })

  it('ADR0056_TheChangeHistoryNamesTheRetentionSetting', async () => {
    api(DEFAULT)

    const { wrapper } = await open()
    await wrapper.findAll('button').find((item) => item.text() === 'Show change history')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('Every change to the retention setting, the retention periods, the record end actions, automatic deletion and the folder pattern')
  })

  it('PeriodOf_AcceptsWholeYearsWithinTheBoundsOnly', () => {
    expect(periodOf(' 7 ', 1, 100)).toBe(7)
    expect(periodOf('100', 1, 100)).toBe(100)
    expect(periodOf('0', 1, 100)).toBeNull()
    expect(periodOf('101', 1, 100)).toBeNull()
    expect(periodOf('7.5', 1, 100)).toBeNull()
    expect(periodOf('-3', 1, 100)).toBeNull()
    expect(periodOf('seven', 1, 100)).toBeNull()
  })

  it('SettingLabel_SaysIndefiniteOrTheYears', () => {
    expect(settingLabel({ indefinite: true, periodYears: null })).toBe('Indefinite')
    expect(settingLabel({ indefinite: false, periodYears: 1 })).toBe('1 year')
    expect(settingLabel({ indefinite: false, periodYears: 7 })).toBe('7 years')
  })
})

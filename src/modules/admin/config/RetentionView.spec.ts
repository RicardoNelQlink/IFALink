import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hasUnsavedChanges } from '../../../composables/unsavedChanges'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, HISTORY_ENTRY, openAt, unmountAll } from './fixtures'
import RetentionView from './RetentionView.vue'
import type { FolderPattern, RetentionSettings } from './retention'

const PERMISSIONS = ['config.retention.manage']
const TYPE_A = '00000000-0000-4000-8000-000000000901'
const TYPE_B = '00000000-0000-4000-8000-000000000902'
const TYPE_C = '00000000-0000-4000-8000-000000000903'

const SETTINGS: RetentionSettings = {
  defaultPeriodYears: 7,
  minimumPeriodYears: 1,
  maximumPeriodYears: 30,
  anchors: ['PolicyTerminated', 'CaseClosedWithoutPolicy'],
  documentTypes: [
    { documentTypeId: TYPE_A, code: 'APPLICATION', name: 'Application form', isActive: true, periodYears: 7, isDefault: true, version: null },
    { documentTypeId: TYPE_B, code: 'ID_COPY', name: 'Identity document', isActive: true, periodYears: 10, isDefault: false, version: 4 },
    { documentTypeId: TYPE_C, code: 'OLD', name: 'Retired form', isActive: false, periodYears: 7, isDefault: true, version: null },
  ],
}

const PATTERN: FolderPattern = { pattern: '{branch}/{policy}', isDefault: false, version: 2, tokens: ['{branch}', '{policy}'] }

function api(overrides: (path: string, body?: unknown) => unknown = () => undefined) {
  return installFakeApi((path, body) => {
    const custom = overrides(path, body)
    if (custom !== undefined) {
      return custom
    }
    if (path === '/api/admin/retention/record-types') {
      return { periodYears: 7, endActions: ['Anonymise', 'Delete'], recordTypes: [] }
    }
    return path === '/api/admin/retention' ? SETTINGS : PATTERN
  })
}

function input(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], name: string): HTMLInputElement {
  const label = wrapper.findAll('label').find((item) => item.text().includes(name))
  return document.getElementById(label?.attributes('for') ?? 'missing') as HTMLInputElement
}

async function type(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper'], name: string, value: string): Promise<void> {
  const element = input(wrapper, name)
  element.value = value
  element.dispatchEvent(new Event('input'))
  await flushPromises()
}

async function submitRetention(wrapper: Awaited<ReturnType<typeof openAt>>['wrapper']): Promise<void> {
  await wrapper.get('form[aria-label="Document retention periods"]').trigger('submit')
  await flushPromises()
}

describe('RetentionView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(unmountAll)

  it('Retention_Loaded_ShowsEveryTypeWithDefaultAndInactiveMarkers', async () => {
    api()

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    // The rows of the retention periods' table; the folder pattern's token table is not one of them.
    const rows = wrapper
      .findAll('tbody tr')
      .filter((row) => row.element.closest('.tokens') === null)
      .map((row) => row.text())
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('Application form')
    expect(rows[0]).toContain('Default')
    expect(rows[1]).not.toContain('Default')
    expect(rows[2]).toContain('Inactive')
    expect(wrapper.text()).toContain('anchoring event')
    expect(wrapper.text()).toContain('Document storage')
  })

  it('Retention_Page_IsNamedRetentionConfigurationInTitleBreadcrumbAndRoute', async () => {
    api()

    const { wrapper, router } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(wrapper.get('h1').text()).toBe('Retention configuration')
    expect(wrapper.get('nav[aria-label="Breadcrumb"]').text()).toContain('Retention configuration')
    expect(router.currentRoute.value.meta.title).toBe('Retention configuration')
  })

  it('Retention_Loading_ShowsTheLoadingState', async () => {
    installFakeApi(() => new Promise(() => undefined))

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
  })

  it('Retention_LoadFails_ShowsAnErrorWithRetry', async () => {
    installFakeApi((path) => {
      if (path === '/api/admin/retention') {
        throw problem(500, 'server.error', 'The retention periods could not be loaded.')
      }
      if (path === '/api/admin/retention/record-types') {
        return { periodYears: 7, endActions: ['Anonymise', 'Delete'], recordTypes: [] }
      }
      return PATTERN
    })

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(wrapper.text()).toContain('The retention periods could not be loaded.')
    expect(buttonNamed(wrapper, 'Try again') ?? buttonNamed(wrapper, 'Retry')).toBeDefined()
  })

  it('Retention_NoDocumentTypes_ShowsTheEmptyState', async () => {
    api((path) => (path === '/api/admin/retention' ? { ...SETTINGS, documentTypes: [] } : undefined))

    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(wrapper.text()).toContain('There are no document types yet.')
    expect(buttonNamed(wrapper, 'Save retention periods')).toBeUndefined()
  })

  it('Retention_Route_RequiresTheRetentionPermission', async () => {
    api()

    const { router } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    expect(router.currentRoute.value.name).toBe('admin-retention')
    expect(router.currentRoute.value.meta.permission).toEqual(['config.retention.manage'])
  })

  it('Retention_OutOfRangePeriod_IsRefusedByTheBrowserWithoutARequest', async () => {
    const fake = api()
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await type(wrapper, 'Identity document', '31')
    await submitRetention(wrapper)

    expect(wrapper.text()).toContain('Enter a whole number of years from 1 to 30.')
    expect(fake.put).not.toHaveBeenCalled()
  })

  it('Retention_Save_SendsOnlyTheChangedRowsWithTheirVersions', async () => {
    const fake = api((path, body) => (body === undefined ? undefined : { ...SETTINGS, path }))
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await type(wrapper, 'Application form', '12')
    await type(wrapper, 'Identity document', '10')
    await wrapper.get('form[aria-label="Document retention periods"] textarea').setValue('  Applications kept longer  ')
    await submitRetention(wrapper)

    expect(fake.put).toHaveBeenCalledTimes(1)
    expect(fake.put).toHaveBeenCalledWith('/api/admin/retention', { documentTypes: [{ documentTypeId: TYPE_A, version: null, periodYears: 12 }], reason: 'Applications kept longer' })
    expect(wrapper.text()).toContain('The retention periods were saved.')
  })

  it('Retention_ValidationFailure_ShowsTheMessageOnTheRowThatWasSent', async () => {
    api((path, body) => {
      if (body === undefined) {
        return undefined
      }
      throw problem(400, 'validation.failed', 'The request is not valid.', { 'documentTypes[1].periodYears': ['The period must be at most 30 years.'] })
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await type(wrapper, 'Application form', '8')
    await type(wrapper, 'Identity document', '11')
    await submitRetention(wrapper)

    const rows = wrapper.findAll('tbody tr')
    expect(rows[0]?.text()).not.toContain('at most 30')
    expect(rows[1]?.text()).toContain('The period must be at most 30 years.')
  })

  it('Retention_StaleVersion_OffersToReloadAndReloads', async () => {
    const fake = api((path, body) => {
      if (body === undefined) {
        return undefined
      }
      throw problem(409, 'concurrency.stale', 'A retention period was changed since it was read. Reload and try again.')
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await type(wrapper, 'Identity document', '12')
    await submitRetention(wrapper)
    expect(wrapper.text()).toContain('changed by someone else')
    const before = fake.get.mock.calls.filter(([path]) => path === '/api/admin/retention').length
    await buttonNamed(wrapper, 'Reload latest details')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.filter(([path]) => path === '/api/admin/retention').length).toBe(before + 1)
  })

  it('Frame42h_FolderPattern_ListsTheTokensTheApiGives_WithMeaningAndExample_AndAppliesToNewUploadsOnly', async () => {
    const tokens = ['{branchCode}', '{policy}', '{caseNumber}', '{yyyy}']
    api((path) => (path === '/api/admin/document-folder-pattern' ? { ...PATTERN, pattern: '{branchCode}/{policy}/{caseNumber}/{yyyy}', tokens } : undefined))
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    const form = wrapper.get('form[aria-label="Document folder pattern"]')
    expect(form.text()).toContain('Applies to new uploads only. Documents already stored keep their folder; nothing is moved.')
    const rows = form.findAll('.tokens tbody tr').map((row) => row.findAll('td').map((cell) => cell.text()))
    expect(rows).toEqual([
      ['{branchCode}', 'Branch code', 'BR001'],
      ['{policy}', 'Policy number, or the policy ID when the policy has no number', '004219'],
      ['{caseNumber}', 'Case number', 'NB-26-00431'],
      ['{yyyy}', 'Year of the upload', '2026'],
    ])
    // E10-R02: a document with no policy is stored under the broker or the case in place of the policy.
    expect(form.text()).toContain('A document with no policy is stored under broker/ and the broker code, or failing that case/ and the case number, in place of the policy.')
  })

  it('FolderPattern_Save_PutsTheVersionAndTrimmedPattern', async () => {
    const fake = api((path, body) => (path === '/api/admin/document-folder-pattern' && body !== undefined ? { ...PATTERN, version: 3 } : undefined))
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    const field = wrapper.get('form[aria-label="Document folder pattern"] input')
    await field.setValue(' {branch}/{year} ')
    await wrapper.get('form[aria-label="Document folder pattern"] textarea').setValue('Folders by year')
    await wrapper.get('form[aria-label="Document folder pattern"]').trigger('submit')
    await flushPromises()

    expect(fake.put).toHaveBeenCalledWith('/api/admin/document-folder-pattern', { version: 2, pattern: '{branch}/{year}', reason: 'Folders by year' })
    expect(wrapper.text()).toContain('The folder pattern was saved.')
  })

  it('IFALink_kd22_Retention_UnsavedPeriod_IsReportedUntilRevertedOrSaved', async () => {
    api((path, body) => (body === undefined ? undefined : { ...SETTINGS, path }))
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    await type(wrapper, 'Application form', '12')
    expect(hasUnsavedChanges()).toBe(true)
    await type(wrapper, 'Application form', '7')
    expect(hasUnsavedChanges()).toBe(false)

    await type(wrapper, 'Application form', '12')
    await wrapper.get('form[aria-label="Document retention periods"] textarea').setValue('Applications kept longer')
    await submitRetention(wrapper)
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('IFALink_kd22_FolderPattern_UnsavedChange_IsReportedUntilRevertedOrSaved', async () => {
    api((path, body) => (path === '/api/admin/document-folder-pattern' && body !== undefined ? { ...PATTERN, version: 3 } : undefined))
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)
    expect(hasUnsavedChanges()).toBe(false)

    const field = wrapper.get('form[aria-label="Document folder pattern"] input')
    await field.setValue('{branch}/{year}')
    expect(hasUnsavedChanges()).toBe(true)
    await field.setValue(PATTERN.pattern)
    expect(hasUnsavedChanges()).toBe(false)

    await field.setValue('{branch}/{year}')
    await wrapper.get('form[aria-label="Document folder pattern"] textarea').setValue('Folders by year')
    await wrapper.get('form[aria-label="Document folder pattern"]').trigger('submit')
    await flushPromises()
    expect(hasUnsavedChanges()).toBe(false)
  })

  it('K8a_Retention_SaveRefusedWithoutAReason_ShowsTheMessageOnTheReasonField', async () => {
    api((path, body) => {
      if (body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { reason: ['A reason for the change is required.'] })
      }
      return undefined
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await type(wrapper, 'Application form', '12')
    await submitRetention(wrapper)

    expect(wrapper.get('form[aria-label="Document retention periods"] textarea').attributes('aria-invalid')).toBe('true')
    expect(wrapper.text()).toContain('A reason for the change is required.')
  })

  it('K8a_Retention_ShowChangeHistory_ListsTheDocumentConfigurationChanges', async () => {
    const fake = api((path) =>
      path.startsWith('/api/admin/retention/history') ? { items: [{ ...HISTORY_ENTRY, entityType: 'DocumentRetentionPeriod', action: 'Updated', reason: 'Applications kept longer' }], nextCursor: null } : undefined,
    )
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await buttonNamed(wrapper, 'Show change history')?.trigger('click')
    await flushPromises()

    expect(fake.get.mock.calls.map(([path]) => path)).toContain('/api/admin/retention/history?limit=50')
    expect(wrapper.text()).toContain('Applications kept longer')
  })

  it('FolderPattern_Invalid_ShowsTheFieldError', async () => {
    api((path, body) => {
      if (path === '/api/admin/document-folder-pattern' && body !== undefined) {
        throw problem(400, 'validation.failed', 'The request is not valid.', { pattern: ['Each token may be used once.'] })
      }
      return undefined
    })
    const { wrapper } = await openAt(RetentionView, '/admin/retention', PERMISSIONS)

    await wrapper.get('form[aria-label="Document folder pattern"]').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Each token may be used once.')
  })
})

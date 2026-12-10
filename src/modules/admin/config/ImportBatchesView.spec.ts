import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installFakeApi, problem } from '../../../test/api'
import { buttonNamed, openAt, unmountAll } from './fixtures'
import ImportBatchesView from './ImportBatchesView.vue'
import type { ImportBatch } from './importBatches'

const PERMISSIONS = ['audit.view']
const BATCH_ID = '01930000-0000-7000-8000-000000000044'

const LOADED: ImportBatch = {
  id: BATCH_ID,
  reference: 'UAT trial 1',
  operatorName: 'Deis operator',
  status: 'Loaded',
  stagedAt: '2027-01-12T06:00:00Z',
  validatedAt: '2027-01-12T06:05:00Z',
  importedAt: '2027-01-12T07:30:00Z',
  rowCount: 4,
  rejectedRowCount: 0,
  warningRowCount: 1,
  insertedCount: 3,
  updatedCount: 1,
  unchangedCount: 0,
  partialLoadAccepted: false,
  discardedAt: null,
}

const STAGED: ImportBatch = {
  ...LOADED,
  id: '01930000-0000-7000-8000-000000000045',
  reference: 'UAT trial 2',
  status: 'Staged',
  validatedAt: null,
  importedAt: null,
  insertedCount: 0,
  updatedCount: 0,
  warningRowCount: 0,
}

/** The browser's save of a downloaded file, recorded instead of performed: the names files are saved under. */
let saving: { mockRestore: () => void } | undefined

function recordSavedNames(): string[] {
  const saved: string[] = []
  saving = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push(this.download)
  })
  return saved
}

describe('ImportBatchesView', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })
  afterEach(() => {
    unmountAll()
    vi.unstubAllGlobals()
    saving?.mockRestore()
    saving = undefined
  })

  it('E13_R05_ImportBatches_Loaded_ShowEachBatchWithItsStatusAndCounts', async () => {
    const fake = installFakeApi(() => ({ items: [STAGED, { ...LOADED, status: 'PartiallyLoaded', rejectedRowCount: 2, partialLoadAccepted: true }] }))

    const { wrapper } = await openAt(ImportBatchesView, '/admin/import-batches', PERMISSIONS)

    expect(fake.get).toHaveBeenCalledWith('/api/admin/import-batches', expect.anything())
    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('UAT trial 2')
    expect(rows[0]).toContain('Staged')
    expect(rows[0]).toContain('Not loaded')
    expect(rows[0]).toContain('Not validated')
    expect(rows[1]).toContain('UAT trial 1')
    expect(rows[1]).toContain('Deis operator')
    expect(rows[1]).toContain('Partially loaded')
    expect(rows[1]).toContain('Partial load accepted')
    expect(rows[1]).toContain('3, 1, 0')
    expect(wrapper.findAll('tbody tr')[1]?.find('.status-pill--warning').exists()).toBe(true)
  })

  it('E13_ImportBatches_DiscardedBatch_ShowsWhenItWasDiscarded_AndOtherBatchesShowNothing', async () => {
    installFakeApi(() => ({ items: [{ ...STAGED, discardedAt: '2027-02-11T09:30:00Z' }, LOADED] }))

    const { wrapper } = await openAt(ImportBatchesView, '/admin/import-batches', PERMISSIONS)

    const rows = wrapper.findAll('tbody tr').map((row) => row.text())
    expect(rows[0]).toContain('Discarded')
    expect(rows[0]).toMatch(/Feb 2027/)
    expect(rows[1]).not.toContain('Discarded')
  })

  it('E13_R05_ExceptionReport_EachRowsButtonIsNamedForItsBatch_AndSavesTheFileUnderTheServersName', async () => {
    const other: ImportBatch = { ...LOADED, id: '01930000-0000-7000-8000-000000000046', reference: 'UAT trial 3' }
    const fake = installFakeApi(() => ({ items: [LOADED, other] }))
    fake.download.mockResolvedValue({ blob: new Blob(['file_name']), fileName: 'import-exceptions-0193.csv' })
    const create = vi.fn(() => 'blob:fake')
    vi.stubGlobal('URL', { ...URL, createObjectURL: create, revokeObjectURL: vi.fn() })
    const saved = recordSavedNames()
    const { wrapper } = await openAt(ImportBatchesView, '/admin/import-batches', PERMISSIONS)

    const names = wrapper.findAll('tbody button').map((button) => button.attributes('aria-label'))
    expect(names).toEqual(['Download exception report for UAT trial 1', 'Download exception report for UAT trial 3'])
    await buttonNamed(wrapper, 'Download exception report for UAT trial 1')?.trigger('click')
    await flushPromises()

    expect(fake.download).toHaveBeenCalledWith(`/api/admin/import-batches/${BATCH_ID}/exceptions`)
    expect(create).toHaveBeenCalledOnce()
    expect(saved).toEqual(['import-exceptions-0193.csv'])
  })

  it('E13_R05_ExceptionReport_WithoutAServerFileName_IsSavedUnderTheReferenceReducedToSafeCharacters', async () => {
    const fake = installFakeApi(() => ({ items: [{ ...LOADED, reference: '../UAT trial: 1/..' }] }))
    fake.download.mockResolvedValue({ blob: new Blob(['file_name']), fileName: null })
    vi.stubGlobal('URL', { ...URL, createObjectURL: vi.fn(() => 'blob:fake'), revokeObjectURL: vi.fn() })
    const saved = recordSavedNames()
    const { wrapper } = await openAt(ImportBatchesView, '/admin/import-batches', PERMISSIONS)

    await buttonNamed(wrapper, 'Download exception report for ../UAT trial: 1/..')?.trigger('click')
    await flushPromises()

    expect(saved).toEqual(['import-exceptions-UAT-trial-1.csv'])
  })

  it('E13_R05_ImportBatches_Loading_ShowsTheLoadingState', async () => {
    installFakeApi(() => new Promise(() => undefined))

    const { wrapper } = await openAt(ImportBatchesView, '/admin/import-batches', PERMISSIONS)

    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    expect(wrapper.find('table:not([aria-hidden="true"]) tbody tr').exists()).toBe(false)
  })

  it('E13_R05_ImportBatches_None_ShowsTheEmptyState', async () => {
    installFakeApi(() => ({ items: [] }))

    const { wrapper } = await openAt(ImportBatchesView, '/admin/import-batches', PERMISSIONS)

    expect(wrapper.text()).toContain('No historical data has been imported into this tenant.')
  })

  it('E13_R05_ImportBatches_LoadFails_ShowsTheErrorAndRetries', async () => {
    let fail = true
    installFakeApi(() => {
      if (fail) {
        throw problem(500, 'server.error', 'The import batches could not be read.')
      }
      return { items: [LOADED] }
    })
    const { wrapper } = await openAt(ImportBatchesView, '/admin/import-batches', PERMISSIONS)
    expect(wrapper.text()).toContain('The import batches could not be read.')

    fail = false
    await buttonNamed(wrapper, 'Try again')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('UAT trial 1')
  })
})

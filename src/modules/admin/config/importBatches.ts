import { useApi } from '../../../api/client'

/** Where a batch is in the import pipeline (E13-R05): staged, validated, then loaded in full or in part. */
export type ImportBatchStatus = 'Staged' | 'Validated' | 'Loaded' | 'PartiallyLoaded'

/** One row of `GET /api/admin/import-batches` (`audit.view`, E13 section 5): a delivery of migration files and its counts. */
export interface ImportBatch {
  id: string
  reference: string
  operatorName: string
  status: ImportBatchStatus
  stagedAt: string
  validatedAt: string | null
  importedAt: string | null
  rowCount: number
  rejectedRowCount: number
  warningRowCount: number
  insertedCount: number
  updatedCount: number
  unchangedCount: number
  partialLoadAccepted: boolean
  /** When the batch, never loaded, was discarded by the operator or purged 30 days after staging; null otherwise. */
  discardedAt: string | null
}

export const IMPORT_BATCHES_PATH = '/api/admin/import-batches'

/** The tenant's batches, newest first (at most 200). */
export async function loadImportBatches(signal?: AbortSignal): Promise<ImportBatch[]> {
  return (await useApi().get<{ items: ImportBatch[] }>(IMPORT_BATCHES_PATH, { signal })).items
}

/** Where the batch's exception report downloads from, as CSV; the API audits the download before it writes the file. */
export function exceptionReportPath(batchId: string): string {
  return `${IMPORT_BATCHES_PATH}/${encodeURIComponent(batchId)}/exceptions`
}

/**
 * The name the exception report is saved under when the server's Content-Disposition gives none: the batch reference, which the
 * operator chose freely, reduced to letters, digits, dots, hyphens and underscores, so it cannot name a path or a hidden file.
 */
export function exceptionReportFileName(batch: Pick<ImportBatch, 'id' | 'reference'>): string {
  const safe = batch.reference.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[.-]+|[.-]+$/g, '')
  return `import-exceptions-${safe === '' ? batch.id : safe}.csv`
}

/** The label of a status as the screen shows it. */
export function statusLabel(status: ImportBatchStatus): string {
  return status === 'PartiallyLoaded' ? 'Partially loaded' : status
}

/** The tone of a status: loaded in full is done, a partial load or rejected rows need attention. */
export function statusTone(batch: ImportBatch): 'success' | 'warning' | 'info' | 'neutral' {
  if (batch.status === 'Loaded') {
    return 'success'
  }
  if (batch.status === 'PartiallyLoaded' || batch.rejectedRowCount > 0) {
    return 'warning'
  }
  return batch.status === 'Validated' ? 'info' : 'neutral'
}

<script setup lang="ts">
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useApiQuery } from '../../../composables/useApiQuery'
import ExportButton from '../../dashboards/ExportButton.vue'
import { formatAuditMinute } from '../format'
import { exceptionReportFileName, exceptionReportPath, loadImportBatches, statusLabel, statusTone, type ImportBatch } from './importBatches'

/**
 * Import batches (E13 section 5, frame 44): a read-only list of the historical import's batches, newest first, with their status
 * and counts. The import itself is run by Deis from the worker image; this screen stages, validates and loads nothing. Each batch's
 * exception report (file, row, legacy reference, column, value found and reason, E13-R05) downloads as CSV, and every download
 * is audited.
 */
const query = useApiQuery(loadImportBatches, { isEmpty: (items) => items.length === 0 })

const columns: DataTableColumn[] = [
  { key: 'reference', label: 'Batch' },
  { key: 'status', label: 'Status' },
  { key: 'stagedAt', label: 'Staged' },
  { key: 'importedAt', label: 'Last loaded' },
  { key: 'rowCount', label: 'Rows' },
  { key: 'rejectedRowCount', label: 'Rejected' },
  { key: 'warningRowCount', label: 'With warnings' },
  { key: 'loaded', label: 'Inserted, updated, unchanged' },
  { key: 'report', label: 'Exception report' },
]
</script>

<template>
  <PageHeader
    title="Import batches"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Import batches' }]"
  />
  <div class="page-body stack">
    <p class="hint">
      The historical data loaded from the migration files, one batch per delivery. A batch is staged, validated, then loaded; no row
      of a batch with rejected rows is loaded unless a partial load was accepted with IFAnet's agreement. Loading again inserts nothing
      twice: a record already loaded from its legacy reference is updated or left unchanged.
    </p>
    <DataTable
      label="Import batches"
      :columns="columns"
      :rows="query.data.value ?? []"
      :row-key="(row: ImportBatch) => row.id"
      :state="query.state.value"
      :error="query.error.value"
      empty-message="No historical data has been imported into this tenant."
      @retry="query.reload"
    >
      <template #cell-reference="{ row }">
        <span class="batch">{{ row.reference }}</span>
        <span class="batch__operator">{{ row.operatorName }}</span>
      </template>
      <template #cell-status="{ row }">
        <StatusPill
          :status="row.status"
          :label="statusLabel(row.status)"
          :tone="statusTone(row)"
        />
        <span
          v-if="row.partialLoadAccepted"
          class="batch__operator"
        >Partial load accepted</span>
        <span
          v-if="row.discardedAt !== null"
          class="batch__operator"
        >Discarded {{ formatAuditMinute(row.discardedAt) }}</span>
      </template>
      <template #cell-stagedAt="{ row }">
        {{ formatAuditMinute(row.stagedAt) }}
      </template>
      <template #cell-importedAt="{ row }">
        {{ row.importedAt === null ? 'Not loaded' : formatAuditMinute(row.importedAt) }}
      </template>
      <template #cell-loaded="{ row }">
        {{ row.importedAt === null ? '–' : `${row.insertedCount}, ${row.updatedCount}, ${row.unchangedCount}` }}
      </template>
      <template #cell-report="{ row }">
        <ExportButton
          v-if="row.status !== 'Staged'"
          :path="exceptionReportPath(row.id)"
          :file-name="exceptionReportFileName(row)"
          label="Download"
          :accessible-name="`Download exception report for ${row.reference}`"
        />
        <span v-else>Not validated</span>
      </template>
    </DataTable>
  </div>
</template>

<style scoped>
.hint {
  margin: 0;
  color: var(--text-secondary);
}

.batch {
  display: block;
  font-weight: 600;
}

.batch__operator {
  display: block;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}
</style>

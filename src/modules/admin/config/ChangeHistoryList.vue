<script setup lang="ts">
import { ref } from 'vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import { useKeysetList } from '../../../composables/useKeysetList'
import { formatAuditTime } from '../format'
import { recordName, shortId } from './audit'
import AuditEventDetail from './AuditEventDetail.vue'
import { humanise } from './common'
import { actorLabel, asAuditEvent, fetchHistory, type ConfigurationChange } from './history'

/**
 * The changes of one configuration area, newest first, a page at a time (BA ruling 2 November 2026): when, who, the
 * record, the action and the reason; "View" shows the before and after values field by field.
 */
const props = defineProps<{
  path: string
  label: string
  /** The record's name as the screen knows it; the entity type and a short identifier otherwise. */
  recordLabel?: (change: ConfigurationChange) => string | undefined
}>()

const list = useKeysetList<ConfigurationChange>((cursor, signal) => fetchHistory(props.path, cursor, signal))
const selected = ref<ConfigurationChange | null>(null)

const columns: DataTableColumn[] = [
  { key: 'occurredAt', label: 'When' },
  { key: 'actor', label: 'By' },
  { key: 'record', label: 'Record' },
  { key: 'action', label: 'Action' },
  { key: 'reason', label: 'Reason' },
  { key: 'detail', label: 'Details' },
]

function record(change: ConfigurationChange): string {
  const name = recordName(change)
  return props.recordLabel?.(change) ?? (name === undefined ? `${humanise(change.entityType)} ${shortId(change.entityId)}` : `${humanise(change.entityType)}: ${name}`)
}
</script>

<template>
  <DataTable
    :label="label"
    :columns="columns"
    :rows="list.items.value"
    :row-key="(row: ConfigurationChange) => row.id"
    :state="list.state.value"
    :error="list.error.value"
    empty-message="No changes have been recorded yet."
    :has-more="list.hasMore.value"
    :loading-more="list.loadingMore.value"
    :more-error="list.moreError.value?.title"
    @retry="list.reload"
    @load-more="list.loadMore"
  >
    <template #cell-occurredAt="{ row }">
      {{ formatAuditTime(row.occurredAt) }}
    </template>
    <template #cell-actor="{ row }">
      {{ actorLabel(row) }}
    </template>
    <template #cell-record="{ row }">
      {{ record(row) }}
    </template>
    <template #cell-action="{ row }">
      {{ humanise(row.action) }}
    </template>
    <template #cell-reason="{ row }">
      {{ row.reason ?? '–' }}
    </template>
    <template #cell-detail="{ row }">
      <button
        type="button"
        class="button"
        :aria-pressed="selected?.id === row.id"
        :aria-label="`View the change to ${record(row)} on ${formatAuditTime(row.occurredAt)}`"
        @click="selected = row"
      >
        View
      </button>
    </template>
  </DataTable>
  <AuditEventDetail
    v-if="selected !== null"
    :event="asAuditEvent(selected)"
    @close="selected = null"
  />
</template>

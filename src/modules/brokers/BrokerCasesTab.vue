<script setup lang="ts">
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import StatusPill from '../../components/StatusPill.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatDateTime } from '../admin/format'
import { statusLabel, typeLabel } from '../cases/casesApi'
import { listBrokerCases, type BrokerCaseItem } from './brokersApi'

/**
 * The Linked cases tab of the broker profile (E09-R01): every case where the broker is the policy's broker or the
 * Membership applicant, that the caller may see, newest first. A row opens the case.
 */
const props = defineProps<{ brokerId: string }>()

const list = useKeysetList<BrokerCaseItem>((cursor, signal) => listBrokerCases(props.brokerId, cursor, signal), [], { refusal: 'inline' })

const columns: readonly DataTableColumn[] = [
  { key: 'caseNumber', label: 'Case' },
  { key: 'caseType', label: 'Type' },
  { key: 'status', label: 'Status' },
  { key: 'assignee', label: 'Assignee' },
  { key: 'createdAt', label: 'Date created' },
]

function assigneeOf(row: BrokerCaseItem): string {
  return row.assigneeName ?? '–'
}
</script>

<template>
  <section aria-labelledby="broker-cases-title">
    <h2
      id="broker-cases-title"
      class="panel-title"
    >
      Linked cases
    </h2>
    <DataTable
      label="Cases linked to the broker"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: BrokerCaseItem) => row.id"
      :row-to="(row: BrokerCaseItem) => ({ name: 'case', params: { id: row.id } })"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No cases are linked to this broker yet."
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-caseNumber="{ row }">
        {{ row.caseNumber }}
      </template>
      <template #cell-caseType="{ row }">
        {{ typeLabel(row.caseType) }}
      </template>
      <template #cell-status="{ row }">
        <StatusPill
          :status="row.status"
          :label="statusLabel(row.status)"
          :tone="row.status === 'Completed' ? 'success' : row.status === 'InProgress' ? 'warning' : 'neutral'"
        />
        <span
          v-if="row.membershipOutcome !== null"
          class="outcome"
        >{{ row.membershipOutcome }}</span>
      </template>
      <template #cell-assignee="{ row }">
        {{ assigneeOf(row) }}
      </template>
      <template #cell-createdAt="{ row }">
        {{ formatDateTime(row.createdAt) }}
      </template>
    </DataTable>
  </section>
</template>

<style scoped>
.panel-title {
  margin: 0 0 0.75rem;
  font-size: 1.125rem;
}

.outcome {
  display: block;
  margin-top: 0.25rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}
</style>

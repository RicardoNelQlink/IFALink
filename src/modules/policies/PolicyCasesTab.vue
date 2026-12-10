<script setup lang="ts">
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import StatusPill from '../../components/StatusPill.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatDateTime } from '../admin/format'
import { statusLabel, typeLabel } from '../cases/casesApi'
import { listPolicyCases, type PolicyCaseItem } from './policiesApi'

/**
 * The Cases tab of the policy view (E03-R11, E03-AC07): every case linked to the policy that the caller may see,
 * newest first, with its type, status, assignee and the date it was created. A row opens the case.
 */
const props = defineProps<{ policyId: string }>()

const list = useKeysetList<PolicyCaseItem>((cursor, signal) => listPolicyCases(props.policyId, cursor, signal), [], { refusal: 'inline' })

const columns: readonly DataTableColumn[] = [
  { key: 'caseNumber', label: 'Case' },
  { key: 'caseType', label: 'Type' },
  { key: 'status', label: 'Status' },
  { key: 'assignee', label: 'Assignee' },
  { key: 'createdAt', label: 'Date created' },
]

function assigneeOf(row: PolicyCaseItem): string {
  return row.assigneeName ?? '–'
}
</script>

<template>
  <section aria-labelledby="policy-cases-title">
    <h2
      id="policy-cases-title"
      class="panel-title"
    >
      Cases
    </h2>
    <DataTable
      label="Cases of the policy"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: PolicyCaseItem) => row.id"
      :row-to="(row: PolicyCaseItem) => ({ name: 'case', params: { id: row.id } })"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No cases are linked to this policy yet."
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
</style>

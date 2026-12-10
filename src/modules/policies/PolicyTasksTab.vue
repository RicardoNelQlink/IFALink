<script setup lang="ts">
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import StatusPill from '../../components/StatusPill.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatDay } from '../admin/format'
import { listPolicyTasks, type PolicyTaskItem } from './policiesApi'

/**
 * The Tasks tab of the policy view (E03-R11): the tasks across the policy's cases. A row opens the task's case.
 * An SLA breach is shown in words as well as colour.
 */
const props = defineProps<{ policyId: string }>()

const list = useKeysetList<PolicyTaskItem>((cursor, signal) => listPolicyTasks(props.policyId, cursor, signal), [], { refusal: 'inline' })

const columns: readonly DataTableColumn[] = [
  { key: 'taskNumber', label: 'Task' },
  { key: 'title', label: 'Title' },
  { key: 'case', label: 'Case' },
  { key: 'status', label: 'Status' },
  { key: 'assignee', label: 'Assignee' },
  { key: 'dueDate', label: 'Due date' },
  { key: 'sla', label: 'SLA' },
]

const STATUS_LABELS: Readonly<Record<string, string>> = {
  NotYetStarted: 'Not Yet Started',
  InProgress: 'In Progress',
  Completed: 'Completed',
  Cancelled: 'Cancelled',
}

function assigneeOf(row: PolicyTaskItem): string {
  return row.assigneeName ?? '–'
}
</script>

<template>
  <section aria-labelledby="policy-tasks-title">
    <h2
      id="policy-tasks-title"
      class="panel-title"
    >
      Tasks
    </h2>
    <DataTable
      label="Tasks of the policy"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: PolicyTaskItem) => row.id"
      :row-to="(row: PolicyTaskItem) => ({ name: 'case', params: { id: row.caseId } })"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No tasks have been created on this policy's cases yet."
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-taskNumber="{ row }">
        {{ row.taskNumber }}
      </template>
      <template #cell-case="{ row }">
        {{ row.caseNumber }}
      </template>
      <template #cell-status="{ row }">
        <StatusPill
          :status="row.status"
          :label="STATUS_LABELS[row.status] ?? row.status"
          :tone="row.status === 'Completed' ? 'success' : row.status === 'InProgress' ? 'warning' : 'neutral'"
        />
      </template>
      <template #cell-assignee="{ row }">
        {{ assigneeOf(row) }}
      </template>
      <template #cell-dueDate="{ row }">
        {{ row.dueDate === null ? '–' : formatDay(row.dueDate) }}
      </template>
      <template #cell-sla="{ row }">
        <StatusPill
          v-if="row.isSlaBreached"
          status="SLA breached"
          tone="danger"
        />
        <span
          v-else
          class="sla-ok"
        >Within SLA</span>
      </template>
    </DataTable>
  </section>
</template>

<style scoped>
.panel-title {
  margin: 0 0 0.75rem;
  font-size: 1.125rem;
}

.sla-ok {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}
</style>

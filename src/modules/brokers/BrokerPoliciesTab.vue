<script setup lang="ts">
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import StatusPill from '../../components/StatusPill.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatDay } from '../admin/format'
import { clientName, policyStatusLabel, type PolicyListItem } from '../policies/policiesApi'
import { listBrokerPolicies } from './brokersApi'

/** The Policies tab of the broker profile (E09-R01): the broker's policies within the caller's scope. A row opens the policy. */
const props = defineProps<{ brokerId: string }>()

const list = useKeysetList<PolicyListItem>((cursor, signal) => listBrokerPolicies(props.brokerId, cursor, signal), [], { refusal: 'inline' })

const columns: readonly DataTableColumn[] = [
  { key: 'policyId', label: 'Policy ID' },
  { key: 'policyNumber', label: 'Policy number' },
  { key: 'client', label: 'Client' },
  { key: 'status', label: 'Status' },
  { key: 'dateSubmitted', label: 'Date submitted' },
]
</script>

<template>
  <section aria-labelledby="broker-policies-title">
    <h2
      id="broker-policies-title"
      class="panel-title"
    >
      Policies
    </h2>
    <DataTable
      label="Policies of the broker"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: PolicyListItem) => row.id"
      :row-to="(row: PolicyListItem) => ({ name: 'policy', params: { id: row.id } })"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="This broker has no policies yet."
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-policyId="{ row }">
        {{ row.policyIdDisplay }}
      </template>
      <template #cell-policyNumber="{ row }">
        {{ row.policyNumber ?? 'Not yet issued' }}
      </template>
      <template #cell-client="{ row }">
        {{ clientName({ initials: row.policyOwnerInitials, surname: row.policyOwnerSurname }, { initials: row.lifeAssuredInitials, surname: row.lifeAssuredSurname }) }}
      </template>
      <template #cell-status="{ row }">
        <StatusPill
          :status="row.status ?? ''"
          :label="policyStatusLabel(row.status)"
          tone="neutral"
        />
      </template>
      <template #cell-dateSubmitted="{ row }">
        {{ row.dateSubmitted === null ? '–' : formatDay(row.dateSubmitted) }}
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

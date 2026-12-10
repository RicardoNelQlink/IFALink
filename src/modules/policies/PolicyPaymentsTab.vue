<script setup lang="ts">
import { computed } from 'vue'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import StatusPill from '../../components/StatusPill.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { useSessionStore } from '../../stores/session'
import { formatDateTime, formatDay } from '../admin/format'
import { ntuReasonLabel } from '../cases/caseDetailApi'
import { formatRand, policyStatusLabel } from './policiesApi'
import { listPolicyPayments, paymentStatusLabel, type PaymentUpdateItem } from './paymentsApi'

/**
 * The Payments tab of the policy view (E03-R16): every payment update of the policy, newest first, with its amount, date,
 * payment status, the policy status it carried, Original Amount (fixed when the update was created), comment and lapse
 * fields. A user holding `payment.update` adds an update from here (E03-R14). The policy's current calculator outputs
 * (E16 section 8) arrive with the Commissions Calculator screen.
 */
const props = defineProps<{ policyId: string }>()

const session = useSessionStore()
const canAdd = computed(() => session.hasAnyPermission('payment.update'))
const list = useKeysetList<PaymentUpdateItem>((cursor, signal) => listPolicyPayments(props.policyId, cursor, signal), [], { refusal: 'inline' })

const columns: readonly DataTableColumn[] = [
  { key: 'paymentDate', label: 'Payment date' },
  { key: 'paymentAmount', label: 'Payment amount' },
  { key: 'paymentStatus', label: 'Payment status' },
  { key: 'policyStatus', label: 'Policy status' },
  { key: 'originalAmount', label: 'Original amount' },
  { key: 'comment', label: 'Comment' },
  { key: 'lapseAmount', label: 'Lapse amount' },
  { key: 'lapseDate', label: 'Lapse date' },
  { key: 'createdAt', label: 'Recorded' },
  ...(canAdd.value ? [{ key: 'actions', label: 'Actions' }] : []),
]

function policyStatusText(row: PaymentUpdateItem): string {
  const label = policyStatusLabel(row.policyStatus)
  if (row.ntuReasonCategory === null) {
    return label
  }
  return `${label}: ${ntuReasonLabel(row.ntuReasonCategory)}${row.ntuReasonText === null ? '' : ` (${row.ntuReasonText})`}`
}
</script>

<template>
  <section aria-labelledby="policy-payments-title">
    <div class="panel-head">
      <h2
        id="policy-payments-title"
        class="panel-title"
      >
        Payments
      </h2>
      <RouterLink
        v-if="canAdd"
        class="button"
        :to="{ name: 'policy-payment-new', params: { id: policyId } }"
      >
        Add payment update
      </RouterLink>
    </div>
    <DataTable
      label="Payment updates of the policy"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: PaymentUpdateItem) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No payment has been recorded for this policy yet."
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-paymentDate="{ row }">
        {{ row.paymentDate === null ? '–' : formatDay(row.paymentDate) }}
      </template>
      <template #cell-paymentAmount="{ row }">
        {{ formatRand(row.paymentAmount) }}
      </template>
      <template #cell-paymentStatus="{ row }">
        <StatusPill
          v-if="row.paymentStatus !== null"
          :status="row.paymentStatus"
          :label="paymentStatusLabel(row.paymentStatus)"
          :tone="row.paymentStatus === 'Ok' ? 'success' : 'warning'"
        />
        <template v-else>
          –
        </template>
      </template>
      <template #cell-policyStatus="{ row }">
        {{ policyStatusText(row) }}
      </template>
      <template #cell-originalAmount="{ row }">
        {{ formatRand(row.originalAmount) }}
      </template>
      <template #cell-comment="{ row }">
        {{ row.comment ?? '–' }}
      </template>
      <template #cell-lapseAmount="{ row }">
        {{ formatRand(row.lapseAmount) }}
      </template>
      <template #cell-lapseDate="{ row }">
        {{ row.lapseDate === null ? '–' : formatDay(row.lapseDate) }}
      </template>
      <template #cell-createdAt="{ row }">
        {{ formatDateTime(row.createdAt) }}
      </template>
      <template #cell-actions="{ row }">
        <RouterLink
          :to="{ name: 'policy-payment-edit', params: { id: policyId, paymentId: row.id } }"
          :aria-label="`Edit the payment update recorded ${formatDateTime(row.createdAt)}`"
        >
          Edit
        </RouterLink>
      </template>
    </DataTable>
  </section>
</template>

<style scoped>
.panel-head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 0.75rem;
}

.panel-title {
  margin: 0;
  font-size: 1.125rem;
}
</style>

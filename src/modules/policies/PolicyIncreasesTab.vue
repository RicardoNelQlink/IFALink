<script setup lang="ts">
import { percentFromFraction } from '../../format/percent'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatDateTime, formatDay } from '../admin/format'
import { formatRand, listPolicyIncreases, type PolicyIncreaseFigures, type PolicyIncreaseItem } from './policiesApi'

/**
 * The Increase history tab of the policy view (E03-R12): each submitted increase of the policy, newest first, with its
 * Increase case, the fields it changed with their values before and after, the date the increase commences and when it was
 * captured. A row opens its case.
 */
const props = defineProps<{ policyId: string }>()

const list = useKeysetList<PolicyIncreaseItem>((cursor, signal) => listPolicyIncreases(props.policyId, cursor, signal), [], { refusal: 'inline' })

const columns: readonly DataTableColumn[] = [
  { key: 'caseNumber', label: 'Case' },
  { key: 'changes', label: 'Changed' },
  { key: 'increaseCommencementDate', label: 'Increase commences' },
  { key: 'capturedAt', label: 'Captured' },
]

const LABELS: Readonly<Record<keyof PolicyIncreaseFigures, string>> = {
  monthlyPremium: 'Monthly premium',
  annualPremium: 'Annual premium',
  singleInvestmentAmount: 'Single investment / lump sum',
  sumAssured: 'Sum assured or cover',
  escalationPct: 'Escalation %',
}

function isFigure(code: string): code is keyof PolicyIncreaseFigures {
  return code in LABELS
}

function valueText(key: keyof PolicyIncreaseFigures, value: number | null): string {
  if (value === null) {
    return '–'
  }
  return key === 'escalationPct' ? (percentFromFraction(value, { maxDecimals: 4 }) ?? '–') : formatRand(value)
}

/** Each changed field as "label: before to after", in screen order. */
function changesOf(row: PolicyIncreaseItem): string[] {
  return row.changedFields.filter(isFigure).map((key) => `${LABELS[key]}: ${valueText(key, row.before[key])} to ${valueText(key, row.after[key])}`)
}
</script>

<template>
  <section aria-labelledby="policy-increases-title">
    <h2
      id="policy-increases-title"
      class="panel-title"
    >
      Increase history
    </h2>
    <DataTable
      label="Increases of the policy"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: PolicyIncreaseItem) => row.id"
      :row-to="(row: PolicyIncreaseItem) => (row.caseId === null ? undefined : { name: 'case', params: { id: row.caseId } })"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No increase has been recorded for this policy yet."
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-caseNumber="{ row }">
        {{ row.caseNumber ?? '–' }}
      </template>
      <template #cell-changes="{ row }">
        <ul
          v-if="changesOf(row).length > 0"
          class="changes"
        >
          <li
            v-for="change in changesOf(row)"
            :key="change"
          >
            {{ change }}
          </li>
        </ul>
        <template v-else>
          No value changed
        </template>
      </template>
      <template #cell-increaseCommencementDate="{ row }">
        {{ row.increaseCommencementDate === null ? '–' : formatDay(row.increaseCommencementDate) }}
      </template>
      <template #cell-capturedAt="{ row }">
        {{ formatDateTime(row.capturedAt) }}
      </template>
    </DataTable>
  </section>
</template>

<style scoped>
.panel-title {
  margin: 0 0 0.75rem;
  font-size: 1.125rem;
}

.changes {
  margin: 0;
  padding-left: 1rem;
}
</style>

<script setup lang="ts">
import { computed } from 'vue'
import { formatRand } from '../policies/policiesApi'
import { reconciliationRows } from './reportingLabels'
import type { ReportingReconciliation } from './tenantReportingApi'

/**
 * One reconciliation of a tenant's reporting tables with the operational tables (ADR-0060 decision 5, frame 61l): for each
 * reporting table its row count and each money column's total, operational against reporting, with the difference. A count
 * row also says how many rows are missing, not up to date or without a source row, where any are.
 */
const props = defineProps<{
  reconciliation: ReportingReconciliation
  /** The table's caption, read by screen readers. */
  caption: string
}>()

const rows = computed(() => reconciliationRows(props.reconciliation))

function count(value: number): string {
  return value.toLocaleString('en-ZA')
}
</script>

<template>
  <div class="reconciliation">
    <table class="reconciliation__table">
      <caption class="sr-only">
        {{ caption }}
      </caption>
      <thead>
        <tr>
          <th scope="col">
            Check
          </th>
          <th scope="col">
            Operational tables
          </th>
          <th scope="col">
            Reporting tables
          </th>
          <th scope="col">
            Difference
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.key"
          :class="{ 'reconciliation__row--differs': row.differs }"
        >
          <th scope="row">
            {{ row.label }}
            <span
              v-if="row.detail !== null"
              class="reconciliation__detail"
            >{{ row.detail }}</span>
          </th>
          <td>{{ row.kind === 'count' ? count(row.source) : formatRand(row.source) }}</td>
          <td>{{ row.kind === 'count' ? count(row.reporting) : formatRand(row.reporting) }}</td>
          <td class="reconciliation__difference">
            {{ row.kind === 'count' ? count(row.difference) : formatRand(row.difference) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.reconciliation {
  overflow-x: auto;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
}

.reconciliation__table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9375rem;
}

.reconciliation__table th,
.reconciliation__table td {
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  vertical-align: top;
}

.reconciliation__table tbody tr:last-child th,
.reconciliation__table tbody tr:last-child td {
  border-bottom: 0;
}

.reconciliation__table thead th {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.reconciliation__table tbody th {
  font-weight: 400;
}

.reconciliation__detail {
  display: block;
  color: var(--status-danger);
  font-size: 0.8125rem;
}

.reconciliation__row--differs .reconciliation__difference {
  color: var(--status-danger);
  font-weight: 600;
}
</style>

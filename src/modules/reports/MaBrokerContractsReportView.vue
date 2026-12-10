<script setup lang="ts">
import { formatCount } from '../../format/count'
import { computed, reactive, watch } from 'vue'
import PageHeader from '../../components/PageHeader.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ViewState from '../../components/ViewState.vue'
import FiguresAsAt from './FiguresAsAt.vue'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import ReportDataAsAt from './ReportDataAsAt.vue'
import ReportExportButton from './ReportExportButton.vue'
import ReportFreshnessNotice from './ReportFreshnessNotice.vue'
import ReportRefreshButton from './ReportRefreshButton.vue'
import ReportsNav from './ReportsNav.vue'
import { fetchMaBrokerContracts, maBrokerContractsExportPath, type MaBrokerContractsFilters, type MaBrokerContractsReport, type MaBrokerContractsRow } from './reportsApi'
import { useReportFilters } from './useReportFilters'
import { useReportFreshness } from './useReportFreshness'

/**
 * Report 1, MA vs Broker Contracts vs Brokers (frame 59a; E12 section 2.1): for each Marketing Assistant the broker
 * contracts under each active product provider and in total, and the active brokers supported, each with a totals row.
 * The filters are chosen and then applied; the applied ones live in the route query. The API applies the caller's scope
 * and decides who may open the report (E12-R05); the export holds what the screen shows.
 */
const NO_MA = 'No Marketing Assistant'

const { filters, apply } = useReportFilters<MaBrokerContractsFilters & Record<string, string>>(['asAt', 'branchId', 'maStaffId'])
const draft = reactive<MaBrokerContractsFilters>({ ...filters.value })
watch(filters, (applied) => Object.assign(draft, applied))

const lookups = useLookupOptions(() => ['branches', 'staff:MarketingAssistant'])

const report = useApiQuery<MaBrokerContractsReport>((signal) => fetchMaBrokerContracts(filters.value, signal), {
  watch: [filters],
  isEmpty: (data) => data.rows.length === 0,
})

// "Data as at", the out-of-date notice and "Refresh report" (frames 59n to 59q, ADR-0060 decisions 2 and 3).
const freshness = useReportFreshness(() => void report.reload())

const data = computed(() => report.data.value)
const showOther = computed(() => (data.value?.totals.otherProviderContracts ?? 0) > 0)
const exportPath = computed(() => maBrokerContractsExportPath(filters.value))
const filtered = computed(() => Object.values(filters.value).some((value) => value !== ''))

function name(row: MaBrokerContractsRow): string {
  return row.maName ?? NO_MA
}

function key(row: MaBrokerContractsRow): string {
  return row.maStaffId ?? 'none'
}

function clear(): void {
  apply({ asAt: '', branchId: '', maStaffId: '' })
}
</script>

<template>
  <PageHeader
    title="Report 1: MA vs Broker Contracts vs Brokers"
    :breadcrumb="[{ label: 'Reports', to: '/reports' }, { label: 'Report 1' }]"
  >
    <template #subtitle>
      <ReportDataAsAt :freshness="freshness" />
    </template>
    <template #actions>
      <ReportRefreshButton :freshness="freshness" />
      <ReportExportButton
        v-if="report.state.value === 'data'"
        :path="exportPath"
        file-name="ma-broker-contracts.xlsx"
      />
    </template>
  </PageHeader>
  <div class="page-body report">
    <ReportsNav current="ma-broker-contracts" />
    <div class="report__main">
      <ReportFreshnessNotice :freshness="freshness" />
      <form
        class="report__filters"
        aria-label="Report filters"
        @submit.prevent="apply({ ...draft })"
      >
        <TextInput
          v-model="draft.asAt"
          label="Contracts as at"
          type="date"
        />
        <SelectInput
          v-model="draft.branchId"
          label="Branch"
          :options="lookups.optionsFor('branches', 'All in your scope')"
        />
        <SelectInput
          v-model="draft.maStaffId"
          label="Marketing Assistant"
          :options="lookups.optionsFor('staff:MarketingAssistant', 'All')"
        />
        <button
          type="submit"
          class="button button--primary report__apply"
        >
          Apply
        </button>
      </form>
      <ViewState
        :state="report.state.value"
        :error-message="report.error.value?.title"
        :error-status="report.error.value?.status"
        :correlation-id="report.error.value?.correlationId ?? undefined"
        empty-message="There are no broker contracts or brokers for these filters within your scope."
        @retry="report.reload"
      >
        <template #empty-note>
          <p class="view-state__message">
            <FiguresAsAt :figures-as-at="data?.figuresAsAt ?? null" />
          </p>
        </template>
        <template #empty-action>
          <button
            v-if="filtered"
            type="button"
            class="button"
            @click="clear"
          >
            Clear the filters
          </button>
        </template>
        <template v-if="data !== null">
          <div class="report__section">
            <h2 class="report__heading">
              Broker contracts per Marketing Assistant, by product provider
            </h2>
          </div>
          <WideTableContainer label="Broker contracts per Marketing Assistant, by product provider">
            <table class="report-table">
              <thead>
                <tr>
                  <th scope="col">
                    Marketing Assistant
                  </th>
                  <th
                    v-for="provider in data.providers"
                    :key="provider.productProviderId"
                    scope="col"
                    class="report-table__number"
                  >
                    {{ provider.name }}
                  </th>
                  <th
                    v-if="showOther"
                    scope="col"
                    class="report-table__number"
                  >
                    Other providers
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Total contracts
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in data.rows"
                  :key="key(row)"
                >
                  <th scope="row">
                    {{ name(row) }}
                  </th>
                  <td
                    v-for="(count, index) in row.contractsByProvider"
                    :key="data.providers[index]?.productProviderId ?? index"
                    class="report-table__number"
                  >
                    {{ formatCount(count) }}
                  </td>
                  <td
                    v-if="showOther"
                    class="report-table__number"
                  >
                    {{ formatCount(row.otherProviderContracts) }}
                  </td>
                  <td class="report-table__number report-table__total">
                    {{ formatCount(row.totalContracts) }}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">
                    Total
                  </th>
                  <td
                    v-for="(count, index) in data.totals.contractsByProvider"
                    :key="data.providers[index]?.productProviderId ?? index"
                    class="report-table__number"
                  >
                    {{ formatCount(count) }}
                  </td>
                  <td
                    v-if="showOther"
                    class="report-table__number"
                  >
                    {{ formatCount(data.totals.otherProviderContracts) }}
                  </td>
                  <td class="report-table__number">
                    {{ formatCount(data.totals.totalContracts) }}
                  </td>
                </tr>
              </tfoot>
            </table>
          </WideTableContainer>
          <p class="report__note">
            Contracts of every status are counted, terminated included. The columns are the organisation's active product providers.
          </p>
          <div class="report__section">
            <h2 class="report__heading">
              Brokers supported by each Marketing Assistant
            </h2>
            <p class="report__as-at">
              Active brokers
            </p>
          </div>
          <WideTableContainer label="Brokers supported by each Marketing Assistant">
            <table class="report-table">
              <thead>
                <tr>
                  <th scope="col">
                    Marketing Assistant
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Brokers supported
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in data.rows"
                  :key="key(row)"
                >
                  <th scope="row">
                    {{ name(row) }}
                  </th>
                  <td class="report-table__number">
                    {{ formatCount(row.brokers) }}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">
                    Total
                  </th>
                  <td class="report-table__number">
                    {{ formatCount(data.totals.brokers) }}
                  </td>
                </tr>
              </tfoot>
            </table>
          </WideTableContainer>
        </template>
      </ViewState>
    </div>
  </div>
</template>

<style scoped>
.report {
  display: grid;
  grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.report__main {
  min-width: 0;
}

.report__filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)) auto;
  gap: 0.75rem 1rem;
  align-items: end;
  margin-bottom: 1rem;
}

.report__apply {
  justify-self: start;
}

.report__section {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: baseline;
  justify-content: space-between;
  margin: 1rem 0 0.75rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-subtle);
}

.report__heading {
  margin: 0;
  font-size: 1rem;
}

.report__as-at,
.report__note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.report__note {
  margin-top: 0.75rem;
}

.report-table th,
.report-table td {
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
}

.report-table thead th {
  color: var(--text-muted);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.report-table tbody th {
  font-weight: 400;
}

.report-table .report-table__number {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.report-table__total,
.report-table tfoot th,
.report-table tfoot td {
  font-weight: 600;
}

.report-table tfoot th,
.report-table tfoot td {
  border-bottom: 0;
}

@media (max-width: 60rem) {
  .report {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

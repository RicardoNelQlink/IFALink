<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import SelectInput from '../../components/SelectInput.vue'
import StatusPill from '../../components/StatusPill.vue'
import TextInput from '../../components/TextInput.vue'
import ViewState from '../../components/ViewState.vue'
import FiguresAsAt from './FiguresAsAt.vue'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { formatDay } from '../admin/format'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import { formatRand, policyStatusLabel } from '../policies/policiesApi'
import ReportBarChart from './ReportBarChart.vue'
import ReportPager from './ReportPager.vue'
import ReportSection from './ReportSection.vue'
import ReportShell from './ReportShell.vue'
import { fetchReport, formatPercentage, reportExportPath, WHTOB_PATH, whtobCategoryLabel, type WhtobMonth, type WhtobReport } from './reportsApi'
import { useReportFilters } from './useReportFilters'

/**
 * Report 4, WHTOB (frame 59d; E12 section 2.4): for the twelve months ending on a date, by submission month, the
 * annualised value submitted and issued, the business lost by category and the value lapsed; the business-lost table of
 * the twelve months; and the issued value by the months from submission to issue, as a chart and as a table.
 */
interface Filters extends Record<string, string> {
  endDate: string
  branchId: string
  productProviderId: string
  /** Drill-down: the submission month and measure (Submitted or Issued) whose applications are listed, and their page. */
  listMonth: string
  listMeasure: string
  page: string
}

const STRONG = new Set(['Unissued', 'TotalBusinessLost'])

const { filters, apply } = useReportFilters<Filters>(['endDate', 'branchId', 'productProviderId', 'listMonth', 'listMeasure', 'page'])
const draft = reactive<Filters>({ ...filters.value })
watch(filters, (applied) => Object.assign(draft, applied))

const lookups = useLookupOptions(() => ['branches', 'providers'])

const report = useApiQuery<WhtobReport>((signal) => fetchReport<WhtobReport>(WHTOB_PATH, filters.value, signal), {
  watch: [filters],
  isEmpty: (data) => data.totals.submitted === 0,
})

const data = computed(() => report.data.value)
const exportPath = computed(() => (report.state.value === 'data' ? reportExportPath(WHTOB_PATH, filters.value) : null))
const chart = computed(() => {
  const months = data.value?.issuedByMonth ?? []
  return {
    categories: months.map((item) => `M${String(item.monthValue)}`),
    series: [{ name: 'Share of the issued value', values: months.map((item) => item.percentage ?? 0), tone: 'primary' as const }],
  }
})

function applyDraft(): void {
  apply({ ...draft, listMonth: '', listMeasure: '', page: '' })
}

/** The link from a month's submitted or issued figure to the applications behind it (E12 section 2.6), listed below. */
function drill(month: string, measure: '' | 'Submitted' | 'Issued'): RouteLocationRaw {
  const query = Object.fromEntries(Object.entries({ ...filters.value, listMonth: month, listMeasure: measure, page: '' }).filter(([, value]) => value !== ''))
  return { query, hash: '#applications' }
}

function go(page: number): void {
  apply({ ...filters.value, page: page <= 1 ? '' : String(page) })
}

/** "Jun 2026" from the first day of the month. */
function monthLabel(month: string): string {
  return formatDay(month).slice(3)
}

function cells(month: WhtobMonth): string[] {
  return [
    formatRand(month.submitted),
    formatRand(month.issued),
    formatPercentage(month.issuedPercentage),
    formatRand(month.unissued),
    formatRand(month.ntuOther),
    formatRand(month.ntuDeclined),
    formatRand(month.ntuFallOff),
    formatRand(month.lapsed),
  ]
}
</script>

<template>
  <ReportShell
    code="whtob"
    :export-path="exportPath"
    @apply="applyDraft"
    @refreshed="report.reload"
  >
    <template #filters>
      <TextInput
        v-model="draft.endDate"
        label="12 months ending"
        type="date"
      />
      <SelectInput
        v-model="draft.branchId"
        label="Branch"
        :options="lookups.optionsFor('branches', 'All in your scope')"
      />
      <SelectInput
        v-model="draft.productProviderId"
        label="Provider"
        :options="lookups.optionsFor('providers', 'All')"
      />
    </template>
    <ViewState
      :state="report.state.value"
      :error-message="report.error.value?.title"
      :error-status="report.error.value?.status"
      :correlation-id="report.error.value?.correlationId ?? undefined"
      empty-message="No business was submitted in these twelve months within your scope."
      @retry="report.reload"
    >
      <template #empty-note>
        <p class="view-state__message">
          <FiguresAsAt :figures-as-at="data?.figuresAsAt ?? null" />
        </p>
      </template>
      <template v-if="data !== null">
        <ReportSection
          heading="Submitted and issued value by submission month (annualised premium)"
        />
        <p class="report-note">
          Business submitted from {{ formatDay(data.from) }} to {{ formatDay(data.to) }}.
        </p>
        <WideTableContainer label="Submitted and issued value by submission month">
          <table class="report-table">
            <thead>
              <tr>
                <th scope="col">
                  Submission month
                </th>
                <th
                  v-for="heading in ['Submitted (A)', 'Issued (B)', 'B/A', 'Un-issued', 'NTU Other', 'NTU Declined', 'NTU Fall-Off', 'Lapsed (L)']"
                  :key="heading"
                  scope="col"
                  class="report-table__number"
                >
                  {{ heading }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="month in data.months"
                :key="month.month"
              >
                <th scope="row">
                  {{ monthLabel(month.month) }}
                </th>
                <td
                  v-for="(cell, index) in cells(month)"
                  :key="index"
                  class="report-table__number"
                >
                  <RouterLink
                    v-if="index < 2 && (index === 0 ? month.submitted : month.issued) > 0"
                    :to="drill(month.month, index === 0 ? 'Submitted' : 'Issued')"
                    :aria-label="`${cell} ${index === 0 ? 'submitted' : 'issued'} in ${monthLabel(month.month)}: list the applications`"
                  >
                    {{ cell }}
                  </RouterLink>
                  <template v-else>
                    {{ cell }}
                  </template>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">
                  Total
                </th>
                <td
                  v-for="(cell, index) in cells(data.totals)"
                  :key="index"
                  class="report-table__number"
                >
                  {{ cell }}
                </td>
              </tr>
            </tfoot>
          </table>
        </WideTableContainer>
        <template v-if="data.drill">
          <ReportSection
            id="applications"
            :heading="`Applications ${data.drill.issued ? 'issued' : 'submitted'}, submission month ${monthLabel(data.drill.month)}`"
            :note="`${data.drill.count} applications`"
          />
          <p class="report-note">
            <RouterLink :to="drill('', '')">
              Close the list of applications
            </RouterLink>
          </p>
          <WideTableContainer label="Applications behind the figure">
            <table class="report-table">
              <thead>
                <tr>
                  <th scope="col">
                    Policy ID
                  </th>
                  <th scope="col">
                    Application
                  </th>
                  <th scope="col">
                    Policy number
                  </th>
                  <th scope="col">
                    Product provider
                  </th>
                  <th scope="col">
                    Broker
                  </th>
                  <th scope="col">
                    Date submitted
                  </th>
                  <th scope="col">
                    Date accepted
                  </th>
                  <th scope="col">
                    Status
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Value
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(item, index) in data.drill.applications"
                  :key="`${item.policyId}:${item.isIncrease}:${index}`"
                >
                  <th scope="row">
                    <RouterLink :to="{ name: 'policy', params: { id: item.policyId } }">
                      {{ item.policyNo }}
                    </RouterLink>
                  </th>
                  <td>
                    <StatusPill
                      v-if="item.isIncrease"
                      status="Increase"
                      tone="info"
                    />
                    <template v-else>
                      Policy
                    </template>
                  </td>
                  <td>{{ item.policyNumber }}</td>
                  <td>{{ item.productProvider }}</td>
                  <td>{{ item.broker }}</td>
                  <td>{{ formatDay(item.dateSubmitted) }}</td>
                  <td>{{ item.dateAccepted === null ? '' : formatDay(item.dateAccepted) }}</td>
                  <td>{{ policyStatusLabel(item.status) }}</td>
                  <td class="report-table__number">
                    {{ formatRand(item.value) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </WideTableContainer>
          <ReportPager
            :page="data.drill.page"
            :page-size="data.drill.pageSize"
            :total="data.drill.count"
            noun="applications"
            @go="go"
          />
        </template>
        <div class="report-split whtob__lower">
          <WideTableContainer label="Business lost in the twelve months">
            <table class="report-table">
              <thead>
                <tr>
                  <th scope="col">
                    Business lost (12 months)
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Value
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Category %
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in data.businessLost"
                  :key="item.code"
                  :class="{ 'report-table__strong': STRONG.has(item.code) }"
                >
                  <th
                    scope="row"
                    :class="{ 'report-table__strong': STRONG.has(item.code) }"
                  >
                    {{ whtobCategoryLabel(item.code) }}
                  </th>
                  <td class="report-table__number">
                    {{ formatRand(item.value) }}
                  </td>
                  <td class="report-table__number">
                    {{ formatPercentage(item.percentage) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </WideTableContainer>
          <div class="report-card">
            <h2 class="report-card__heading">
              Issued value by months after submission
            </h2>
            <ReportBarChart
              label="Bar chart of the share of the issued value by the number of months from submission to issue; the same figures are in the table below it."
              :categories="chart.categories"
              :series="chart.series"
              suffix="%"
            />
            <table class="report-table">
              <caption class="sr-only">
                Issued value by months after submission
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    Month
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Issued value
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Share
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in data.issuedByMonth"
                  :key="item.monthValue"
                >
                  <th scope="row">
                    M{{ item.monthValue }}
                  </th>
                  <td class="report-table__number">
                    {{ formatRand(item.value) }}
                  </td>
                  <td class="report-table__number">
                    {{ formatPercentage(item.percentage) }}
                  </td>
                </tr>
              </tbody>
            </table>
            <p class="report-note">
              Month 1 is the submission month; month 10 holds every later month.
            </p>
          </div>
        </div>
        <p class="report-note">
          Value is the annualised premium: monthly premium × 12 for recurring premiums; single investments at face value. Category % is the category value ÷ the submitted value × 100. Select a submitted or issued figure to list the applications behind it.
        </p>
      </template>
    </ViewState>
  </ReportShell>
</template>

<style scoped>
.whtob__lower {
  margin-top: 1rem;
}
</style>

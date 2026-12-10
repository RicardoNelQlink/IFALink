<script setup lang="ts">
import { formatCount } from '../../format/count'
import { percentFromValue } from '../../format/percent'
import { computed, reactive, watch } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ViewState from '../../components/ViewState.vue'
import FiguresAsAt from './FiguresAsAt.vue'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { formatDay, formatInstantDay } from '../admin/format'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import { statusLabel, typeLabel } from '../cases/casesApi'
import ReportBarChart from './ReportBarChart.vue'
import ReportPager from './ReportPager.vue'
import ReportSection from './ReportSection.vue'
import ReportShell from './ReportShell.vue'
import { categoryLabel, fetchReport, reportExportPath, TASKS_NEW_BUSINESS_PATH, type TasksNewBusinessReport } from './reportsApi'
import { useReportFilters } from './useReportFilters'

/**
 * Report 2, Tasks New Business vs Servicing (frame 59b; E12 section 2.2): the cases created in the period by category,
 * completed and open, the New Business percentage, a chart of the same figures, and the cases of the period a page at a
 * time. The filters are chosen and then applied; the applied ones, with the page, live in the route query. The API
 * applies the caller's scope and decides who may open the report (E12-R05).
 */
interface Filters extends Record<string, string> {
  from: string
  to: string
  branchId: string
  productProviderId: string
  caseType: string
  page: string
  /** Drill-down: the category and state (Completed or Open) whose cases the list holds. */
  listCaseType: string
  listState: string
}

const CATEGORY_OPTIONS = [
  { value: '', label: 'All' },
  { value: 'Servicing', label: 'Existing Business (Servicing)' },
  { value: 'Increase', label: 'Increase' },
  { value: 'NewBusiness', label: 'New Business' },
  { value: 'Quotes', label: 'Quotes' },
]

const { filters, apply } = useReportFilters<Filters>(['from', 'to', 'branchId', 'productProviderId', 'caseType', 'page', 'listCaseType', 'listState'])
const draft = reactive<Filters>({ ...filters.value })
watch(filters, (applied) => Object.assign(draft, applied))

const lookups = useLookupOptions(() => ['branches', 'providers'])

const report = useApiQuery<TasksNewBusinessReport>((signal) => fetchReport<TasksNewBusinessReport>(TASKS_NEW_BUSINESS_PATH, filters.value, signal), {
  watch: [filters],
  isEmpty: (data) => data.totals.total === 0,
})

const data = computed(() => report.data.value)
const exportPath = computed(() => (report.state.value === 'data' ? reportExportPath(TASKS_NEW_BUSINESS_PATH, filters.value) : null))
const percentage = computed(() => {
  const value = data.value?.newBusinessPercentage
  return percentFromValue(value, { decimals: 2 })
})
const chart = computed(() => {
  const categories = data.value?.categories ?? []
  return {
    categories: categories.map((item) => (item.caseType === 'Servicing' ? 'Existing' : categoryLabel(item.caseType))),
    series: [
      { name: 'Completed', values: categories.map((item) => item.completed), tone: 'primary' as const },
      { name: 'Open', values: categories.map((item) => item.open), tone: 'secondary' as const },
    ],
  }
})

function applyDraft(): void {
  apply({ ...draft, page: '', listCaseType: '', listState: '' })
}

/** The link from a figure to the cases behind it (E12 section 2.6): the list below, narrowed to the category and state. */
function drill(caseType: string, state: '' | 'Completed' | 'Open'): RouteLocationRaw {
  const query = Object.fromEntries(Object.entries({ ...filters.value, page: '', listCaseType: caseType, listState: state }).filter(([, value]) => value !== ''))
  return { query, hash: '#cases' }
}

const listHeading = computed(() => {
  const applied = filters.value
  if (applied.listCaseType === '' && applied.listState === '') {
    return 'Cases in the period'
  }
  const category = applied.listCaseType === '' ? 'All categories' : categoryLabel(applied.listCaseType)
  return `Cases in the period: ${category}${applied.listState === '' ? '' : `, ${applied.listState.toLowerCase()}`}`
})
const drilled = computed(() => filters.value.listCaseType !== '' || filters.value.listState !== '')

function go(page: number): void {
  apply({ ...filters.value, page: page <= 1 ? '' : String(page) })
}
</script>

<template>
  <ReportShell
    code="tasks-new-business-servicing"
    :export-path="exportPath"
    @apply="applyDraft"
    @refreshed="report.reload"
  >
    <template #filters>
      <TextInput
        v-model="draft.from"
        label="Period from"
        type="date"
      />
      <TextInput
        v-model="draft.to"
        label="Period to"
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
      <SelectInput
        v-model="draft.caseType"
        label="Case type"
        :options="CATEGORY_OPTIONS"
      />
    </template>
    <ViewState
      :state="report.state.value"
      :error-message="report.error.value?.title"
      :error-status="report.error.value?.status"
      :correlation-id="report.error.value?.correlationId ?? undefined"
      empty-message="No case of the four categories was created in this period within your scope."
      @retry="report.reload"
    >
      <template #empty-note>
        <p class="view-state__message">
          <FiguresAsAt :figures-as-at="data?.figuresAsAt ?? null" />
        </p>
      </template>
      <template v-if="data !== null">
        <ReportSection
          heading="Cases by category (cancelled cases are not counted)"
        />
        <p class="report-note">
          Cases created from {{ formatDay(data.from) }} to {{ formatDay(data.to) }}.
        </p>
        <p
          v-if="percentage !== null"
          class="percentage"
        >
          <span class="percentage__label">New Business percentage</span>
          <strong class="percentage__value">{{ percentage }}</strong>
          <span class="percentage__note">
            (New Business + Increase {{ formatCount(data.newBusinessActivity) }}) ÷ all cases of the four categories {{ formatCount(data.totals.total) }}
          </span>
        </p>
        <div class="report-split">
          <WideTableContainer label="Cases by category">
            <table class="report-table">
              <thead>
                <tr>
                  <th scope="col">
                    Category
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Completed
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Open
                  </th>
                  <th
                    scope="col"
                    class="report-table__number"
                  >
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in data.categories"
                  :key="item.caseType"
                >
                  <th scope="row">
                    {{ categoryLabel(item.caseType) }}
                  </th>
                  <td class="report-table__number">
                    <RouterLink
                      :to="drill(item.caseType, 'Completed')"
                      :aria-label="`${item.completed} completed ${categoryLabel(item.caseType)} cases: list them`"
                    >
                      {{ formatCount(item.completed) }}
                    </RouterLink>
                  </td>
                  <td class="report-table__number">
                    <RouterLink
                      :to="drill(item.caseType, 'Open')"
                      :aria-label="`${item.open} open ${categoryLabel(item.caseType)} cases: list them`"
                    >
                      {{ formatCount(item.open) }}
                    </RouterLink>
                  </td>
                  <td class="report-table__number">
                    <RouterLink
                      :to="drill(item.caseType, '')"
                      :aria-label="`${item.total} ${categoryLabel(item.caseType)} cases: list them`"
                    >
                      {{ formatCount(item.total) }}
                    </RouterLink>
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">
                    Total
                  </th>
                  <td class="report-table__number">
                    {{ formatCount(data.totals.completed) }}
                  </td>
                  <td class="report-table__number">
                    {{ formatCount(data.totals.open) }}
                  </td>
                  <td class="report-table__number">
                    {{ formatCount(data.totals.total) }}
                  </td>
                </tr>
              </tfoot>
            </table>
          </WideTableContainer>
          <div class="report-card">
            <h2 class="report-card__heading">
              Cases by category
            </h2>
            <ReportBarChart
              label="Bar chart of completed and open cases by category; the same figures are in the table beside it."
              :categories="chart.categories"
              :series="chart.series"
            />
            <p class="report-note">
              The same figures are in the table beside the chart.
            </p>
          </div>
        </div>
        <ReportSection
          id="cases"
          :heading="listHeading"
          :note="`${formatCount(data.caseCount)} cases`"
        />
        <p
          v-if="drilled"
          class="report-note"
        >
          <RouterLink :to="drill('', '')">
            Show all the cases of the period
          </RouterLink>
        </p>
        <WideTableContainer label="Cases in the period">
          <table class="report-table">
            <thead>
              <tr>
                <th scope="col">
                  Case ID
                </th>
                <th scope="col">
                  Case title
                </th>
                <th scope="col">
                  Product provider
                </th>
                <th scope="col">
                  Broker
                </th>
                <th scope="col">
                  BC
                </th>
                <th scope="col">
                  MA
                </th>
                <th scope="col">
                  Case status
                </th>
                <th scope="col">
                  Case type
                </th>
                <th scope="col">
                  Date created
                </th>
                <th scope="col">
                  Completion date
                </th>
                <th scope="col">
                  Description
                </th>
                <th scope="col">
                  Submit application
                </th>
                <th scope="col">
                  Policy number
                </th>
                <th scope="col">
                  Policy ID
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in data.cases"
                :key="item.caseId"
              >
                <th scope="row">
                  <RouterLink :to="{ name: 'case', params: { id: item.caseId } }">
                    {{ item.caseNumber }}
                  </RouterLink>
                </th>
                <td>{{ item.title }}</td>
                <td>{{ item.productProvider }}</td>
                <td>{{ item.broker }}</td>
                <td>{{ item.brokerConsultant }}</td>
                <td>{{ item.marketingAssistant }}</td>
                <td>{{ statusLabel(item.status) }}</td>
                <td>{{ typeLabel(item.caseType) }}</td>
                <td>{{ formatInstantDay(item.createdAt) }}</td>
                <td>{{ item.completedAt === null ? '' : formatInstantDay(item.completedAt) }}</td>
                <td>{{ item.description }}</td>
                <td>{{ item.submittedOn === null ? '' : formatDay(item.submittedOn) }}</td>
                <td>{{ item.policyNumber }}</td>
                <td>{{ item.policyNo }}</td>
              </tr>
            </tbody>
          </table>
        </WideTableContainer>
        <ReportPager
          :page="data.page"
          :page-size="data.pageSize"
          :total="data.caseCount"
          noun="cases"
          @go="go"
        />
        <p class="report-note">
          Select a figure or a case ID to open it.
        </p>
      </template>
    </ViewState>
  </ReportShell>
</template>

<style scoped>
.percentage {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: baseline;
  margin: 0.75rem 0 1rem;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-card);
  background: var(--accent-soft);
}

.percentage__label {
  color: var(--accent-text);
  font-weight: 600;
}

.percentage__value {
  color: var(--accent-text);
  font-size: 1.5rem;
}

.percentage__note {
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>

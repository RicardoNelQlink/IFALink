<script setup lang="ts">
import { formatCount } from '../../format/count'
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
import { CASE_TYPE_OPTIONS, statusLabel, typeLabel } from '../cases/casesApi'
import ReportBarChart from './ReportBarChart.vue'
import ReportPager from './ReportPager.vue'
import ReportSection from './ReportSection.vue'
import ReportShell from './ReportShell.vue'
import { fetchReport, reportExportPath, TASK_COMPLETION_PATH, type TaskCompletionReport } from './reportsApi'
import { useReportFilters } from './useReportFilters'

/**
 * Report 5, Task Completion (frame 59e; E12 section 2.5): the cases completed in the period by product provider and case
 * type with their average business days to complete, a chart of the average by case type, and the completed cases a
 * page at a time, each with its Days to Complete.
 */
interface Filters extends Record<string, string> {
  from: string
  to: string
  productProviderId: string
  caseType: string
  page: string
  /** Drill-down: the provider and case type whose completed cases the list holds. */
  listProductProviderId: string
  listCaseType: string
}

const TYPE_OPTIONS = CASE_TYPE_OPTIONS.map((option) => (option.value === '' ? { value: '', label: 'All' } : { value: option.value, label: option.label }))

const { filters, apply } = useReportFilters<Filters>(['from', 'to', 'productProviderId', 'caseType', 'page', 'listProductProviderId', 'listCaseType'])
const draft = reactive<Filters>({ ...filters.value })
watch(filters, (applied) => Object.assign(draft, applied))

const lookups = useLookupOptions(() => ['providers'])

const report = useApiQuery<TaskCompletionReport>((signal) => fetchReport<TaskCompletionReport>(TASK_COMPLETION_PATH, filters.value, signal), {
  watch: [filters],
  isEmpty: (data) => data.completed === 0,
})

const data = computed(() => report.data.value)
const exportPath = computed(() => (report.state.value === 'data' ? reportExportPath(TASK_COMPLETION_PATH, filters.value) : null))
const chart = computed(() => {
  const types = data.value?.byCaseType ?? []
  return {
    categories: types.map((item) => typeLabel(item.caseType)),
    series: [{ name: 'Average business days', values: types.map((item) => item.averageDays), tone: 'primary' as const }],
  }
})

function applyDraft(): void {
  apply({ ...draft, page: '', listProductProviderId: '', listCaseType: '' })
}

/** The link from a group's figure to the completed cases behind it (E12 section 2.6): the list below, narrowed to the group. */
function drill(productProviderId: string, caseType: string): RouteLocationRaw {
  const query = Object.fromEntries(Object.entries({ ...filters.value, page: '', listProductProviderId: productProviderId, listCaseType: caseType }).filter(([, value]) => value !== ''))
  return { query, hash: '#cases' }
}

const drilled = computed(() => filters.value.listProductProviderId !== '' || filters.value.listCaseType !== '')
const listHeading = computed(() => {
  if (!drilled.value) {
    return 'Completed cases in the period'
  }
  const group = (data.value?.groups ?? []).find((item) => item.productProviderId === filters.value.listProductProviderId)
  const names = [group?.productProvider ?? '', filters.value.listCaseType === '' ? '' : typeLabel(filters.value.listCaseType)].filter((name) => name !== '')
  return `Completed cases in the period: ${names.join(', ')}`
})

function go(page: number): void {
  apply({ ...filters.value, page: page <= 1 ? '' : String(page) })
}
</script>

<template>
  <ReportShell
    code="task-completion"
    :export-path="exportPath"
    @apply="applyDraft"
    @refreshed="report.reload"
  >
    <template #filters>
      <TextInput
        v-model="draft.from"
        label="Completed from"
        type="date"
      />
      <TextInput
        v-model="draft.to"
        label="Completed to"
        type="date"
      />
      <SelectInput
        v-model="draft.productProviderId"
        label="Provider"
        :options="lookups.optionsFor('providers', 'All')"
      />
      <SelectInput
        v-model="draft.caseType"
        label="Case type"
        :options="TYPE_OPTIONS"
      />
    </template>
    <ViewState
      :state="report.state.value"
      :error-message="report.error.value?.title"
      :error-status="report.error.value?.status"
      :correlation-id="report.error.value?.correlationId ?? undefined"
      empty-message="No case was completed in this period within your scope."
      @retry="report.reload"
    >
      <template #empty-note>
        <p class="view-state__message">
          <FiguresAsAt :figures-as-at="data?.figuresAsAt ?? null" />
        </p>
      </template>
      <template v-if="data !== null">
        <ReportSection
          heading="Completed cases by product provider and case type"
        />
        <p class="report-note">
          Cases completed from {{ formatDay(data.from) }} to {{ formatDay(data.to) }}.
        </p>
        <div class="report-split completion__upper">
          <WideTableContainer label="Completed cases by product provider and case type">
            <table class="report-table">
              <thead>
                <tr>
                  <th scope="col">
                    Product provider
                  </th>
                  <th scope="col">
                    Case type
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
                    Average business days
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="group in data.groups"
                  :key="`${group.productProviderId ?? 'none'}:${group.caseType}`"
                >
                  <th scope="row">
                    {{ group.productProvider ?? 'No provider' }}
                  </th>
                  <td>{{ typeLabel(group.caseType) }}</td>
                  <td class="report-table__number">
                    <RouterLink
                      v-if="group.productProviderId !== null"
                      :to="drill(group.productProviderId, group.caseType)"
                      :aria-label="`${group.completed} completed ${typeLabel(group.caseType)} cases of ${group.productProvider ?? 'the provider'}: list them`"
                    >
                      {{ formatCount(group.completed) }}
                    </RouterLink>
                    <template v-else>
                      {{ formatCount(group.completed) }}
                    </template>
                  </td>
                  <td class="report-table__number">
                    {{ group.averageDays.toFixed(1) }}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">
                    Total
                  </th>
                  <td />
                  <td class="report-table__number">
                    {{ formatCount(data.completed) }}
                  </td>
                  <td class="report-table__number">
                    {{ data.averageDays === null ? '' : data.averageDays.toFixed(1) }}
                  </td>
                </tr>
              </tfoot>
            </table>
          </WideTableContainer>
          <div class="report-card">
            <h2 class="report-card__heading">
              Average business days to complete, by case type
            </h2>
            <ReportBarChart
              label="Bar chart of the average business days to complete by case type; the same figures are in the table below it."
              :categories="chart.categories"
              :series="chart.series"
            />
            <table class="report-table">
              <caption class="sr-only">
                Average business days to complete, by case type
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    Case type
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
                    Average business days
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in data.byCaseType"
                  :key="item.caseType"
                >
                  <th scope="row">
                    {{ typeLabel(item.caseType) }}
                  </th>
                  <td class="report-table__number">
                    {{ formatCount(item.completed) }}
                  </td>
                  <td class="report-table__number">
                    {{ item.averageDays.toFixed(1) }}
                  </td>
                </tr>
              </tbody>
            </table>
            <p class="report-note">
              Days to complete are whole business days by the organisation's business calendar; the creation date is not counted.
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
            Show all the completed cases of the period
          </RouterLink>
        </p>
        <WideTableContainer label="Completed cases in the period">
          <table class="report-table">
            <thead>
              <tr>
                <th scope="col">
                  Case ID
                </th>
                <th scope="col">
                  Case status
                </th>
                <th scope="col">
                  Case type
                </th>
                <th scope="col">
                  Description
                </th>
                <th scope="col">
                  Product provider
                </th>
                <th scope="col">
                  Policy ID
                </th>
                <th scope="col">
                  Policy number
                </th>
                <th scope="col">
                  Date created
                </th>
                <th scope="col">
                  Completion date
                </th>
                <th
                  scope="col"
                  class="report-table__number"
                >
                  Days to complete
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in data.cases"
                :key="item.case.caseId"
              >
                <th scope="row">
                  <RouterLink :to="{ name: 'case', params: { id: item.case.caseId } }">
                    {{ item.case.caseNumber }}
                  </RouterLink>
                </th>
                <td>{{ statusLabel(item.case.status) }}</td>
                <td>{{ typeLabel(item.case.caseType) }}</td>
                <td>{{ item.case.description }}</td>
                <td>{{ item.case.productProvider }}</td>
                <td>{{ item.case.policyNo }}</td>
                <td>{{ item.case.policyNumber }}</td>
                <td>{{ formatInstantDay(item.case.createdAt) }}</td>
                <td>{{ item.case.completedAt === null ? '' : formatInstantDay(item.case.completedAt) }}</td>
                <td class="report-table__number">
                  {{ item.daysToComplete }}
                </td>
              </tr>
            </tbody>
          </table>
        </WideTableContainer>
        <ReportPager
          :page="data.page"
          :page-size="data.pageSize"
          :total="data.caseCount"
          noun="completed cases"
          @go="go"
        />
        <p class="report-note">
          A case created on a Friday and completed on the Monday after shows 1; a case created and completed on the same day shows 0.
        </p>
      </template>
    </ViewState>
  </ReportShell>
</template>

<style scoped>
.completion__upper {
  margin-top: 0.75rem;
}
</style>

<script setup lang="ts">
import { percentFromValue } from '../../format/percent'
import { computed } from 'vue'
import PageHeader from '../../components/PageHeader.vue'
import ViewState from '../../components/ViewState.vue'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { useSessionStore } from '../../stores/session'
import { formatDay } from '../admin/format'
import { typeLabel } from '../cases/casesApi'
import { formatRand } from '../policies/policiesApi'
import DashboardFilterBar from './DashboardFilterBar.vue'
import ExportMenu from './ExportMenu.vue'
import { executiveExportPath, fetchExecutive, newCasesLink, teamTasksLink, type DashboardFilters, type ExecutiveDashboard } from './dashboardsApi'
import KpiTiles, { type KpiTile } from './KpiTiles.vue'
import { useDashboardFilters } from './useDashboardFilters'

/**
 * The Business Activity and Servicing dashboard (`dashboard.executive.view`, E11-R09): business activity, servicing,
 * cases, tasks and SLA performance over the user's scope for the period (by default the last 12 months), with the trend
 * of each measure month by month. Filters live in the route query; the case counts open the case list (E11-R02); the
 * dashboard exports to CSV and Excel from one Export menu (E11-R05, frame 55). The task volumes are headline figures and,
 * with the cases opened and completed and the SLA performance, one table by branch and provider (frames 51 and R11; E11-R09
 * keeps the provider beside the branch).
 */
/** The team task list is for holders of `task.manage`; anyone else sees the count without a link. */
const canOpenTeamTasks = computed(() => useSessionStore().hasAnyPermission('task.manage'))
const { filters, change } = useDashboardFilters()

const dashboard = useApiQuery<ExecutiveDashboard>((signal) => fetchExecutive(filters.value, signal), {
  watch: [filters],
  isEmpty: (data) =>
    data.trends.every((row) => row.submitted + row.issued + row.casesOpened + row.casesCompleted + row.tasksCreated + row.tasksCompleted + row.tasksOutstanding === 0),
})

const data = computed(() => dashboard.data.value)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

function monthLabel(index: number): string {
  const start = data.value?.months.find((month) => month.index === index)?.start ?? ''
  const [year, month] = start.split('-')
  return `${MONTHS[Number(month) - 1] ?? ''} ${year ?? ''}`.trim()
}

function percent(value: number | null): string {
  return percentFromValue(value, { decimals: 1 }) ?? '–'
}

function onFilter(patch: Partial<DashboardFilters>): void {
  change(Object.fromEntries(Object.entries(patch)))
}

const count = new Intl.NumberFormat('en-ZA')

const exportPath = computed(() => executiveExportPath(filters.value, 'csv'))
const excelPath = computed(() => executiveExportPath(filters.value, 'xlsx'))

/**
 * The headline figures (frame 51): counts over the period, added up from the monthly trend, and the share of tasks
 * completed within their SLA over the branches. Values in rand stay in the tables, as the API gives them.
 */
const tiles = computed<KpiTile[]>(() => {
  const current = data.value
  if (current === null) {
    return []
  }
  const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)
  const completed = sum(current.slaPerformance.map((row) => row.tasksCompleted))
  const within = sum(current.slaPerformance.map((row) => row.tasksWithinSla))
  const breaches = sum(current.slaPerformance.map((row) => row.taskBreaches))
  const opened = sum(current.trends.map((row) => row.servicingOpened))
  const created = sum(current.tasks.map((row) => row.created))
  const tasksCompleted = sum(current.tasks.map((row) => row.completed))
  const outstanding = sum(current.tasks.map((row) => row.outstanding))
  return [
    { label: 'Submitted (New Business and Increase)', value: sum(current.trends.map((row) => row.submitted)), note: 'in the period' },
    { label: 'Issued', value: sum(current.trends.map((row) => row.issued)), note: 'completed with a policy number' },
    { label: 'Servicing cases completed', value: sum(current.trends.map((row) => row.servicingCompleted)), note: `of ${new Intl.NumberFormat('en-ZA').format(opened)} opened` },
    {
      label: 'Tasks within SLA',
      value: completed === 0 ? '–' : percent((within / completed) * 100),
      note: breaches === 0 ? 'No SLA breached' : `${String(breaches)} ${breaches === 1 ? 'breach' : 'breaches'}`,
      alert: breaches > 0,
    },
    { label: 'Tasks created', value: created, note: 'in the period' },
    { label: 'Tasks completed', value: tasksCompleted, note: created === 0 ? 'in the period' : `${percent((tasksCompleted / created) * 100)} of created` },
    { label: 'Tasks outstanding', value: outstanding, note: 'at period end' },
  ]
})

/** One row of the table of cases, tasks and SLA performance: a branch and a provider, every figure of the period. */
interface PlaceRow {
  key: string
  branchId: string | null
  branchName: string | null
  productProviderId: string | null
  providerName: string | null
  casesOpened: number
  casesCompleted: number
  tasksCreated: number
  tasksCompleted: number
  tasksOutstanding: number
  tasksWithinSlaPercent: number | null
  taskBreaches: number
  slaCasesCompleted: number
  casesWithinSlaPercent: number | null
  caseBreaches: number
}

/**
 * The cases opened and completed (over every case type), the tasks created, completed and outstanding, and the SLA
 * performance, joined by branch and provider (frame 51 "Cases, tasks and SLA performance by branch").
 */
const places = computed<PlaceRow[]>(() => {
  const current = data.value
  if (current === null) {
    return []
  }
  const rows = new Map<string, PlaceRow>()
  const row = (place: { branchId: string | null; branchName: string | null; productProviderId: string | null; providerName: string | null }): PlaceRow => {
    const key = `${place.branchId ?? ''}|${place.productProviderId ?? ''}`
    const found = rows.get(key)
    if (found !== undefined) {
      return found
    }
    const created: PlaceRow = {
      key,
      branchId: place.branchId,
      branchName: place.branchName,
      productProviderId: place.productProviderId,
      providerName: place.providerName,
      casesOpened: 0,
      casesCompleted: 0,
      tasksCreated: 0,
      tasksCompleted: 0,
      tasksOutstanding: 0,
      tasksWithinSlaPercent: null,
      taskBreaches: 0,
      slaCasesCompleted: 0,
      casesWithinSlaPercent: null,
      caseBreaches: 0,
    }
    rows.set(key, created)
    return created
  }
  for (const item of current.cases) {
    const target = row(item)
    target.casesOpened += item.opened
    target.casesCompleted += item.completed
  }
  for (const item of current.tasks) {
    const target = row(item)
    target.tasksCreated += item.created
    target.tasksCompleted += item.completed
    target.tasksOutstanding += item.outstanding
  }
  for (const item of current.slaPerformance) {
    const target = row(item)
    target.tasksWithinSlaPercent = item.tasksWithinSlaPercent
    target.taskBreaches += item.taskBreaches
    target.slaCasesCompleted += item.casesCompleted
    target.casesWithinSlaPercent = item.casesWithinSlaPercent
    target.caseBreaches += item.caseBreaches
  }
  const last = '\uffff'
  return [...rows.values()].sort(
    (a, b) => (a.branchName ?? last).localeCompare(b.branchName ?? last, 'en-ZA') || (a.providerName ?? last).localeCompare(b.providerName ?? last, 'en-ZA'),
  )
})
</script>

<template>
  <PageHeader
    title="Business Activity and Servicing dashboard"
    :breadcrumb="[{ label: 'Dashboard', to: '/' }, { label: 'Business Activity and Servicing' }]"
  >
    <template #actions>
      <span
        v-if="data !== null"
        class="data-as-at"
        data-testid="data-as-at"
      >Data as at {{ formatDay(data.asOn) }}</span>
      <ExportMenu
        v-if="dashboard.state.value === 'data'"
        id="executive-export"
        :csv-path="exportPath"
        :excel-path="excelPath"
        file-name="executive-dashboard"
      />
    </template>
  </PageHeader>
  <div class="page-body">
    <DashboardFilterBar
      :filters="filters"
      :applied="data?.filters ?? null"
      @change="onFilter"
    />
    <ViewState
      :state="dashboard.state.value"
      :error-message="dashboard.error.value?.title"
      :correlation-id="dashboard.error.value?.correlationId ?? undefined"
      empty-message="There was no business activity in this period for these filters."
      :placeholder="{ shape: 'cards', cards: 4 }"
      @retry="dashboard.reload"
    >
      <template v-if="data !== null">
        <p class="as-on">
          {{ data.tenantWide ? 'Figures for the whole organisation' : 'Figures for your scope' }}, {{ formatDay(data.filters.from) }} to {{ formatDay(data.filters.to) }}.
        </p>
        <KpiTiles
          :tiles="tiles"
          label="Headline figures"
        />
        <div class="stack">
          <section
            class="card"
            aria-labelledby="executive-trends"
          >
            <h2 id="executive-trends">
              Trends
            </h2>
            <WideTableContainer label="Trends">
              <table class="plain">
                <caption class="sr-only">
                  Each measure by month
                </caption>
                <thead>
                  <tr>
                    <th scope="col">
                      Month
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Submitted
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Submitted value
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Issued
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Issued value
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Servicing opened
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Servicing completed
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Cases opened
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Cases completed
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Tasks created
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Tasks completed
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Outstanding at month end
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Tasks within SLA
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Cases within SLA
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in data.trends"
                    :key="row.month"
                  >
                    <th scope="row">
                      {{ monthLabel(row.month) }}
                    </th>
                    <td class="number">
                      {{ row.submitted }}
                    </td>
                    <td class="number">
                      {{ formatRand(row.submittedValue) }}
                    </td>
                    <td class="number">
                      {{ row.issued }}
                    </td>
                    <td class="number">
                      {{ formatRand(row.issuedValue) }}
                    </td>
                    <td class="number">
                      {{ row.servicingOpened }}
                    </td>
                    <td class="number">
                      {{ row.servicingCompleted }}
                    </td>
                    <td class="number">
                      {{ row.casesOpened }}
                    </td>
                    <td class="number">
                      {{ row.casesCompleted }}
                    </td>
                    <td class="number">
                      {{ row.tasksCreated }}
                    </td>
                    <td class="number">
                      {{ row.tasksCompleted }}
                    </td>
                    <td class="number">
                      {{ row.tasksOutstanding }}
                    </td>
                    <td class="number">
                      {{ percent(row.tasksWithinSlaPercent) }}
                    </td>
                    <td class="number">
                      {{ percent(row.casesWithinSlaPercent) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </WideTableContainer>
          </section>

          <section
            class="card"
            aria-labelledby="executive-business"
          >
            <h2 id="executive-business">
              Business activity
            </h2>
            <p
              v-if="data.businessActivity.length === 0"
              class="muted"
            >
              No New Business or Increase was submitted or issued in this period.
            </p>
            <WideTableContainer
              v-else
              label="Business activity"
            >
              <table class="plain">
                <caption class="sr-only">
                  New Business and Increase submitted and issued by month, branch and provider
                </caption>
                <thead>
                  <tr>
                    <th scope="col">
                      Month
                    </th>
                    <th scope="col">
                      Case type
                    </th>
                    <th scope="col">
                      Branch
                    </th>
                    <th scope="col">
                      Provider
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Submitted
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Submitted value
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Issued
                    </th>
                    <th
                      scope="col"
                      class="number"
                    >
                      Issued value
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in data.businessActivity"
                    :key="`${row.month}-${row.caseType}-${row.branchId}-${row.productProviderId}`"
                  >
                    <th scope="row">
                      {{ monthLabel(row.month) }}
                    </th>
                    <td>{{ typeLabel(row.caseType) }}</td>
                    <td>{{ row.branchName ?? 'No branch' }}</td>
                    <td>{{ row.providerName ?? 'No provider' }}</td>
                    <td class="number">
                      {{ row.submitted }}
                    </td>
                    <td class="number">
                      {{ formatRand(row.submittedValue) }}
                    </td>
                    <td class="number">
                      {{ row.issued }}
                    </td>
                    <td class="number">
                      {{ formatRand(row.issuedValue) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </WideTableContainer>
          </section>

          <section
            class="card"
            aria-labelledby="executive-servicing"
          >
            <h2 id="executive-servicing">
              Existing business and servicing
            </h2>
            <p
              v-if="data.servicing.length === 0"
              class="muted"
            >
              No servicing case was opened or completed in this period.
            </p>
            <table
              v-else
              class="plain"
            >
              <caption class="sr-only">
                Servicing cases opened and completed by month, servicing type and provider
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    Month
                  </th>
                  <th scope="col">
                    Servicing type
                  </th>
                  <th scope="col">
                    Provider
                  </th>
                  <th
                    scope="col"
                    class="number"
                  >
                    Opened
                  </th>
                  <th
                    scope="col"
                    class="number"
                  >
                    Completed
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in data.servicing"
                  :key="`${row.month}-${row.servicingTypeId}-${row.productProviderId}`"
                >
                  <th scope="row">
                    {{ monthLabel(row.month) }}
                  </th>
                  <td>{{ row.servicingTypeName ?? 'No servicing type' }}</td>
                  <td>{{ row.providerName ?? 'No provider' }}</td>
                  <td class="number">
                    {{ row.opened }}
                  </td>
                  <td class="number">
                    {{ row.completed }}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          <section
            class="card"
            aria-labelledby="executive-cases"
          >
            <h2 id="executive-cases">
              Cases opened and completed
            </h2>
            <p
              v-if="data.cases.length === 0"
              class="muted"
            >
              No case was opened or completed in this period.
            </p>
            <table
              v-else
              class="plain"
            >
              <caption class="sr-only">
                Cases opened and completed in the period by case type, branch and provider
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    Case type
                  </th>
                  <th scope="col">
                    Branch
                  </th>
                  <th scope="col">
                    Provider
                  </th>
                  <th
                    scope="col"
                    class="number"
                  >
                    Opened
                  </th>
                  <th
                    scope="col"
                    class="number"
                  >
                    Completed
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in data.cases"
                  :key="`${row.caseType}-${row.branchId}-${row.productProviderId}`"
                >
                  <th scope="row">
                    {{ typeLabel(row.caseType) }}
                  </th>
                  <td>{{ row.branchName ?? 'No branch' }}</td>
                  <td>{{ row.providerName ?? 'No provider' }}</td>
                  <td class="number">
                    <RouterLink
                      v-if="row.opened > 0"
                      :to="newCasesLink(filters, data.filters, row)"
                      :aria-label="`${row.opened} ${typeLabel(row.caseType)} cases opened: open the list`"
                    >
                      {{ row.opened }}
                    </RouterLink>
                    <template v-else>
                      {{ row.opened }}
                    </template>
                  </td>
                  <td class="number">
                    {{ row.completed }}
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          <section
            class="card"
            aria-labelledby="executive-tasks"
          >
            <h2 id="executive-tasks">
              Cases, tasks and SLA performance by branch and provider
            </h2>
            <p
              v-if="places.length === 0"
              class="muted"
            >
              No case or task was opened, completed, outstanding or breached in this period.
            </p>
            <WideTableContainer
              v-else
              label="Cases, tasks and SLA performance"
            >
              <table class="plain">
                <caption class="sr-only">
                  Cases opened and completed, tasks created, completed and outstanding at the end of the period, work completed within SLA and SLA breaches, by branch and provider
                </caption>
                <thead>
                  <tr>
                    <th scope="col">
                      Branch
                    </th>
                    <th scope="col">
                      Provider
                    </th>
                    <th
                      v-for="heading in ['Cases opened', 'Cases completed', 'Tasks created', 'Tasks completed', 'Tasks outstanding', 'Tasks within SLA', 'Task breaches', 'Servicing and Quotes completed', 'Cases within SLA', 'Case breaches']"
                      :key="heading"
                      scope="col"
                      class="number"
                    >
                      {{ heading }}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in places"
                    :key="row.key"
                  >
                    <th scope="row">
                      {{ row.branchName ?? 'No branch' }}
                    </th>
                    <td>{{ row.providerName ?? 'No provider' }}</td>
                    <td class="number">
                      {{ count.format(row.casesOpened) }}
                    </td>
                    <td class="number">
                      {{ count.format(row.casesCompleted) }}
                    </td>
                    <td class="number">
                      {{ count.format(row.tasksCreated) }}
                    </td>
                    <td class="number">
                      {{ count.format(row.tasksCompleted) }}
                    </td>
                    <td class="number">
                      <RouterLink
                        v-if="row.tasksOutstanding > 0 && canOpenTeamTasks"
                        :to="teamTasksLink(filters, row)"
                        :aria-label="`${row.tasksOutstanding} outstanding tasks: open the list`"
                      >
                        {{ count.format(row.tasksOutstanding) }}
                      </RouterLink>
                      <template v-else>
                        {{ count.format(row.tasksOutstanding) }}
                      </template>
                    </td>
                    <td class="number">
                      {{ percent(row.tasksWithinSlaPercent) }}
                    </td>
                    <td class="number">
                      {{ count.format(row.taskBreaches) }}
                    </td>
                    <td class="number">
                      {{ count.format(row.slaCasesCompleted) }}
                    </td>
                    <td class="number">
                      {{ percent(row.casesWithinSlaPercent) }}
                    </td>
                    <td class="number">
                      {{ count.format(row.caseBreaches) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </WideTableContainer>
            <p class="muted note">
              SLAs are measured in business days. Servicing and Quotes cases are counted with their case-level SLA. Tasks outstanding are those open at the end of the period.
            </p>
          </section>
        </div>
      </template>
    </ViewState>
  </div>
</template>

<style scoped>
.data-as-at {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.note {
  margin-top: 0.75rem;
  font-size: 0.8125rem;
}

.as-on {
  margin: 0 0 1rem;
  color: var(--text-secondary);
}

.muted {
  margin: 0;
  color: var(--text-secondary);
}

.plain {
  width: 100%;
  border-collapse: collapse;
}

.plain th,
.plain td {
  padding: 0.5rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  font-weight: 400;
}

.plain thead th {
  font-weight: 600;
}

.plain .number {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>

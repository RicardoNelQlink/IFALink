<script setup lang="ts">
import { computed } from 'vue'
import { useSessionStore } from '../../stores/session'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { caseStateLink, newCasesLink, teamTasksLink, type AppliedFilters, type CaseState, type DashboardFilters, type ManagerView } from './dashboardsApi'
import KpiTiles, { type KpiTile } from './KpiTiles.vue'

/**
 * The Operational Manager view of the Case/Task dashboard (E11-R07): new cases by branch and provider, tasks created,
 * completed and outstanding, and SLA breaches by team member, over the manager's team or the whole tenant, headed by the
 * team's cases by state (BRS v1.6 FR01.3: not yet started, in progress, breached SLA, completed). Each count opens the
 * case or task list with the same filters (E11-R02); the team's task list needs `task.manage`.
 */
const props = defineProps<{ view: ManagerView; filters: DashboardFilters; applied: AppliedFilters }>()

const session = useSessionStore()
const teamTasks = computed(() => session.hasAnyPermission('task.manage'))

/** The headline figures (frame 55): the counts below, added up. */
const tiles = computed<KpiTile[]>(() => {
  const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0)
  const opened = sum(props.view.newCases.map((row) => row.count))
  const created = sum(props.view.tasks.map((row) => row.created))
  const completed = sum(props.view.tasks.map((row) => row.completed))
  const outstanding = sum(props.view.tasks.map((row) => row.outstanding))
  const breached = sum(props.view.slaBreaches.map((row) => row.tasks + row.cases))
  return [
    { label: 'New cases opened', value: opened, note: 'in the range' },
    { label: 'Tasks created', value: created, note: 'in the range' },
    { label: 'Tasks completed', value: completed, note: 'in the range' },
    { label: 'Outstanding tasks', value: outstanding, note: breached === 0 ? 'No SLA breached' : `${String(breached)} SLA ${breached === 1 ? 'breach' : 'breaches'} in the range`, alert: breached > 0 },
  ]
})

/** BRS v1.6 FR01.3: the four case states the Operational Manager lands on, each opening the case list. */
const states = computed<{ key: CaseState; label: string; note: string; alert: boolean }[]>(() => {
  const counts = props.view.caseStates
  return [
    { key: 'notYetStarted', label: 'Not Yet Started', note: 'open now', alert: false },
    { key: 'inProgress', label: 'In Progress', note: 'open now', alert: false },
    { key: 'slaBreached', label: 'SLA breached', note: counts.slaBreached === 0 ? 'none open' : 'open, past due or breached', alert: counts.slaBreached > 0 },
    { key: 'completed', label: 'Completed', note: 'in the range', alert: false },
  ]
})

const count = new Intl.NumberFormat('en-ZA')

const place = (branch: string | null, provider: string | null): string => `${branch ?? 'No branch'}, ${provider ?? 'No provider'}`
</script>

<template>
  <p class="muted">
    {{ props.view.tenantWide ? 'Figures for the whole organisation.' : 'Figures for your team.' }}
  </p>
  <section
    class="card states"
    aria-labelledby="manager-case-states"
  >
    <h2 id="manager-case-states">
      Cases by state
    </h2>
    <ul class="states__list">
      <li
        v-for="state in states"
        :key="state.key"
        class="states__item"
      >
        <span class="states__label">{{ state.label }}</span>
        <RouterLink
          class="states__value"
          :to="caseStateLink(props.filters, props.applied, state.key)"
          :aria-label="`${props.view.caseStates[state.key]} cases ${state.label.toLowerCase()}: open the list`"
        >
          {{ count.format(props.view.caseStates[state.key]) }}
        </RouterLink>
        <span :class="['states__note', { 'states__note--alert': state.alert }]">{{ state.note }}</span>
      </li>
    </ul>
  </section>
  <KpiTiles
    :tiles="tiles"
    label="Headline figures"
  />
  <div class="stack">
    <section
      class="card"
      aria-labelledby="manager-new-cases"
    >
      <h2 id="manager-new-cases">
        New cases opened
      </h2>
      <p
        v-if="props.view.newCases.length === 0"
        class="muted"
      >
        No cases were opened in this range.
      </p>
      <WideTableContainer
        v-else
        label="New cases opened by branch and provider"
        plain
      >
        <table class="plain">
          <caption class="sr-only">
            New cases opened by branch and provider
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
                scope="col"
                class="number"
              >
                Cases
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in props.view.newCases"
              :key="`${row.branchId}-${row.productProviderId}`"
            >
              <th scope="row">
                {{ row.branchName ?? 'No branch' }}
              </th>
              <td>{{ row.providerName ?? 'No provider' }}</td>
              <td class="number">
                <RouterLink
                  :to="newCasesLink(props.filters, props.applied, row)"
                  :aria-label="`${row.count} new cases, ${place(row.branchName, row.providerName)}: open the list`"
                >
                  {{ row.count }}
                </RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </WideTableContainer>
    </section>

    <section
      class="card"
      aria-labelledby="manager-tasks"
    >
      <h2 id="manager-tasks">
        Tasks created, completed and outstanding
      </h2>
      <p
        v-if="props.view.tasks.length === 0"
        class="muted"
      >
        No tasks were created, completed or outstanding in this range.
      </p>
      <WideTableContainer
        v-else
        label="Tasks by branch and provider"
        plain
      >
        <table class="plain">
          <caption class="sr-only">
            Tasks by branch and provider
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
                scope="col"
                class="number"
              >
                Created
              </th>
              <th
                scope="col"
                class="number"
              >
                Completed
              </th>
              <th
                scope="col"
                class="number"
              >
                Outstanding
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in props.view.tasks"
              :key="`${row.branchId}-${row.productProviderId}`"
            >
              <th scope="row">
                {{ row.branchName ?? 'No branch' }}
              </th>
              <td>{{ row.providerName ?? 'No provider' }}</td>
              <td class="number">
                {{ row.created }}
              </td>
              <td class="number">
                {{ row.completed }}
              </td>
              <td class="number">
                <RouterLink
                  v-if="teamTasks && row.outstanding > 0"
                  :to="teamTasksLink(props.filters, row)"
                  :aria-label="`${row.outstanding} outstanding tasks, ${place(row.branchName, row.providerName)}: open the list`"
                >
                  {{ row.outstanding }}
                </RouterLink>
                <template v-else>
                  {{ row.outstanding }}
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </WideTableContainer>
    </section>

    <section
      class="card"
      aria-labelledby="manager-breaches"
    >
      <h2 id="manager-breaches">
        SLA breaches by team member
      </h2>
      <p
        v-if="props.view.slaBreaches.length === 0"
        class="muted"
      >
        No SLA was breached in this range.
      </p>
      <WideTableContainer
        v-else
        label="SLA breaches by the team member holding the work"
        plain
      >
        <table class="plain">
          <caption class="sr-only">
            SLA breaches by the team member holding the work
          </caption>
          <thead>
            <tr>
              <th scope="col">
                Team member
              </th>
              <th
                scope="col"
                class="number"
              >
                Tasks breached
              </th>
              <th
                scope="col"
                class="number"
              >
                Cases breached
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in props.view.slaBreaches"
              :key="row.assigneeUserId ?? 'unassigned'"
            >
              <th scope="row">
                {{ row.assigneeName ?? (row.assigneeUserId === null ? 'Unassigned' : 'Unknown') }}
              </th>
              <td class="number">
                {{ row.tasks }}
              </td>
              <td class="number">
                {{ row.cases }}
              </td>
            </tr>
          </tbody>
        </table>
      </WideTableContainer>
      <p v-if="teamTasks && props.view.slaBreaches.length > 0">
        <RouterLink :to="teamTasksLink(props.filters, { branchId: null, productProviderId: null }, true)">
          Open the breached tasks
        </RouterLink>
      </p>
    </section>
  </div>
</template>

<style scoped>
.states {
  margin: 0 0 1rem;
}

.states__list {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.states__item {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.states__label,
.states__note {
  color: var(--text-secondary);
}

.states__value {
  font-size: 1.75rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.states__note--alert {
  color: var(--status-danger);
}

.muted {
  margin: 0 0 1rem;
  color: var(--text-secondary);
}

.card h2 {
  margin: 0 0 0.75rem;
  font-size: 1.125rem;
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

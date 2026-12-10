<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { asApiError } from '../../composables/useApiQuery'
import type { ApiError } from '../../api/client'
import StatusPill from '../../components/StatusPill.vue'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { formatDay } from '../admin/format'
import { statusLabel, typeLabel } from '../cases/casesApi'
import CountTable, { type CountRow } from './CountTable.vue'
import KpiTiles, { type KpiTile } from './KpiTiles.vue'
import {
  DUE_GROUP_LABELS,
  fetchCaseTask,
  initiatedCasesLink,
  myCaseStateLink,
  myCasesLink,
  myTasksLink,
  type AppliedFilters,
  type CaseState,
  type DashboardFilters,
  type InitiatedCase,
  type LinkedPolicy,
  type OpenWorkSummary,
  type OwnWorkView,
  type WorkloadSection,
} from './dashboardsApi'

/**
 * The own-work view of the Case/Task dashboard (E11-R08): the caller's open cases and tasks by due group, branch and
 * provider, and the cases their staff record initiated with their tasks and statuses and the policies linked to them,
 * read page by page with the API's cursor. Each count opens the case or task list with the same filters (E11-R02).
 * A line above the figures says what the open work counts: what is assigned to the caller (E11-R08, review point 19 of 23
 * November 2026; BRS v1.7 has no queue to take work from). Above them, "My cases (assigned)": the caller's cases Not Yet
 * Started and In Progress now and those completed in the range (BRS v1.6 FR01.3; frames 55b and R2 to R4), each opening
 * the caller's case list in that state.
 */
const props = defineProps<{ view: OwnWorkView; filters: DashboardFilters; applied: AppliedFilters }>()

type OwnCaseState = Exclude<CaseState, 'slaBreached'>

/** BRS v1.6 FR01.3: the three states of the caller's own cases, each opening their case list. */
const states: readonly { key: OwnCaseState; label: string; note: string }[] = [
  { key: 'notYetStarted', label: 'Not Yet Started', note: 'Assigned to you, Not Yet Started' },
  { key: 'inProgress', label: 'In Progress', note: 'Assigned to you, being worked' },
  { key: 'completed', label: 'Completed', note: 'Completed in the selected period' },
]

const count = new Intl.NumberFormat('en-ZA')

const moreCases = ref<InitiatedCase[]>([])
const morePolicies = ref<LinkedPolicy[]>([])
const cursor = ref<string | null>(props.view.initiated.nextCursor)
const loadingMore = ref(false)
const moreError = ref<ApiError | null>(null)

watch(
  () => props.view,
  (view) => {
    moreCases.value = []
    morePolicies.value = []
    cursor.value = view.initiated.nextCursor
    moreError.value = null
  },
)

const initiated = computed(() => props.view.initiated)

/** The headline figures (frame 55b): the counts below, added up. */
const tiles = computed<KpiTile[]>(() => {
  const inGroup = (section: WorkloadSection, group: string): number => section.byDueState.find((row) => row.dueState === group)?.count ?? 0
  const { openCases, openTasks } = props.view
  const breached = inGroup(openCases, 'Breached') + inGroup(openTasks, 'Breached')
  const dueToday = inGroup(openCases, 'DueToday') + inGroup(openTasks, 'DueToday')
  return [
    { label: 'Open cases and tasks', value: openCases.total + openTasks.total, note: `${String(openCases.total)} cases · ${String(openTasks.total)} tasks` },
    { label: 'SLA breached', value: breached, note: breached === 0 ? 'Nothing breached' : 'Open cases and tasks past their due date', alert: breached > 0 },
    { label: 'Due today', value: dueToday, note: 'open cases and tasks' },
    { label: 'Initiated by me', value: props.view.initiated.caseCount, note: 'cases your staff record initiated' },
  ]
})
const noStaffRecord = computed(() => initiated.value.staffRecordId === null)
const cases = computed<InitiatedCase[]>(() => [...initiated.value.cases, ...moreCases.value])
const policies = computed<LinkedPolicy[]>(() => {
  const seen = new Set<string>()
  return [...initiated.value.policies, ...morePolicies.value].filter((policy) => {
    if (seen.has(policy.id)) {
      return false
    }
    seen.add(policy.id)
    return true
  })
})
const caseNumberById = computed(() => new Map(cases.value.map((item) => [item.id, item.caseNumber])))

async function loadMore(): Promise<void> {
  if (cursor.value === null || loadingMore.value) {
    return
  }
  loadingMore.value = true
  moreError.value = null
  try {
    const page = await fetchCaseTask('Own', props.filters, cursor.value)
    const next = page.own?.initiated
    moreCases.value = [...moreCases.value, ...(next?.cases ?? [])]
    morePolicies.value = [...morePolicies.value, ...(next?.policies ?? [])]
    cursor.value = next?.nextCursor ?? null
  } catch (caught) {
    moreError.value = asApiError(caught)
  } finally {
    loadingMore.value = false
  }
}

function dueRows(section: WorkloadSection, link: (group: (typeof section.byDueState)[number]['dueState']) => CountRow['to']): CountRow[] {
  return section.byDueState.map((entry) => ({ key: entry.dueState, label: DUE_GROUP_LABELS[entry.dueState], count: entry.count, to: link(entry.dueState) }))
}

function branchRows(section: WorkloadSection): CountRow[] {
  return section.byBranch.map((entry, index) => ({ key: entry.branchId ?? `none-${String(index)}`, label: entry.branchName ?? 'No branch', count: entry.count }))
}

function providerRows(section: WorkloadSection): CountRow[] {
  return section.byProvider.map((entry, index) => ({ key: entry.productProviderId ?? `none-${String(index)}`, label: entry.providerName ?? 'No provider', count: entry.count }))
}

function statusRows(summary: OpenWorkSummary, link: boolean): CountRow[] {
  return summary.byStatus.map((entry) => ({
    key: entry.status,
    label: statusLabel(entry.status),
    count: entry.count,
    ...(link ? { to: initiatedCasesLink(props.filters, { status: entry.status }) } : {}),
  }))
}

function initiatedDueRows(summary: OpenWorkSummary, link: boolean): CountRow[] {
  return summary.byDueState.map((entry) => ({
    key: entry.dueState,
    label: DUE_GROUP_LABELS[entry.dueState],
    count: entry.count,
    ...(link ? { to: initiatedCasesLink(props.filters, { due: entry.dueState }) } : {}),
  }))
}

function linkedCases(policy: LinkedPolicy): string {
  const numbers = policy.caseIds.map((id) => caseNumberById.value.get(id)).filter((value): value is string => value !== undefined)
  return numbers.length === 0 ? '–' : numbers.join(', ')
}

interface Panel {
  key: string
  heading: string
  section: WorkloadSection
  listLabel: string
  listTo: CountRow['to']
  due: CountRow[]
}

const panels = computed<Panel[]>(() => [
  {
    key: 'cases',
    heading: 'My open cases',
    section: props.view.openCases,
    listLabel: 'Open my cases',
    listTo: myCasesLink(props.filters, null),
    due: dueRows(props.view.openCases, (group) => myCasesLink(props.filters, group)),
  },
  {
    key: 'tasks',
    heading: 'My open tasks',
    section: props.view.openTasks,
    listLabel: 'Open my tasks',
    listTo: myTasksLink(props.filters, null),
    due: dueRows(props.view.openTasks, (group) => myTasksLink(props.filters, group)),
  },
])
</script>

<template>
  <p
    class="muted"
    data-testid="own-work-scope"
  >
    Showing: assigned to me.
  </p>
  <section
    class="states"
    aria-labelledby="own-case-states"
  >
    <h2
      id="own-case-states"
      class="states__heading"
    >
      My cases (assigned)
    </h2>
    <ul class="states__list">
      <li
        v-for="state in states"
        :key="state.key"
        class="card states__item"
      >
        <span class="states__label">{{ state.label }}</span>
        <strong class="states__value">{{ count.format(props.view.caseStates[state.key]) }}</strong>
        <RouterLink
          class="states__note"
          :to="myCaseStateLink(props.filters, props.applied, state.key)"
          :aria-label="`${state.note}: ${props.view.caseStates[state.key]} cases ${state.label}, open the list`"
        >
          {{ state.note }} <span aria-hidden="true">→</span>
        </RouterLink>
      </li>
    </ul>
  </section>
  <KpiTiles
    :tiles="tiles"
    label="Headline figures"
  />
  <div class="panels">
    <section
      v-for="panel in panels"
      :key="panel.key"
      class="card"
      :aria-labelledby="`own-${panel.key}`"
    >
      <h2 :id="`own-${panel.key}`">
        {{ panel.heading }}: {{ panel.section.total }}
      </h2>
      <p>
        <RouterLink :to="panel.listTo ?? '/'">
          {{ panel.listLabel }}
        </RouterLink>
      </p>
      <CountTable
        caption="By due state"
        first-column="Due state"
        :rows="panel.due"
      />
      <CountTable
        caption="By branch"
        first-column="Branch"
        :rows="branchRows(panel.section)"
      />
      <CountTable
        caption="By provider"
        first-column="Provider"
        :rows="providerRows(panel.section)"
      />
    </section>
  </div>

  <p
    v-if="noStaffRecord"
    class="muted section"
  >
    No staff record is linked to your user, so there are no initiated cases to show. Ask an administrator to link your user to your staff record.
  </p>
  <template v-else>
    <div class="panels section">
      <section
        class="card"
        aria-labelledby="own-initiated-open-cases"
      >
        <h2 id="own-initiated-open-cases">
          Open cases I initiated: {{ initiated.openCases.total }}
        </h2>
        <CountTable
          caption="By status"
          first-column="Status"
          :rows="statusRows(initiated.openCases, true)"
        />
        <CountTable
          caption="By due state"
          first-column="Due state"
          :rows="initiatedDueRows(initiated.openCases, true)"
        />
      </section>
      <section
        class="card"
        aria-labelledby="own-initiated-open-tasks"
      >
        <h2 id="own-initiated-open-tasks">
          Their open tasks: {{ initiated.openTasks.total }}
        </h2>
        <CountTable
          caption="By status"
          first-column="Status"
          :rows="statusRows(initiated.openTasks, false)"
        />
        <CountTable
          caption="By due state"
          first-column="Due state"
          :rows="initiatedDueRows(initiated.openTasks, false)"
        />
      </section>
    </div>

    <section
      class="stack section"
      aria-labelledby="own-initiated"
    >
      <h2 id="own-initiated">
        Cases I initiated ({{ initiated.caseCount }})
      </h2>
      <p
        v-if="cases.length === 0"
        class="muted"
      >
        None of the cases you initiated match these filters.
      </p>
      <article
        v-for="item in cases"
        :key="item.id"
        class="card"
        :aria-label="`Case ${item.caseNumber}`"
      >
        <header class="case-head">
          <RouterLink
            :to="{ name: 'case', params: { id: item.id } }"
            class="case-head__number"
          >
            {{ item.caseNumber }}
          </RouterLink>
          <span>{{ typeLabel(item.caseType) }}</span>
          <StatusPill
            :status="item.status"
            :label="statusLabel(item.status)"
            :tone="item.status === 'Completed' ? 'success' : item.status === 'InProgress' ? 'warning' : 'neutral'"
          />
          <span
            v-if="item.membershipOutcome !== null"
            class="muted"
          >Outcome: {{ item.membershipOutcome }}</span>
          <span class="muted">{{ item.title }}</span>
        </header>
        <p class="muted">
          Branch: {{ item.branchName ?? '–' }}. Provider: {{ item.providerName ?? '–' }}. Assignee: {{ item.assigneeName ?? '–' }}.
        </p>
        <WideTableContainer
          v-if="item.tasks.length > 0"
          :label="`Tasks of case ${item.caseNumber}`"
          plain
        >
          <table class="plain">
            <caption class="sr-only">
              Tasks of case {{ item.caseNumber }}
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  Task
                </th>
                <th scope="col">
                  Status
                </th>
                <th scope="col">
                  Due
                </th>
                <th scope="col">
                  SLA
                </th>
                <th scope="col">
                  Assignee
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="task in item.tasks"
                :key="task.id"
              >
                <th scope="row">
                  {{ task.taskNumber }}: {{ task.title }}
                </th>
                <td>{{ statusLabel(task.status) }}</td>
                <td>{{ task.dueDate === null ? '–' : formatDay(task.dueDate) }}</td>
                <td>{{ task.isSlaBreached ? 'SLA breached' : 'Within SLA' }}</td>
                <td>{{ task.assigneeName ?? '–' }}</td>
              </tr>
            </tbody>
          </table>
        </WideTableContainer>
        <p
          v-else
          class="muted"
        >
          This case has no tasks.
        </p>
      </article>
      <div
        v-if="cursor !== null"
        class="more"
      >
        <button
          type="button"
          class="button"
          :disabled="loadingMore"
          @click="loadMore"
        >
          {{ loadingMore ? 'Loading' : 'Load more' }}
        </button>
      </div>
      <p
        v-if="moreError !== null"
        role="alert"
        class="error"
      >
        {{ moreError.title }}
      </p>
    </section>

    <section
      class="stack section"
      aria-labelledby="own-policies"
    >
      <h2 id="own-policies">
        Linked policies
      </h2>
      <p
        v-if="policies.length === 0"
        class="muted"
      >
        None of these cases is linked to a policy yet.
      </p>
      <WideTableContainer
        v-else
        label="Policies linked to the cases"
        plain
      >
        <table class="plain">
          <caption class="sr-only">
            Policies linked to the cases
          </caption>
          <thead>
            <tr>
              <th scope="col">
                Policy number
              </th>
              <th scope="col">
                Client
              </th>
              <th scope="col">
                Status
              </th>
              <th scope="col">
                Submitted
              </th>
              <th scope="col">
                Cases
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="policy in policies"
              :key="policy.id"
            >
              <th scope="row">
                {{ policy.policyNumber ?? policy.policyId }}
              </th>
              <td>{{ policy.clientSurname ?? '–' }}</td>
              <td>{{ policy.status ?? '–' }}</td>
              <td>{{ policy.dateSubmitted === null ? '–' : formatDay(policy.dateSubmitted) }}</td>
              <td>{{ linkedCases(policy) }}</td>
            </tr>
          </tbody>
        </table>
      </WideTableContainer>
    </section>
  </template>
</template>

<style scoped>
.states {
  margin: 0 0 1rem;
}

.states__heading {
  margin: 0 0 0.75rem;
  font-size: 1.125rem;
}

.states__list {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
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

.as-on {
  margin: 0 0 1rem;
  color: var(--text-secondary);
}

.panels {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(22rem, 1fr));
}

.section {
  margin-top: 1.5rem;
}

.section > h2 {
  margin: 0;
  font-size: 1.125rem;
}

.case-head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
  align-items: center;
}

.case-head__number {
  font-weight: 600;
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

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.more {
  display: flex;
  justify-content: center;
}

.error {
  margin: 0;
  color: var(--status-danger);
}
</style>

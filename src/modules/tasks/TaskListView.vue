<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import type { ApiError } from '../../api/client'
import LiveListNotice from '../../components/LiveListNotice.vue'
import DataTable, { type DataTableColumn, type DataTableGroup, type TableSort } from '../../components/DataTable.vue'
import PageHeader from '../../components/PageHeader.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import StatusPill, { type StatusTone } from '../../components/StatusPill.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { asApiError } from '../../composables/useApiQuery'
import { useKeysetList } from '../../composables/useKeysetList'
import { useLiveList } from '../../composables/useLiveList'
import { focusListSearch, useShortcuts } from '../../composables/useShortcuts'
import { useSessionStore } from '../../stores/session'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import { formatDay, formatInstantDay } from '../admin/format'
import { priorityTone, taskStatusLabel } from '../cases/caseDetailApi'
import { CASE_TYPE_OPTIONS, typeLabel } from '../cases/casesApi'
import BulkReassignDialog, { type BulkReassignChoice } from './BulkReassignDialog.vue'
import TaskHistoryDialog from './TaskHistoryDialog.vue'
import {
  bulkReassignTasks,
  bulkStartTasks,
  businessDaysText,
  dueStateLabel,
  failureText,
  listTasks,
  taskRefusalMessage,
  TASK_DUE_OPTIONS,
  TASK_PRIORITY_OPTIONS,
  TASK_SEARCH_MAX_LENGTH,
  TASK_SORT_FIELDS,
  TASK_STATUS_OPTIONS,
  type BulkFailure,
  type BulkResult,
  type TaskFilters,
  type TaskListItem,
  type TaskListViewName,
  type TaskViewCounts,
} from './tasksApi'

/**
 * Tasks (`content.view`, E05-R15, E05-R19; frame 12): My tasks and the Team view of every task in scope (for holders of
 * `task.manage`), as tabs; there is no queue view and no claim or release (BRS v1.7, Q LINK 28 November 2026: no queue-based
 * allocation). The tasks are grouped by due state (breached, due today, upcoming, no SLA; E05-R15). Filters and sort live in
 * the route query. Start and Reassign can be applied to the ticked tasks from the header (`task.execute`; moving tasks also
 * needs `task.manage`); a bulk action is not all-or-nothing, so each task it did not action is listed with its reason. The API
 * decides every request again. The tabs show how many tasks each view holds
 * under the filters, and the search box (task number or title) is sent to the API once the typing pauses.
 */
const route = useRoute()
const router = useRouter()
useShortcuts([{ keys: 'Alt+Shift+F', description: 'Search this list', handler: focusListSearch }])
const session = useSessionStore()

function single(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}

const canExecute = computed(() => session.hasAnyPermission('task.execute'))
const canManage = computed(() => session.hasAnyPermission('task.manage'))
// Reassign is offered to a holder of `task.manage`. A case's assignee may also move its tasks (OI-37), but a list row does not say who
// holds the task's case, so the list cannot know; they reassign from the task's own screen, which does.
const canReassign = computed(() => canManage.value)

const views = computed<{ value: TaskListViewName; label: string }[]>(() => [
  { value: 'mine', label: 'My tasks' },
  ...(canManage.value ? [{ value: 'team' as const, label: 'Team tasks' }] : []),
])

const view = computed<TaskListViewName>(() => {
  const raw = single(route.query['view'])
  return views.value.some((item) => item.value === raw) ? (raw as TaskListViewName) : 'mine'
})

const sortValue = computed(() => {
  const raw = single(route.query['sort'])
  return TASK_SORT_FIELDS.some((field) => field === raw.replace(/^-/, '')) ? raw : ''
})

const filters = computed<TaskFilters>(() => ({
  view: view.value,
  status: single(route.query['status']),
  due: single(route.query['due']),
  priority: single(route.query['priority']),
  caseType: single(route.query['caseType']),
  productProviderId: single(route.query['productProviderId']),
  branchId: single(route.query['branchId']),
  assigneeUserId: '',
  search: single(route.query['search']),
  sort: sortValue.value,
}))

function setQuery(patch: Record<string, string>): void {
  const merged: LocationQueryRaw = { ...route.query, ...patch }
  const next = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== ''))
  void router.replace({ query: next })
}

/** What the page's views hold, from the first page of the last read; null until a read has succeeded. */
const counts = ref<TaskViewCounts | null>(null)

const list = useKeysetList<TaskListItem, TaskViewCounts>(
  async (cursor, signal) => {
    const page = await listTasks(filters.value, cursor, signal)
    if (cursor === null) {
      counts.value = page.counts
    }
    return { ...page, side: page.counts }
  },
  [filters],
  {
    keepOnWatch: true,
    // ADR-0064: Back from a task shows the last first page and its counts at once while they are read again.
    cache: {
      list: 'tasks',
      filters: () => filters.value,
      restore: (kept) => {
        counts.value = kept
      },
    },
  },
)
// ADR-0065 (IFALink-qe04): a notification about a task reads the first page and its counts again in place and marks the linked row.
const live = useLiveList(list, 'Task')
// A failed read shows no counts: they belong to the rows it could not read.
watch(list.error, (failed) => {
  if (failed !== null) {
    counts.value = null
  }
})
const lookups = useLookupOptions(() => ['providers', 'branches'])

// ---- search: typed text is sent to the API after a pause, kept in the route query

const SEARCH_DEBOUNCE_MS = 300
const searchText = ref(filters.value.search)
let searchTimer: ReturnType<typeof setTimeout> | null = null

watch(searchText, (text) => {
  if (searchTimer !== null) {
    clearTimeout(searchTimer)
  }
  searchTimer = setTimeout(() => {
    searchTimer = null
    const next = text.trim().slice(0, TASK_SEARCH_MAX_LENGTH)
    if (next !== filters.value.search) {
      setQuery({ search: next })
    }
  }, SEARCH_DEBOUNCE_MS)
})

watch(
  () => filters.value.search,
  (value) => {
    if (searchTimer === null && value !== searchText.value.trim()) {
      searchText.value = value
    }
  },
)

onBeforeUnmount(() => {
  if (searchTimer !== null) {
    clearTimeout(searchTimer)
  }
})

const selected = ref<ReadonlySet<string>>(new Set())
watch(filters, () => {
  selected.value = new Set()
})

const selectedTasks = computed(() => list.items.value.filter((item) => selected.value.has(item.id)))
const allSelected = computed(() => list.items.value.length > 0 && selectedTasks.value.length === list.items.value.length)

function toggle(item: TaskListItem, on: boolean): void {
  const next = new Set(selected.value)
  if (on) {
    next.add(item.id)
  } else {
    next.delete(item.id)
  }
  selected.value = next
}

function toggleAll(on: boolean): void {
  selected.value = on ? new Set(list.items.value.map((item) => item.id)) : new Set()
}

const columns = computed<readonly DataTableColumn[]>(() => [
  ...(canExecute.value ? [{ key: 'select', label: 'Select' }] : []),
  { key: 'taskNumber', label: 'Task', sortable: true, placeholder: 'stack' },
  { key: 'client', label: 'Client' },
  { key: 'provider', label: 'Provider' },
  { key: 'priority', label: 'Priority', sortable: true, placeholder: 'pill' },
  { key: 'status', label: 'Status', placeholder: 'pill' },
  { key: 'dueDate', label: 'Due', sortable: true, placeholder: 'stack' },
  { key: 'sla', label: 'SLA', placeholder: 'pill' },
  ...(view.value === 'mine' ? [] : [{ key: 'holder', label: 'Assignee' }]),
  { key: 'actions', label: 'Actions' },
])

/**
 * The due-state groups of E05-R15, in their order. A task that has not started has no due date yet (its SLA starts when
 * it is started), so a not-started task with an SLA is listed as upcoming; a task without an SLA, started or not, is listed
 * as having no SLA.
 */
const GROUPS: readonly DataTableGroup[] = [
  { key: 'breached', label: 'Breached' },
  { key: 'today', label: 'Due today' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'none', label: 'No SLA' },
  { key: 'closed', label: 'Closed' },
]

/** A task not yet started whose SLA will give it a due date once it is. */
function awaitsStart(item: TaskListItem): boolean {
  return item.status === 'NotYetStarted' && item.slaBusinessDays !== null
}

function groupKey(item: TaskListItem): string {
  if (item.isSlaBreached || item.dueState === 'Overdue') {
    return 'breached'
  }
  switch (item.dueState) {
    case 'DueToday':
      return 'today'
    case 'Upcoming':
      return 'upcoming'
    case 'NoDueDate':
      return awaitsStart(item) ? 'upcoming' : 'none'
    default:
      return 'closed'
  }
}

function groupOf(item: TaskListItem): DataTableGroup {
  const key = groupKey(item)
  return GROUPS.find((group) => group.key === key) ?? { key, label: key }
}

/** The loaded tasks in group order, keeping the requested sort within each group. */
const groupedRows = computed(() => {
  const order = (item: TaskListItem): number => GROUPS.findIndex((group) => group.key === groupKey(item))
  return list.items.value
    .map((item, position) => ({ item, position }))
    .sort((a, b) => order(a.item) - order(b.item) || a.position - b.position)
    .map((entry) => entry.item)
})

/** The tab's name with how many tasks the view holds under the filters, once known. */
function tabLabel(item: { value: TaskListViewName; label: string }): string {
  return counts.value === null ? item.label : `${item.label} (${String(counts.value[item.value])})`
}

const pageTitle = computed(() => views.value.find((item) => item.value === view.value)?.label ?? 'Tasks')

const tabs = ref<HTMLButtonElement[]>([])

function chooseView(value: TaskListViewName): void {
  setQuery({ view: value === 'mine' ? '' : value })
}

/** Arrow keys, Home and End move between the tabs (the ARIA tabs pattern, activation follows focus). */
async function onTabKey(event: KeyboardEvent, position: number): Promise<void> {
  const count = views.value.length
  const target = { ArrowRight: position + 1, ArrowLeft: position - 1 + count, Home: 0, End: count - 1 }[event.key]
  if (target === undefined) {
    return
  }
  event.preventDefault()
  const next = views.value[target % count]
  if (next !== undefined) {
    chooseView(next.value)
    await nextTick()
    tabs.value[target % count]?.focus()
  }
}

const sort = computed<TableSort>(() => {
  const raw = sortValue.value === '' ? 'dueDate' : sortValue.value
  return { key: raw.replace(/^-/, ''), direction: raw.startsWith('-') ? 'desc' : 'asc' }
})

function onSort(key: string): void {
  const same = sort.value.key === key
  const descending = same ? sort.value.direction === 'asc' : key === 'priority'
  setQuery({ sort: `${descending ? '-' : ''}${key}` })
}

const SORT_OPTIONS = [
  { value: '', label: 'Due date, earliest first' },
  { value: '-dueDate', label: 'Due date, latest first' },
  { value: '-priority', label: 'Priority, highest first' },
  { value: 'priority', label: 'Priority, lowest first' },
  { value: '-created', label: 'Newest first' },
  { value: 'created', label: 'Oldest first' },
  { value: 'taskNumber', label: 'Task number, ascending' },
  { value: '-taskNumber', label: 'Task number, descending' },
] as const

interface FilterDefinition {
  key: string
  label: string
  options: readonly SelectOption[]
  value: string
}

const filterDefinitions = computed<FilterDefinition[]>(() => [
  { key: 'status', label: 'Status', options: TASK_STATUS_OPTIONS, value: filters.value.status },
  { key: 'due', label: 'Due', options: TASK_DUE_OPTIONS, value: filters.value.due },
  { key: 'priority', label: 'Priority', options: TASK_PRIORITY_OPTIONS, value: filters.value.priority },
  { key: 'caseType', label: 'Case type', options: CASE_TYPE_OPTIONS, value: filters.value.caseType },
  { key: 'productProviderId', label: 'Provider', options: lookups.optionsFor('providers', 'All providers'), value: filters.value.productProviderId },
  { key: 'branchId', label: 'Branch', options: lookups.optionsFor('branches', 'All branches'), value: filters.value.branchId },
  { key: 'sort', label: 'Sort by', options: SORT_OPTIONS, value: sortValue.value },
])

const filtered = computed(() => ['search', 'status', 'due', 'priority', 'caseType', 'productProviderId', 'branchId'].some((key) => single(route.query[key]) !== ''))

function clearFilters(): void {
  setQuery(Object.fromEntries(['search', 'status', 'due', 'priority', 'caseType', 'productProviderId', 'branchId'].map((key) => [key, ''])))
}

const emptyMessage = computed(() => {
  if (filtered.value) {
    return filters.value.search === '' ? 'No tasks match these filters.' : `No tasks match "${filters.value.search}" and these filters.`
  }
  return view.value === 'mine' ? 'You hold no open tasks at the moment.' : 'There are no open tasks in your scope.'
})

const STATUS_TONES: Readonly<Record<string, StatusTone>> = { NotYetStarted: 'neutral', InProgress: 'warning', Completed: 'success', Cancelled: 'danger' }
const DUE_TONES: Readonly<Record<string, StatusTone>> = { Overdue: 'danger', DueToday: 'warning', Upcoming: 'success', NoDueDate: 'neutral' }

/** The SLA column: the due state, or why there is no due date. */
function slaLabel(item: TaskListItem): string {
  if (item.isSlaBreached || item.dueState === 'Overdue') {
    return 'Breached'
  }
  if (item.dueState === 'NoDueDate') {
    // An SLA state, not the task's status: worded so it is not read as the status Not Yet Started (frames 12 and 32).
    return awaitsStart(item) ? 'SLA not started' : 'No SLA'
  }
  return item.dueState === null ? 'Closed' : dueStateLabel(item.dueState)
}

function slaTone(item: TaskListItem): StatusTone {
  return item.isSlaBreached ? 'danger' : (DUE_TONES[item.dueState ?? ''] ?? 'neutral')
}

/** The holder; none for a task recorded in a queue before BRS v1.7, until it is reassigned. */
function holderOf(item: TaskListItem): string {
  if (item.assigneeUserId !== null) {
    return item.assigneeUserId === session.me?.userId ? 'You' : (item.holderName ?? 'Another user')
  }
  return '–'
}

// ---- single and bulk actions

const notice = ref<{ text: string; stale: boolean } | null>(null)
const busy = ref(false)
const bulkSummary = ref<{ action: string; succeeded: number; failed: { number: string; text: string }[] } | null>(null)
const reassigning = ref(false)
const reassignError = ref<string | undefined>(undefined)
const history = ref<TaskListItem | null>(null)

function describe(error: ApiError): { text: string; stale: boolean } {
  return { text: taskRefusalMessage(error), stale: error.status === 409 }
}

function reloadLatest(): void {
  notice.value = null
  void list.reload()
}

const summaryText = computed(() => {
  const summary = bulkSummary.value
  if (summary === null) {
    return ''
  }
  const done = `${String(summary.succeeded)} ${summary.succeeded === 1 ? 'task' : 'tasks'} ${summary.action}`
  return summary.failed.length === 0 ? `${done}.` : `${done}; ${String(summary.failed.length)} could not be ${summary.action}:`
})

function summarise(action: string, tasks: readonly TaskListItem[], result: BulkResult): void {
  const numbers = new Map(tasks.map((item) => [item.id, item.taskNumber]))
  bulkSummary.value = {
    action,
    succeeded: result.succeeded.length,
    failed: result.failed.map((failure: BulkFailure) => ({ number: numbers.get(failure.taskId) ?? 'Another task', text: failureText(failure) })),
  }
}

async function bulk(action: string, run: (tasks: { id: string; version: number }[]) => Promise<BulkResult>): Promise<boolean> {
  const tasks = selectedTasks.value
  busy.value = true
  notice.value = null
  bulkSummary.value = null
  try {
    const result = await run(tasks.map((item) => ({ id: item.id, version: item.version })))
    summarise(action, tasks, result)
    selected.value = new Set()
    await list.reload()
    return true
  } catch (caught) {
    notice.value = describe(asApiError(caught))
    return false
  } finally {
    busy.value = false
  }
}

function bulkStart(): void {
  void bulk('started', bulkStartTasks)
}

async function confirmReassign(choice: BulkReassignChoice): Promise<void> {
  reassignError.value = undefined
  const done = await bulk('reassigned', (tasks) => bulkReassignTasks({ tasks, ...choice }))
  if (done) {
    reassigning.value = false
  } else {
    reassignError.value = notice.value?.text
    notice.value = null
  }
}
</script>

<template>
  <PageHeader
    :title="pageTitle"
    :breadcrumb="[{ label: 'Tasks' }]"
  >
    <template
      v-if="canExecute"
      #actions
    >
      <button
        v-if="canReassign"
        type="button"
        class="button"
        :disabled="busy || selectedTasks.length === 0"
        @click="reassigning = true; reassignError = undefined"
      >
        Reassign
      </button>
      <button
        type="button"
        class="button button--primary"
        :disabled="busy || selectedTasks.length === 0"
        @click="bulkStart"
      >
        Start selected{{ selectedTasks.length > 0 ? ` (${String(selectedTasks.length)})` : '' }}
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <div
      class="tabs"
      role="tablist"
      aria-label="Which tasks to list"
    >
      <button
        v-for="(item, position) in views"
        :id="`tasks-tab-${item.value}`"
        :key="item.value"
        ref="tabs"
        type="button"
        role="tab"
        class="tabs__tab"
        :aria-selected="view === item.value ? 'true' : 'false'"
        aria-controls="tasks-panel"
        :tabindex="view === item.value ? 0 : -1"
        @click="chooseView(item.value)"
        @keydown="onTabKey($event, position)"
      >
        {{ tabLabel(item) }}
      </button>
    </div>
    <div
      id="tasks-panel"
      role="tabpanel"
      :aria-labelledby="`tasks-tab-${view}`"
    >
      <div class="filters">
        <TextInput
          v-model="searchText"
          label="Search tasks"
          type="search"
          hint="Task number or title"
          :maxlength="TASK_SEARCH_MAX_LENGTH"
        />
        <SelectInput
          v-for="filter in filterDefinitions"
          :key="filter.key"
          :label="filter.label"
          :options="filter.options"
          :model-value="filter.value"
          @update:model-value="setQuery({ [filter.key]: $event })"
        />
      </div>
      <ToastMessage
        v-if="notice !== null"
        tone="danger"
        @dismiss="notice = null"
      >
        {{ notice.text }}
        <button
          v-if="notice.stale"
          type="button"
          class="button"
          @click="reloadLatest"
        >
          Reload the list
        </button>
      </ToastMessage>
      <ToastMessage
        v-if="bulkSummary !== null"
        :tone="bulkSummary.failed.length === 0 ? 'success' : 'warning'"
        @dismiss="bulkSummary = null"
      >
        <p class="summary">
          {{ summaryText }}
        </p>
        <ul
          v-if="bulkSummary.failed.length > 0"
          class="failures"
        >
          <li
            v-for="(failure, index) in bulkSummary.failed"
            :key="index"
          >
            <strong>{{ failure.number }}</strong>: {{ failure.text }}
          </li>
        </ul>
      </ToastMessage>
      <p
        v-if="canExecute && selectedTasks.length > 0"
        class="selected-count"
        role="status"
      >
        {{ selectedTasks.length }} selected
      </p>
      <div
        v-if="canExecute && list.items.value.length > 0"
        class="select-all"
      >
        <input
          id="select-all-tasks"
          type="checkbox"
          :checked="allSelected"
          @change="toggleAll(($event.target as HTMLInputElement).checked)"
        >
        <label for="select-all-tasks">Select all tasks loaded</label>
      </div>
      <div
        v-else-if="canExecute && list.state.value === 'loading'"
        class="select-all select-all--pending"
        aria-hidden="true"
      >
        <input
          type="checkbox"
          disabled
          tabindex="-1"
        >
        <label>Select all tasks loaded</label>
      </div>
      <LiveListNotice
        :announcement="live.announcement.value"
        :new-items="live.newItems.value"
        @refresh="live.refresh"
      />
      <DataTable
        label="Tasks"
        :columns="columns"
        :rows="groupedRows"
        :row-key="(row: TaskListItem) => row.id"
        :group-of="groupOf"
        :state="list.state.value"
        :busy="list.refreshing.value"
        :row-highlighted="live.highlighted"
        :error="list.error.value"
        :empty-message="emptyMessage"
        :sort="sort"
        :has-more="list.hasMore.value"
        :loading-more="list.loadingMore.value"
        :more-error="list.moreError.value?.title"
        @sort="onSort"
        @retry="list.reload"
        @load-more="list.loadMore"
      >
        <template #empty-action>
          <button
            v-if="filtered"
            type="button"
            class="button"
            @click="clearFilters"
          >
            Clear filters
          </button>
        </template>
        <template #cell-select="{ row }">
          <input
            type="checkbox"
            :aria-label="`Select task ${row.taskNumber}`"
            :checked="selected.has(row.id)"
            @change="toggle(row, ($event.target as HTMLInputElement).checked)"
          >
        </template>
        <template #cell-taskNumber="{ row }">
          <RouterLink
            class="task-title"
            :to="{ name: 'task', params: { id: row.id } }"
          >
            {{ row.title }}
          </RouterLink>
          <span class="note">
            {{ row.taskNumber }}
            <template v-if="row.caseNumber !== null">
              ·
              <RouterLink :to="{ name: 'case', params: { id: row.caseId } }">{{ row.caseNumber }}</RouterLink>
            </template>
            <template v-if="row.caseType !== null">
              · {{ typeLabel(row.caseType) }}
            </template>
            <template v-if="row.isMandatory">
              · Mandatory
            </template>
          </span>
        </template>
        <template #cell-client="{ row }">
          {{ row.clientSurname ?? '–' }}
        </template>
        <template #cell-provider="{ row }">
          {{ row.providerName ?? '–' }}
        </template>
        <template #cell-status="{ row }">
          <StatusPill
            :status="row.status"
            :label="taskStatusLabel(row.status)"
            :tone="STATUS_TONES[row.status] ?? 'neutral'"
          />
        </template>
        <template #cell-dueDate="{ row }">
          <template v-if="row.dueDate !== null">
            {{ formatDay(row.dueDate) }}
          </template>
          <template v-else-if="row.dueState === null">
            –
          </template>
          <span
            v-else-if="row.slaBusinessDays !== null"
            class="note"
          >{{ awaitsStart(row) ? `${businessDaysText(row.slaBusinessDays)} from the start` : businessDaysText(row.slaBusinessDays) }}</span>
          <span
            v-else
            class="note"
          >No SLA</span>
          <span
            v-if="row.startedAt !== null"
            class="note"
          >Started {{ formatInstantDay(row.startedAt) }}</span>
        </template>
        <template #cell-sla="{ row }">
          <StatusPill
            :status="slaLabel(row)"
            :tone="slaTone(row)"
          />
        </template>
        <template #cell-priority="{ row }">
          <StatusPill
            :status="row.priority"
            :tone="priorityTone(row.priority)"
          />
        </template>
        <template #cell-holder="{ row }">
          {{ holderOf(row) }}
        </template>
        <template #cell-actions="{ row }">
          <div class="button-row row-actions">
            <button
              type="button"
              class="button"
              :aria-label="`History of task ${row.taskNumber}`"
              @click="history = row"
            >
              History
            </button>
          </div>
        </template>
      </DataTable>
      <BulkReassignDialog
        v-if="reassigning && selectedTasks[0] !== undefined"
        :task-id="selectedTasks[0].id"
        :count="selectedTasks.length"
        :busy="busy"
        :error-message="reassignError"
        @confirm="confirmReassign"
        @cancel="reassigning = false"
      />
      <TaskHistoryDialog
        v-if="history !== null"
        :task-id="history.id"
        :task-number="history.taskNumber"
        @close="history = null"
      />
    </div>
  </div>
</template>

<style scoped>
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.5rem;
  margin-bottom: 1.25rem;
  border-bottom: 1px solid var(--border-default);
}

.tabs__tab {
  padding: 0.5rem 0.25rem;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  cursor: pointer;
}

.tabs__tab[aria-selected='true'] {
  border-bottom-color: var(--accent-primary);
  color: var(--accent-text);
  font-weight: 600;
}

.selected-count {
  margin: 0 0 0.5rem;
  color: var(--text-secondary);
}

.task-title {
  display: block;
  font-weight: 600;
}

.filters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: 0.75rem 1rem;
  align-items: start;
  margin-bottom: 1rem;
}

.select-all {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 0.5rem;
}

.select-all--pending {
  /* Keeps the room the row takes once there are tasks, so the table does not move down when they arrive. */
  visibility: hidden;
}

.summary {
  margin: 0;
}

.failures {
  margin: 0.25rem 0 0;
  padding-left: 1.25rem;
}

.note {
  display: block;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.row-actions .button {
  padding: 0.375rem 0.75rem;
}
</style>

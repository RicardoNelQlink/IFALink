<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import CheckboxInput from '../../components/CheckboxInput.vue'
import DataTable, { type DataTableColumn, type TableSort } from '../../components/DataTable.vue'
import FormField from '../../components/FormField.vue'
import LiveListNotice from '../../components/LiveListNotice.vue'
import PageHeader from '../../components/PageHeader.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import StatusPill, { type StatusTone } from '../../components/StatusPill.vue'
import TextInput from '../../components/TextInput.vue'
import { dueGroupLabel, dueGroupOf } from '../dashboards/dashboardsApi'
import { useKeysetList } from '../../composables/useKeysetList'
import { useLiveList } from '../../composables/useLiveList'
import { focusListSearch, useShortcuts } from '../../composables/useShortcuts'
import { useSessionStore } from '../../stores/session'
import { formatDateTime, formatDay } from '../admin/format'
import { ntuReasonLabel } from './caseDetailApi'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import {
  CASE_OUTCOME_OPTIONS,
  CASE_SEARCH_MAX_LENGTH,
  CASE_SLA_OPTIONS,
  CASE_STATUS_OPTIONS,
  CASE_TYPE_OPTIONS,
  listCases,
  SORT_FIELDS,
  statusLabel,
  typeLabel,
  type CaseFilters,
  type CaseListItem,
} from './casesApi'

/**
 * Cases (`content.view`, E04-R08). Every filter and the sort live in the route query so Back from a
 * case restores the list. Operational Administrators open on their own cases ("My cases"); anyone
 * can switch to every case in their scope. The filters and sort are applied by the API and the list
 * is read page by page with its cursor. The due date and SLA columns, the SLA breached filter and
 * their sorts come from the API (E04-R08, E05-R11). The search box (E04-R03; frame 03 "Filter by case ID, client or
 * policy") is sent to the API once the typing pauses, as the task list's is; the API searches within the caller's scope.
 */
const route = useRoute()
const router = useRouter()
useShortcuts([{ keys: 'Alt+Shift+F', description: 'Search this list', handler: focusListSearch }])
const session = useSessionStore()

function single(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}

const isOperationalAdministrator = computed(() => session.me?.roles.includes('OperationalAdministrator') ?? false)

const initiatedByMe = computed(() => single(route.query['initiatedBy']) === 'me')

/** An explicit view wins; a dashboard link (`assignee=me`, `initiatedBy=me`) names its own; else the role decides. */
const mine = computed(() => {
  const view = single(route.query['view'])
  if (view !== '') {
    return view === 'mine'
  }
  if (single(route.query['assignee']) === 'me') {
    return true
  }
  return initiatedByMe.value ? false : isOperationalAdministrator.value
})

const dueFilter = computed(() => dueGroupOf(single(route.query['due'])))

const sortValue = computed(() => {
  const raw = single(route.query['sort'])
  return SORT_FIELDS.some((field) => field === raw.replace(/^-/, '')) ? raw : ''
})

const slaFilter = computed(() => {
  const raw = single(route.query['slaBreached'])
  return raw === 'true' || raw === 'false' ? raw : ''
})

const outcomeFilter = computed(() => {
  const raw = single(route.query['membershipOutcome'])
  return raw === 'Approved' || raw === 'Rejected' ? raw : ''
})

const filters = computed<CaseFilters>(() => ({
  caseType: single(route.query['caseType']),
  status: single(route.query['status']),
  productProviderId: single(route.query['productProviderId']),
  branchId: single(route.query['branchId']),
  brokerConsultantStaffId: single(route.query['brokerConsultantStaffId']),
  marketingAssistantStaffId: single(route.query['marketingAssistantStaffId']),
  createdFrom: single(route.query['createdFrom']),
  createdTo: single(route.query['createdTo']),
  completedFrom: single(route.query['completedFrom']),
  completedTo: single(route.query['completedTo']),
  closedAsNtu: single(route.query['closedAsNtu']) === 'true',
  slaBreached: slaFilter.value,
  mine: mine.value,
  due: dueFilter.value,
  initiatedByMe: initiatedByMe.value,
  membershipOutcome: outcomeFilter.value,
  search: single(route.query['search']).trim().slice(0, CASE_SEARCH_MAX_LENGTH),
  sort: sortValue.value,
}))

function setQuery(patch: Record<string, string>): void {
  const merged: LocationQueryRaw = { ...route.query, ...patch }
  const next = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== ''))
  void router.replace({ query: next })
}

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
    const next = text.trim().slice(0, CASE_SEARCH_MAX_LENGTH)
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

const list = useKeysetList<CaseListItem>((cursor, signal) => listCases(filters.value, cursor, signal), [filters], {
  keepOnWatch: true,
  // ADR-0064: Back from a case shows the last first page at once while it is read again.
  cache: { list: 'cases', filters: () => filters.value },
})
// ADR-0065 (IFALink-qe04): a notification about a case reads the first page again in place and marks the linked row.
const live = useLiveList(list, 'Case')
const lookups = useLookupOptions(() => ['providers', 'branches', 'staff:BrokerConsultant', 'staff:MarketingAssistant'])

const columns: readonly DataTableColumn[] = [
  { key: 'caseNumber', label: 'Case', sortable: true },
  { key: 'caseType', label: 'Type', placeholder: 'pill' },
  { key: 'client', label: 'Client / policy' },
  { key: 'provider', label: 'Provider' },
  { key: 'branch', label: 'Branch' },
  { key: 'assignee', label: 'Assigned to' },
  { key: 'status', label: 'Status', sortable: true, placeholder: 'pill' },
  { key: 'priority', label: 'Priority', sortable: true, placeholder: 'pill' },
  { key: 'dueDate', label: 'Due', sortable: true },
  { key: 'slaBreach', label: 'SLA', sortable: true },
  { key: 'created', label: 'Created', sortable: true },
]

const sort = computed<TableSort>(() => {
  const raw = sortValue.value === '' ? '-created' : sortValue.value
  return { key: raw.replace(/^-/, ''), direction: raw.startsWith('-') ? 'desc' : 'asc' }
})

function onSort(key: string): void {
  const same = sort.value.key === key
  const descending = same ? sort.value.direction === 'asc' : key === 'created' || key === 'priority' || key === 'slaBreach'
  setQuery({ sort: `${descending ? '-' : ''}${key}` })
}

const SORT_OPTIONS = [
  { value: '', label: 'Newest first' },
  { value: 'created', label: 'Oldest first' },
  { value: '-priority', label: 'Priority, highest first' },
  { value: 'priority', label: 'Priority, lowest first' },
  { value: 'status', label: 'Status' },
  { value: 'caseNumber', label: 'Case number, ascending' },
  { value: '-caseNumber', label: 'Case number, descending' },
  { value: 'dueDate', label: 'Due date, earliest first' },
  { value: '-dueDate', label: 'Due date, latest first' },
  { value: '-slaBreach', label: 'SLA breached first' },
  { value: 'slaBreach', label: 'SLA breached last' },
] as const

interface FilterDefinition {
  key: string
  label: string
  options: readonly SelectOption[]
  value: string
}

/** Frame 03: the case type filter reads "Case type: All". */
const CASE_TYPE_FILTER_OPTIONS = CASE_TYPE_OPTIONS.map((option) => (option.value === '' ? { value: '', label: 'All' } : option))

const filterDefinitions = computed<FilterDefinition[]>(() => [
  { key: 'caseType', label: 'Case type', options: CASE_TYPE_FILTER_OPTIONS, value: filters.value.caseType },
  { key: 'status', label: 'Status', options: CASE_STATUS_OPTIONS, value: filters.value.status },
  { key: 'productProviderId', label: 'Provider', options: lookups.optionsFor('providers', 'All providers'), value: filters.value.productProviderId },
  { key: 'branchId', label: 'Branch', options: lookups.optionsFor('branches', 'All branches'), value: filters.value.branchId },
  { key: 'brokerConsultantStaffId', label: 'Broker Consultant', options: lookups.optionsFor('staff:BrokerConsultant', 'All Broker Consultants'), value: filters.value.brokerConsultantStaffId },
  { key: 'marketingAssistantStaffId', label: 'Marketing Assistant', options: lookups.optionsFor('staff:MarketingAssistant', 'All Marketing Assistants'), value: filters.value.marketingAssistantStaffId },
  { key: 'slaBreached', label: 'SLA', options: CASE_SLA_OPTIONS, value: slaFilter.value },
  { key: 'membershipOutcome', label: 'Membership outcome', options: CASE_OUTCOME_OPTIONS, value: outcomeFilter.value },
  { key: 'sort', label: 'Sort by', options: SORT_OPTIONS, value: sortValue.value },
])

/**
 * UX-05: Type, Status and Sort by stay in view; the other filters sit behind "More filters", which says how many of them
 * are applied and is open whenever one is, so an applied filter is never hidden. On a narrow screen the results then start
 * within the first screenful instead of below thirteen fields.
 */
const PRIMARY_FILTERS = new Set(['caseType', 'status', 'sort'])
const primaryFilters = computed(() => filterDefinitions.value.filter((filter) => PRIMARY_FILTERS.has(filter.key)))
const moreFilters = computed(() => filterDefinitions.value.filter((filter) => !PRIMARY_FILTERS.has(filter.key)))
const moreFiltersApplied = computed(
  () =>
    moreFilters.value.filter((filter) => filter.value !== '').length +
    (filters.value.createdFrom === '' ? 0 : 1) +
    (filters.value.createdTo === '' ? 0 : 1) +
    (filters.value.closedAsNtu ? 1 : 0),
)
const moreFiltersOpen = ref(moreFiltersApplied.value > 0)
watch(moreFiltersApplied, (count) => {
  if (count > 0) {
    moreFiltersOpen.value = true
  }
})

function onMoreFiltersToggle(event: Event): void {
  moreFiltersOpen.value = (event.target as HTMLDetailsElement).open
}

const tableState = computed(() => list.state.value)

function clearFilter(key: string): void {
  setQuery(key === 'completed' ? { completedFrom: '', completedTo: '' } : { [key]: '' })
}

/** The completion range a dashboard link carries (E11-R02): shown as a chip, since the list has no field of its own for it. */
const completedChip = computed(() => {
  const { completedFrom: from, completedTo: to } = filters.value
  if (from === '' && to === '') {
    return []
  }
  const text = from === to ? `Completed on ${from}` : from === '' ? `Completed up to ${to}` : to === '' ? `Completed from ${from}` : `Completed ${from} to ${to}`
  return [{ key: 'completed', text }]
})

const activeChips = computed(() => [
  ...(dueFilter.value === '' ? [] : [{ key: 'due', text: `Due: ${dueGroupLabel(dueFilter.value)}` }]),
  ...completedChip.value,
  ...(initiatedByMe.value ? [{ key: 'initiatedBy', text: 'Initiated by me' }] : []),
])

const filtered = computed(
  () =>
    dueFilter.value !== '' ||
    initiatedByMe.value ||
    ['search', 'caseType', 'status', 'productProviderId', 'branchId', 'brokerConsultantStaffId', 'marketingAssistantStaffId', 'createdFrom', 'createdTo', 'completedFrom', 'completedTo', 'slaBreached', 'membershipOutcome'].some((key) => single(route.query[key]) !== '') ||
    filters.value.closedAsNtu,
)

/** Everything `filtered` looks at; the chosen view stays. */
const FILTER_QUERY_KEYS = ['search', 'caseType', 'status', 'productProviderId', 'branchId', 'brokerConsultantStaffId', 'marketingAssistantStaffId', 'createdFrom', 'createdTo', 'completedFrom', 'completedTo', 'slaBreached', 'membershipOutcome', 'closedAsNtu', 'due', 'initiatedBy']

function clearFilters(): void {
  setQuery(Object.fromEntries(FILTER_QUERY_KEYS.map((key) => [key, ''])))
}

const emptyMessage = computed(() => {
  if (filtered.value) {
    return filters.value.search === ''
      ? 'No cases match these filters.'
      : `No cases match "${filters.value.search}" and these filters. Results only include cases in your scope.`
  }
  return mine.value ? 'You hold no cases at the moment.' : 'There are no cases in your scope yet.'
})

function clientOf(row: CaseListItem): string {
  const parts = [row.clientSurname, row.policyNumber].filter((part): part is string => part !== null && part !== '')
  return parts.length === 0 ? row.title : parts.join(' / ')
}

function assigneeOf(row: CaseListItem): string {
  return row.assigneeName ?? '–'
}

function statusTone(row: CaseListItem): StatusTone {
  return row.status === 'Completed' ? 'success' : row.status === 'InProgress' ? 'warning' : row.status === 'Cancelled' ? 'danger' : 'neutral'
}

/**
 * The case status alone (E04-R02: Not Taken Up is a policy status, not a case status). A case closed as NTU is Completed;
 * its NTU indicator is the separate "NTU" tag beside the status, with the NTU reason below (OI-71; IFALink-qf01).
 */
function statusText(row: CaseListItem): string {
  return statusLabel(row.status)
}

/**
 * Frame 03g: the cases the "SLA breached" filter (or the dashboard tile's Breached group) lists, which differ by case type
 * (E05-R11, E05-R18): New Business and Increase cases have no case SLA, Servicing and Quotes cases have one.
 */
const breachedNote = computed(() => slaFilter.value === 'true' || dueFilter.value === 'Breached')

/** Frame 03: an open case without a due date shows why: its SLA has not started, or it has none. A closed case shows a dash. */
function noDueText(row: CaseListItem): string | null {
  if (row.status === 'NotYetStarted') {
    return 'SLA not started'
  }
  return row.status === 'InProgress' ? 'No SLA' : null
}

const PRIORITY_TONES: Readonly<Record<string, StatusTone>> = { High: 'danger', Normal: 'neutral', Low: 'info' }

const TYPE_TONES: Readonly<Record<string, StatusTone>> = {
  NewBusiness: 'info',
  Increase: 'info',
  Servicing: 'neutral',
  Quotes: 'neutral',
  Membership: 'success',
}
</script>

<template>
  <PageHeader
    :title="mine ? 'My cases' : 'All cases'"
    :breadcrumb="[{ label: 'Cases' }]"
  >
    <template
      v-if="session.hasAnyPermission('case.create')"
      #actions
    >
      <RouterLink
        class="button button--primary"
        to="/cases/new"
      >
        New case
      </RouterLink>
    </template>
  </PageHeader>
  <div class="page-body">
    <div
      class="view-switch"
      role="group"
      aria-label="Which cases to list"
    >
      <button
        type="button"
        class="button"
        :aria-pressed="mine"
        @click="setQuery({ view: 'mine', assignee: '' })"
      >
        My cases
      </button>
      <button
        type="button"
        class="button"
        :aria-pressed="!mine"
        @click="setQuery({ view: 'all', assignee: '' })"
      >
        All cases in my scope
      </button>
    </div>
    <ul
      v-if="activeChips.length > 0"
      class="chips"
      aria-label="Active dashboard filters"
    >
      <li
        v-for="chip in activeChips"
        :key="chip.key"
        class="chip"
      >
        {{ chip.text }}
        <button
          type="button"
          class="chip__remove"
          :aria-label="`Remove filter ${chip.text}`"
          @click="clearFilter(chip.key)"
        >
          Remove
        </button>
      </li>
    </ul>
    <div class="filters">
      <TextInput
        v-model="searchText"
        class="filters__search"
        label="Search cases"
        type="search"
        hint="Case number, client or policy"
        :maxlength="CASE_SEARCH_MAX_LENGTH"
      />
      <SelectInput
        v-for="filter in primaryFilters"
        :key="filter.key"
        :label="filter.label"
        :options="filter.options"
        :model-value="filter.value"
        @update:model-value="setQuery({ [filter.key]: $event })"
      />
    </div>
    <details
      class="more-filters"
      :open="moreFiltersOpen"
      @toggle="onMoreFiltersToggle"
    >
      <summary class="more-filters__summary">
        More filters<template v-if="moreFiltersApplied > 0">
          ({{ moreFiltersApplied }} applied)
        </template>
      </summary>
      <div class="filters">
        <SelectInput
          v-for="filter in moreFilters"
          :key="filter.key"
          :label="filter.label"
          :options="filter.options"
          :model-value="filter.value"
          @update:model-value="setQuery({ [filter.key]: $event })"
        />
        <FormField
          v-slot="{ id, describedby }"
          label="Created from"
        >
          <input
            :id="id"
            class="form-control"
            type="date"
            :value="filters.createdFrom"
            :aria-describedby="describedby"
            @change="setQuery({ createdFrom: ($event.target as HTMLInputElement).value })"
          >
        </FormField>
        <FormField
          v-slot="{ id, describedby }"
          label="Created to"
        >
          <input
            :id="id"
            class="form-control"
            type="date"
            :value="filters.createdTo"
            :aria-describedby="describedby"
            @change="setQuery({ createdTo: ($event.target as HTMLInputElement).value })"
          >
        </FormField>
        <CheckboxInput
          :model-value="filters.closedAsNtu"
          label="Closed as NTU"
          @update:model-value="setQuery({ closedAsNtu: $event ? 'true' : '' })"
        />
      </div>
    </details>
    <LiveListNotice
      :announcement="live.announcement.value"
      :new-items="live.newItems.value"
      @refresh="live.refresh"
    />
    <DataTable
      label="Cases"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: CaseListItem) => row.id"
      :row-to="(row: CaseListItem) => ({ name: 'case', params: { id: row.id } })"
      :state="tableState"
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
        <RouterLink
          v-if="session.hasAnyPermission('case.create')"
          class="button"
          to="/cases/new"
        >
          Create a case
        </RouterLink>
      </template>
      <template #cell-caseNumber="{ row }">
        {{ row.caseNumber }}
      </template>
      <template #cell-caseType="{ row }">
        <StatusPill
          :status="row.caseType"
          :label="typeLabel(row.caseType)"
          :tone="TYPE_TONES[row.caseType] ?? 'neutral'"
        />
        <span
          v-if="row.servicingTypeName !== null"
          class="ntu-reason"
        >{{ row.servicingTypeName }}</span>
      </template>
      <template #cell-client="{ row }">
        {{ clientOf(row) }}
      </template>
      <template #cell-provider="{ row }">
        {{ row.providerName ?? '–' }}
      </template>
      <template #cell-branch="{ row }">
        {{ row.branchName ?? '–' }}
      </template>
      <template #cell-assignee="{ row }">
        {{ assigneeOf(row) }}
      </template>
      <template #cell-status="{ row }">
        <span class="status-stack">
          <StatusPill
            :status="row.status"
            :label="statusText(row)"
            :tone="statusTone(row)"
          />
          <StatusPill
            v-if="row.closedAsNtu"
            status="NTU"
            label="NTU"
            tone="danger"
            title="Not Taken Up: the policy was not taken up"
            data-testid="case-ntu-tag"
          />
        </span>
        <span
          v-if="row.closedAsNtu && row.ntuReasonCategory !== null"
          class="ntu-reason"
        >{{ ntuReasonLabel(row.ntuReasonCategory) }}</span>
        <span
          v-if="row.membershipOutcome !== null && row.membershipOutcome !== undefined"
          class="ntu-reason"
        >{{ row.membershipOutcome }}</span>
      </template>
      <template #cell-priority="{ row }">
        <StatusPill
          :status="row.priority"
          :tone="PRIORITY_TONES[row.priority] ?? 'neutral'"
        />
      </template>
      <template #cell-dueDate="{ row }">
        <template v-if="row.dueDate !== null">
          {{ formatDay(row.dueDate) }}
        </template>
        <StatusPill
          v-else-if="noDueText(row) !== null"
          :status="noDueText(row) ?? ''"
          tone="neutral"
          data-testid="case-no-due"
        />
        <template v-else>
          –
        </template>
      </template>
      <template #cell-slaBreach="{ row }">
        <StatusPill
          v-if="row.slaBreached"
          status="SLA breached"
          tone="danger"
        />
        <span
          v-else
          class="sla-ok"
        >Within SLA</span>
      </template>
      <template #cell-created="{ row }">
        {{ formatDateTime(row.createdAt) }}
      </template>
    </DataTable>
    <p
      v-if="breachedNote"
      class="list-note"
      data-testid="case-breached-note"
    >
      New Business and Increase cases have no case SLA: they are listed here when one of their tasks has breached its SLA.
      Servicing and Quotes cases are listed when the case SLA has breached.
    </p>
  </div>
</template>

<style scoped>
.view-switch {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.view-switch .button[aria-pressed='true'] {
  background: var(--accent-soft);
  border-color: var(--accent-primary);
  color: var(--accent-text);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.chip {
  display: inline-flex;
  gap: 0.5rem;
  align-items: center;
  padding: 0.25rem 0.75rem;
  border: 1px solid var(--accent-primary);
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.chip__remove {
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.filters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: 0.75rem 1rem;
  align-items: start;
  margin-bottom: 1rem;
}

.filters__search {
  grid-column: span 2;
}

@media (max-width: 30rem) {
  .filters__search {
    grid-column: auto;
  }
}

.filters :deep(input[type='date']) {
  box-sizing: border-box;
  height: 2.5rem;
}

.filters > :last-child {
  align-self: end;
}

.more-filters {
  margin-bottom: 1rem;
}

.more-filters > .filters {
  margin-top: 0.75rem;
  margin-bottom: 0;
}

.more-filters__summary {
  width: fit-content;
  color: var(--accent-text);
  font-weight: 600;
  cursor: pointer;
}

.sla-ok {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.status-stack {
  display: inline-flex;
  flex-direction: column;
  gap: 0.25rem;
  align-items: flex-start;
}

.list-note {
  margin: 1rem 0 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.ntu-reason {
  display: block;
  margin-top: 0.25rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}
</style>

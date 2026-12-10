<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import DataTable, { type DataTableColumn, type TableSort } from '../../components/DataTable.vue'
import AppIcon from '../../components/AppIcon.vue'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill, { type StatusTone } from '../../components/StatusPill.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { focusListSearch, useShortcuts } from '../../composables/useShortcuts'
import { useSessionStore } from '../../stores/session'
import { formatDay } from '../admin/format'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import {
  clientName,
  FILTER_KEYS,
  formatRand,
  listPolicies,
  MATCH_OPTIONS,
  POLICY_SORT_FIELDS,
  POLICY_STATUS_OPTIONS,
  policyStatusLabel,
  type PolicyFilters,
  type PolicyListItem,
} from './policiesApi'

type SearchField = 'auto' | 'policyId' | 'policyNumber' | 'legacyReference' | 'client'
const TEXT_KEYS = ['policyId', 'policyNumber', 'legacyReference', 'client'] as const

/**
 * Policy search (`content.view`, E03-R10; frames 15 and 15b): one search box for the policy ID, policy number, legacy
 * reference or client surname (in any case, anywhere in the text or at its start), read as the field chosen beside it
 * or, by default, as a policy ID when it is all digits, a policy number when it holds a digit, and a surname otherwise;
 * filter chips for status, provider, product, broker, brokerage, branch, text matching and the date submitted. The search and filters live in the route query so that Back from a policy
 * restores them; the API applies them within the caller's data scope and the list is read page by page with its
 * cursor. A row opens the policy view.
 */
const route = useRoute()
const router = useRouter()
useShortcuts([{ keys: 'Alt+Shift+F', description: 'Search this list', handler: focusListSearch }])

function single(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}

const filters = computed<PolicyFilters>(() => {
  const raw = Object.fromEntries(FILTER_KEYS.map((key) => [key, single(route.query[key])])) as unknown as PolicyFilters
  const sortField = raw.sort.replace(/^-/, '')
  return {
    ...raw,
    match: raw.match === 'prefix' ? 'prefix' : '',
    sort: POLICY_SORT_FIELDS.some((field) => field === sortField) ? raw.sort : '',
  }
})

function setQuery(patch: Record<string, string>): void {
  const merged: LocationQueryRaw = { ...route.query, ...patch }
  const next = Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== ''))
  void router.replace({ query: next })
}

// What is typed is applied on Search (or Enter), so that every key press does not read the list again.
const typed = ref('')
const searchField = ref<SearchField>('auto')
const SEARCH_FIELDS: readonly { value: SearchField; label: string }[] = [
  { value: 'auto', label: 'Any' },
  { value: 'policyId', label: 'Policy ID' },
  { value: 'policyNumber', label: 'Policy number' },
  { value: 'legacyReference', label: 'Legacy reference' },
  { value: 'client', label: 'Surname' },
]
watch(
  filters,
  (value) => {
    const key = TEXT_KEYS.find((candidate) => value[candidate] !== '')
    typed.value = key === undefined ? '' : value[key]
    if (key !== undefined && searchField.value !== 'auto') {
      searchField.value = key
    }
  },
  { immediate: true },
)

/** Where the typed text is searched: the field chosen, or the one the text looks like. */
function fieldFor(text: string): Exclude<SearchField, 'auto'> {
  if (searchField.value !== 'auto') {
    return searchField.value
  }
  if (/^\d+$/.test(text)) {
    return 'policyId'
  }
  return /\d/.test(text) ? 'policyNumber' : 'client'
}

function search(): void {
  const text = typed.value.trim()
  const field = text === '' ? null : fieldFor(text)
  setQuery(Object.fromEntries(TEXT_KEYS.map((key) => [key, key === field ? text : ''])))
}

const searchedText = computed(() => TEXT_KEYS.map((key) => filters.value[key]).find((value) => value !== '') ?? '')

function clear(): void {
  void router.replace({ query: {} })
}

/** How many policies match the search, from the first page of the last read; null until a read has succeeded. */
const totalCount = ref<number | null>(null)

const list = useKeysetList<PolicyListItem, number>(
  async (cursor, signal) => {
    const page = await listPolicies(filters.value, cursor, signal)
    if (cursor === null) {
      totalCount.value = page.totalCount
    }
    return { ...page, side: page.totalCount }
  },
  [filters],
  {
    keepOnWatch: true,
    // ADR-0064: Back from a policy shows the last first page and its total at once while they are read again.
    cache: {
      list: 'policies',
      filters: () => filters.value,
      restore: (kept) => {
        totalCount.value = kept
      },
    },
  },
)
const lookups = useLookupOptions(() => ['providers', 'products', 'brokers', 'brokerages', 'branches'])

const columns: readonly DataTableColumn[] = [
  { key: 'policyId', label: 'Policy ID', sortable: true },
  { key: 'policyNumber', label: 'Policy number' },
  { key: 'client', label: 'Policy owner / life assured', sortable: true },
  { key: 'provider', label: 'Provider and product' },
  { key: 'broker', label: 'Broker' },
  { key: 'monthlyPremium', label: 'Monthly premium' },
  { key: 'annualPremium', label: 'Annual premium' },
  { key: 'dateSubmitted', label: 'Date submitted', sortable: true },
  { key: 'status', label: 'Status', sortable: true, placeholder: 'pill' },
]

/** The filter chips: a label and a select each; "All" when not set. */
const chips = computed(() => [
  { key: 'status', label: 'Status', options: POLICY_STATUS_OPTIONS },
  { key: 'productProviderId', label: 'Provider', options: lookups.optionsFor('providers', 'All') },
  { key: 'productId', label: 'Product', options: lookups.optionsFor('products', 'All') },
  { key: 'branchId', label: 'Branch', options: lookups.optionsFor('branches', 'All') },
  { key: 'brokerId', label: 'Broker', options: lookups.optionsFor('brokers', 'All') },
  { key: 'brokerageId', label: 'Brokerage', options: lookups.optionsFor('brokerages', 'All') },
  { key: 'match', label: 'Text', options: MATCH_OPTIONS },
] as const)

function chipValue(key: (typeof chips.value)[number]['key']): string {
  return filters.value[key]
}

/** Table column keys and the API's sort fields differ for the client column only. */
const SORT_FIELD_OF: Readonly<Record<string, string>> = { client: 'policyOwnerSurname' }
const COLUMN_OF: Readonly<Record<string, string>> = { policyOwnerSurname: 'client' }

const sort = computed<TableSort>(() => {
  const raw = filters.value.sort === '' ? 'policyId' : filters.value.sort
  const field = raw.replace(/^-/, '')
  return { key: COLUMN_OF[field] ?? field, direction: raw.startsWith('-') ? 'desc' : 'asc' }
})

function onSort(key: string): void {
  const field = SORT_FIELD_OF[key] ?? key
  const same = sort.value.key === key
  const descending = same ? sort.value.direction === 'asc' : field === 'dateSubmitted'
  setQuery({ sort: `${descending ? '-' : ''}${field}` })
}

const filtered = computed(() => FILTER_KEYS.some((key) => key !== 'sort' && key !== 'match' && filters.value[key] !== ''))

const emptyMessage = computed(() => {
  if (!filtered.value) {
    return 'There are no policies in your scope yet.'
  }
  const heading = searchedText.value === '' ? 'No policies match these filters.' : `No policies match "${searchedText.value}".`
  return `${heading} Check the number, or search by policy ID, surname or legacy reference. Results only include policies in your scope.`
})

const STATUS_TONES: Readonly<Record<string, StatusTone>> = {
  Accepted: 'success',
  Lapse: 'danger',
  NotTakenUp: 'danger',
  Outstanding: 'warning',
  OutstandingFinalOffer: 'warning',
  OutstandingParked: 'warning',
  FinalOffer: 'info',
  Upgrade: 'info',
  Cancelled: 'danger',
}

function name(list: string, id: string | null): string {
  return lookups.nameOf(list, id) ?? '–'
}

function initialled(initials: string | null, surname: string | null): string | null {
  if (surname === null) {
    return null
  }
  return initials === null || initials === '' ? surname : `${initials}. ${surname}`
}

/** OI-31: the System Administrator's direct creation, for a migration correction. */
const session = useSessionStore()
const canCreate = computed(() => session.hasAnyPermission('config.masterdata.manage'))
</script>

<template>
  <PageHeader
    title="Policy search"
    :breadcrumb="[{ label: 'Policies' }]"
  >
    <template #actions>
      <RouterLink
        v-if="canCreate"
        class="button"
        :to="{ name: 'policy-create' }"
      >
        Create policy
      </RouterLink>
    </template>
  </PageHeader>
  <div class="page-body">
    <form
      class="search"
      role="search"
      aria-label="Search policies"
      @submit.prevent="search"
    >
      <div class="search__box">
        <AppIcon
          name="search"
          :size="18"
        />
        <label
          for="policy-search-text"
          class="sr-only"
        >Policy ID, number, legacy reference or surname</label>
        <input
          id="policy-search-text"
          v-model="typed"
          class="search__input"
          type="search"
          placeholder="Policy ID, number or surname"
          autocomplete="off"
        >
        <label
          for="policy-search-field"
          class="sr-only"
        >Search in</label>
        <select
          id="policy-search-field"
          v-model="searchField"
          class="search__field"
        >
          <option
            v-for="option in SEARCH_FIELDS"
            :key="option.value"
            :value="option.value"
          >
            {{ option.label }}
          </option>
        </select>
        <button
          type="submit"
          class="button button--primary search__go"
        >
          Search
        </button>
      </div>
      <div
        class="chips"
        role="group"
        aria-label="Filters"
      >
        <label
          v-for="chip in chips"
          :key="chip.key"
          :class="['chip', { 'chip--set': chipValue(chip.key) !== '' }]"
        >
          <span>{{ chip.label }}:</span>
          <select
            class="chip__select"
            :value="chipValue(chip.key)"
            @change="setQuery({ [chip.key]: ($event.target as HTMLSelectElement).value })"
          >
            <option
              v-for="option in chip.options"
              :key="option.value"
              :value="option.value"
            >
              {{ option.value === '' && chip.key !== 'match' ? 'All' : option.label }}
            </option>
          </select>
        </label>
        <label :class="['chip', { 'chip--set': filters.from !== '' }]">
          <span>Submitted from:</span>
          <input
            class="chip__select"
            type="date"
            :value="filters.from"
            @change="setQuery({ from: ($event.target as HTMLInputElement).value })"
          >
        </label>
        <label :class="['chip', { 'chip--set': filters.to !== '' }]">
          <span>to:</span>
          <input
            class="chip__select"
            type="date"
            :value="filters.to"
            aria-label="Submitted to"
            @change="setQuery({ to: ($event.target as HTMLInputElement).value })"
          >
        </label>
        <button
          v-if="filtered"
          type="button"
          class="button chips__clear"
          @click="clear"
        >
          Clear filters
        </button>
      </div>
    </form>
    <p
      v-if="totalCount !== null && list.state.value === 'data'"
      class="total"
      role="status"
    >
      {{ totalCount === 1 ? '1 policy found' : `${String(totalCount)} policies found` }}
    </p>
    <p
      v-else-if="list.state.value === 'loading'"
      class="total total--pending"
      aria-hidden="true"
    >
      &nbsp;
    </p>
    <DataTable
      label="Policies"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: PolicyListItem) => row.id"
      :row-to="(row: PolicyListItem) => ({ name: 'policy', params: { id: row.id } })"
      :state="list.state.value"
      :busy="list.refreshing.value"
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
          @click="clear"
        >
          Clear filters
        </button>
        <RouterLink
          v-if="canCreate"
          class="button"
          :to="{ name: 'policy-create' }"
        >
          Add a policy
        </RouterLink>
      </template>
      <template #cell-policyId="{ row }">
        {{ row.policyIdDisplay }}
      </template>
      <template #cell-policyNumber="{ row }">
        {{ row.policyNumber ?? 'Not yet issued' }}
      </template>
      <template #cell-client="{ row }">
        <span class="cell-strong">{{ initialled(row.policyOwnerInitials, row.policyOwnerSurname) ?? clientName({ initials: row.policyOwnerInitials, surname: row.policyOwnerSurname }, { initials: row.lifeAssuredInitials, surname: row.lifeAssuredSurname }) }}</span>
        <span
          v-if="row.lifeAssuredSurname !== null"
          class="cell-note"
        >Life assured: {{ initialled(row.lifeAssuredInitials, row.lifeAssuredSurname) }}</span>
      </template>
      <template #cell-provider="{ row }">
        <span class="cell-strong">{{ name('providers', row.productProviderId) }}</span>
        <span
          v-if="row.productId !== null"
          class="cell-note"
        >{{ name('products', row.productId) }}</span>
      </template>
      <template #cell-broker="{ row }">
        {{ name('brokers', row.brokerId) }}
      </template>
      <template #cell-status="{ row }">
        <StatusPill
          :status="row.status ?? ''"
          :label="policyStatusLabel(row.status)"
          :tone="row.status === null ? 'neutral' : (STATUS_TONES[row.status] ?? 'neutral')"
        />
      </template>
      <template #cell-monthlyPremium="{ row }">
        {{ formatRand(row.monthlyPremium) }}
      </template>
      <template #cell-annualPremium="{ row }">
        {{ formatRand(row.annualPremium) }}
      </template>
      <template #cell-dateSubmitted="{ row }">
        {{ row.dateSubmitted === null ? '–' : formatDay(row.dateSubmitted) }}
      </template>
    </DataTable>
  </div>
</template>

<style scoped>
.total {
  margin: 0 0 0.5rem;
  color: var(--text-secondary);
}

.search {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.search__box {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  max-width: 44rem;
  padding: 0.25rem 0.25rem 0.25rem 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-control);
  background: var(--bg-surface);
  color: var(--text-secondary);
}

.search__input {
  flex: 1 1 12rem;
  min-width: 0;
  padding: 0.5rem 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
}

.search__field {
  field-sizing: content;
  padding: 0.375rem 0.5rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  color: var(--text-primary);
  font: inherit;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.chip {
  display: inline-flex;
  gap: 0.25rem;
  align-items: center;
  padding: 0.125rem 0.25rem 0.125rem 0.75rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--bg-surface);
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.chip--set {
  border-color: var(--accent-primary);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.chip__select {
  max-width: 12rem;
  field-sizing: content;
  padding: 0.25rem;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
}

.chips__clear {
  padding: 0.25rem 0.75rem;
  font-size: 0.8125rem;
}

.cell-strong {
  display: block;
  font-weight: 600;
}

.cell-note {
  display: block;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}
</style>

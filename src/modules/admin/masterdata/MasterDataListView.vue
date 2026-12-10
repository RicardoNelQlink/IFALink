<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import DataTable, { type DataTableColumn, type TableSort } from '../../../components/DataTable.vue'
import FilterBar, { type FilterDefinition } from '../../../components/FilterBar.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import ChangeHistory from '../config/ChangeHistory.vue'
import { useKeysetList } from '../../../composables/useKeysetList'
import { listRecords, type ListQuery } from './api'
import { useLookupOptions } from './useLookupOptions'
import { useKindRoute } from './useKind'
import type { ColumnDefinition, MasterRecord } from './types'

/**
 * The list of one master data kind, driven by its configuration. Search, status, sort and the kind's
 * filters are sent to the API (they live in the route query, so Back from a record restores the
 * list); the list is read page by page with the API's cursor. The code is generated, never typed. A kind kept as
 * configuration under `config.masterdata.manage` shows its change history (BA ruling 2 November 2026, IFALink-k8a).
 */
const props = defineProps<{ kindId: string }>()

const route = useRoute()
const router = useRouter()
const { kind, context, canManage, closedList, listTitle, listCrumbs } = useKindRoute(() => props.kindId)

function single(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}

const listUrl = computed(() => kind.value.uiPath(context.value))
const current = computed<ListQuery>(() => ({
  search: single(route.query['q']),
  status: single(route.query['status']),
  sort: kind.value.columns.some((column) => column.sort === single(route.query['sort'])) ? single(route.query['sort']) : '',
  descending: single(route.query['dir']) === 'desc',
  filters: Object.fromEntries(kind.value.filters.map((filter) => [filter.key, single(route.query[filter.key])])),
  cursor: null,
}))

// Leaving for a record changes the route query: the list keeps what it was asked for until it goes.
const applied = shallowRef(current.value)
watch(current, (value) => {
  if (route.path === listUrl.value) {
    applied.value = value
  }
})

const list = useKeysetList<MasterRecord>(
  (cursor, signal) => listRecords(kind.value, context.value, { ...applied.value, cursor }, signal),
  [applied, () => kind.value.id, () => JSON.stringify(context.value)],
)

const lookups = useLookupOptions(() => [
  ...kind.value.filters.flatMap((filter) => (filter.list === undefined ? [] : [filter.list])),
  ...kind.value.columns.flatMap((column) => {
    const field = kind.value.fields.find((candidate) => candidate.key === column.key)
    return field?.type === 'lookup' && field.list !== undefined ? [field.list] : []
  }),
])

const columns = computed<DataTableColumn[]>(() => [
  ...kind.value.columns.map((column) => ({ key: column.key, label: column.label, sortable: column.sort !== undefined })),
  { key: 'isActive', label: 'Status' },
])

const sort = computed<TableSort>(() => {
  const name = current.value.sort === '' ? kind.value.defaultSort : current.value.sort
  const column = kind.value.columns.find((candidate) => candidate.sort === name)
  return { key: column?.key ?? kind.value.columns[0]?.key ?? 'name', direction: current.value.descending ? 'desc' : 'asc' }
})

function setQuery(patch: Record<string, string>): void {
  const merged: LocationQueryRaw = { ...route.query, ...patch }
  void router.replace({ query: Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== '')) })
}

function onSort(key: string): void {
  const name = kind.value.columns.find((candidate) => candidate.key === key)?.sort
  if (name === undefined) {
    return
  }
  const same = sort.value.key === key
  setQuery({ sort: name, dir: same && sort.value.direction === 'asc' ? 'desc' : 'asc' })
}

const filters = computed<FilterDefinition[]>(() => [
  {
    key: 'status',
    label: 'Status',
    options: [
      { value: '', label: 'All statuses' },
      { value: 'Active', label: 'Active' },
      { value: 'Inactive', label: 'Inactive' },
    ],
    value: current.value.status,
  },
  ...kind.value.filters.map((filter) => ({
    key: filter.key,
    label: filter.label,
    options: filter.list === undefined ? [{ value: '', label: filter.allLabel }, ...(filter.options ?? [])] : lookups.optionsFor(filter.list, filter.allLabel),
    value: current.value.filters[filter.key] ?? '',
  })),
])

const filtered = computed(() => current.value.search.trim() !== '' || current.value.status !== '' || Object.values(current.value.filters).some((value) => value !== ''))
const emptyMessage = computed(() => (filtered.value ? `No ${kind.value.plural} match these filters.` : `There are no ${kind.value.plural} yet.`))

function cellText(column: ColumnDefinition, row: MasterRecord): string {
  if (column.text !== undefined) {
    return column.text(row)
  }
  const value = row[column.key]
  const field = kind.value.fields.find((candidate) => candidate.key === column.key)
  if (field?.type === 'lookup' && field.list !== undefined) {
    return (typeof value === 'string' ? lookups.nameOf(field.list, value) : undefined) ?? '–'
  }
  if (field?.type === 'select') {
    return field.options?.find((option) => option.value === value)?.label ?? (typeof value === 'string' && value !== '' ? value : '–')
  }
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '–'
}

const newPath = computed(() => kind.value.newPath(context.value))

/**
 * The footnote under the list (Figma frames 14k, 14l): how many records are shown, then the kind's note. The keyset list gives no
 * total, so while more pages remain the count is of the records loaded so far.
 */
const footnote = computed(() => {
  if (list.state.value !== 'data') {
    return null
  }
  const count = list.items.value.length
  const noun = count === 1 ? kind.value.singular : kind.value.plural
  const shown = list.hasMore.value ? `Showing the first ${String(count)} ${noun}; load more to see the rest.` : `Showing ${String(count)} ${noun}.`
  return kind.value.listNote === undefined ? shown : `${shown} ${kind.value.listNote}`
})
</script>

<template>
  <PageHeader
    :title="listTitle"
    :breadcrumb="listCrumbs"
  >
    <template #actions>
      <RouterLink
        v-if="canManage && !closedList"
        class="button button--primary"
        :to="newPath"
      >
        Add {{ kind.id === 'reference-values' ? 'value' : kind.singular }}
      </RouterLink>
    </template>
  </PageHeader>
  <div class="page-body">
    <p
      v-if="closedList"
      class="closed-note"
    >
      This list offers exactly the values the specification sets: no value can be added or deactivated. A value's name and sort order can still be changed.
    </p>
    <FilterBar
      :search-label="kind.searchLabel"
      :search="current.search"
      :filters="filters"
      @update:search="setQuery({ q: $event })"
      @update:filter="(key, value) => setQuery({ [key]: value })"
    />
    <DataTable
      :label="listTitle"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: MasterRecord) => row.id"
      :row-to="(row: MasterRecord) => kind.recordPath(context, row.id)"
      :state="list.state.value"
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
      <template
        v-for="column in kind.columns"
        :key="column.key"
        #[`cell-${column.key}`]="{ row }"
      >
        {{ cellText(column, row) }}
      </template>
      <template #cell-isActive="{ row }">
        <StatusPill :status="row.isActive ? 'Active' : 'Inactive'" />
      </template>
      <template #empty-action>
        <RouterLink
          v-if="canManage && !closedList && !filtered"
          class="button button--primary"
          :to="newPath"
        >
          Add {{ kind.id === 'reference-values' ? 'value' : kind.singular }}
        </RouterLink>
      </template>
    </DataTable>
    <p
      v-if="footnote !== null"
      class="list-footnote"
    >
      {{ footnote }}
    </p>

    <ChangeHistory
      v-if="canManage && kind.history !== undefined"
      :path="kind.history.path"
      :subject="kind.history.subject"
    />
  </div>
</template>

<style scoped>
.list-footnote {
  margin: 0.75rem 0 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.closed-note {
  margin: 0 0 1rem;
  color: var(--text-secondary);
}
</style>

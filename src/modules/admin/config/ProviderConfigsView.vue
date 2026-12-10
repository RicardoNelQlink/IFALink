<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import FilterBar, { type FilterDefinition } from '../../../components/FilterBar.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useKeysetList } from '../../../composables/useKeysetList'
import { useLookupOptions } from '../masterdata/useLookupOptions'
import ChangeHistory from './ChangeHistory.vue'
import { CASE_TYPE_OPTIONS, humanise, single } from './common'
import { HISTORY_PATHS } from './history'
import { listConfigs, routeLabel, type ProviderConfig } from './providerConfigs'
import ProviderConfigResolver from './ProviderConfigResolver.vue'

/**
 * Provider and product configuration (E02-R06): which capture screen and task template set each
 * provider, product and case type follows. Filters live in the route query so Back restores them.
 * The panel above the list shows the configuration case creation would resolve. The change history lists every change to
 * the configurations and the providers' capture fields with the reason given (BA ruling 2 November 2026).
 */
const route = useRoute()
const router = useRouter()
const search = computed(() => single(route.query['q']))
const caseType = computed(() => single(route.query['caseType']))
const status = computed(() => single(route.query['status']))
const provider = computed(() => single(route.query['provider']))

const list = useKeysetList<ProviderConfig>(
  (cursor, signal) => listConfigs({ search: search.value, caseType: caseType.value, status: status.value, productProviderId: provider.value }, cursor, signal),
  [search, caseType, status, provider], { keepOnWatch: true }
)
const lookups = useLookupOptions(() => ['providers'])

const columns: DataTableColumn[] = [
  { key: 'captureScreenCode', label: 'Capture screen' },
  { key: 'productProviderId', label: 'Provider' },
  { key: 'productId', label: 'Applies to' },
  { key: 'caseType', label: 'Case type' },
  { key: 'policyNumberRequiredRoutes', label: 'Policy number required' },
  { key: 'isActive', label: 'Status' },
]

const filters = computed<FilterDefinition[]>(() => [
  { key: 'provider', label: 'Provider', options: lookups.optionsFor('providers', 'All providers'), value: provider.value },
  { key: 'caseType', label: 'Case type', options: [{ value: '', label: 'All case types' }, ...CASE_TYPE_OPTIONS], value: caseType.value },
  {
    key: 'status',
    label: 'Status',
    options: [
      { value: '', label: 'All statuses' },
      { value: 'Active', label: 'Active' },
      { value: 'Inactive', label: 'Inactive' },
    ],
    value: status.value,
  },
])

const filtered = computed(() => [search.value, caseType.value, status.value, provider.value].some((value) => value.trim() !== ''))

function setQuery(patch: Record<string, string>): void {
  const merged: Record<string, unknown> = { ...route.query, ...patch }
  void router.replace({ query: Object.fromEntries(Object.entries(merged).filter(([, value]) => typeof value === 'string' && value !== '')) as Record<string, string> })
}
</script>

<template>
  <PageHeader
    title="Provider configuration"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Provider configuration' }]"
  >
    <template #actions>
      <RouterLink
        class="button button--primary"
        to="/admin/provider-configurations/new"
      >
        Add configuration
      </RouterLink>
    </template>
  </PageHeader>
  <div class="page-body stack">
    <ProviderConfigResolver />
    <FilterBar
      search-label="Search by capture screen code"
      :search="search"
      :filters="filters"
      @update:search="setQuery({ q: $event })"
      @update:filter="(key, value) => setQuery({ [key]: value })"
    />
    <DataTable
      label="Provider configurations"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: ProviderConfig) => row.id"
      :row-to="(row: ProviderConfig) => `/admin/provider-configurations/${row.id}`"
      :state="list.state.value"
      :error="list.error.value"
      :empty-message="filtered ? 'No configurations match these filters.' : 'There are no provider configurations yet.'"
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-productProviderId="{ row }">
        {{ lookups.nameOf('providers', row.productProviderId) ?? '–' }}
      </template>
      <template #cell-productId="{ row }">
        {{ row.productId === null ? 'All products (default)' : 'One product' }}
      </template>
      <template #cell-caseType="{ row }">
        {{ humanise(row.caseType) }}
      </template>
      <template #cell-policyNumberRequiredRoutes="{ row }">
        {{ row.policyNumberRequiredRoutes.length === 0 ? '–' : row.policyNumberRequiredRoutes.map((item) => routeLabel(item)).join(', ') }}
      </template>
      <template #cell-isActive="{ row }">
        <StatusPill :status="row.isActive ? 'Active' : 'Inactive'" />
      </template>
    </DataTable>

    <ChangeHistory
      :path="HISTORY_PATHS.providerConfiguration"
      subject="the provider configuration"
    />
  </div>
</template>

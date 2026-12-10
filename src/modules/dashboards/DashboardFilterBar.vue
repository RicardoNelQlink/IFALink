<script setup lang="ts">
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import { CASE_STATUS_OPTIONS, CASE_TYPE_OPTIONS } from '../cases/casesApi'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import { SORT_OPTIONS, type AppliedFilters, type DashboardFilters } from './dashboardsApi'

/**
 * The filters of a dashboard (E11-R01): branch, provider, case type, case status and the date range, and the order of the
 * drill-down lists. Each change is emitted so the view can put it in the route query. An empty date shows the range the
 * API applied (E11-R04) as a hint.
 */
const props = defineProps<{ filters: DashboardFilters; applied?: AppliedFilters | null; withSort?: boolean }>()
const emit = defineEmits<{ change: [patch: Partial<DashboardFilters>] }>()

const lookups = useLookupOptions(() => ['providers', 'branches'])

const SORTS: readonly SelectOption[] = SORT_OPTIONS
</script>

<template>
  <div
    class="filters"
    role="group"
    aria-label="Dashboard filters"
  >
    <SelectInput
      label="Branch"
      :options="lookups.optionsFor('branches', 'All branches')"
      :model-value="props.filters.branchId"
      @update:model-value="emit('change', { branchId: $event })"
    />
    <SelectInput
      label="Provider"
      :options="lookups.optionsFor('providers', 'All providers')"
      :model-value="props.filters.productProviderId"
      @update:model-value="emit('change', { productProviderId: $event })"
    />
    <SelectInput
      label="Case type"
      :options="CASE_TYPE_OPTIONS"
      :model-value="props.filters.caseType"
      @update:model-value="emit('change', { caseType: $event })"
    />
    <SelectInput
      label="Status"
      :options="CASE_STATUS_OPTIONS"
      :model-value="props.filters.status"
      @update:model-value="emit('change', { status: $event })"
    />
    <TextInput
      label="From"
      type="date"
      :hint="props.filters.from === '' && props.applied ? `Default ${props.applied.from}` : undefined"
      :model-value="props.filters.from"
      @update:model-value="emit('change', { from: $event })"
    />
    <TextInput
      label="To"
      type="date"
      :hint="props.filters.to === '' && props.applied ? `Default ${props.applied.to}` : undefined"
      :model-value="props.filters.to"
      @update:model-value="emit('change', { to: $event })"
    />
    <SelectInput
      v-if="props.withSort === true"
      label="Lists sorted by"
      :options="SORTS"
      :model-value="props.filters.sort"
      @update:model-value="emit('change', { sort: $event })"
    />
  </div>
</template>

<style scoped>
.filters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr));
  gap: 0.75rem 1rem;
  align-items: start;
  margin-bottom: 1rem;
}
</style>

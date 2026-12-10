<script setup lang="ts">
import { computed } from 'vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { formatDateTime } from '../admin/format'
import { fetchDatasetSize, type DatasetFilters, type DatasetPage, type DatasetSummary } from './datasetsApi'

/**
 * The line under a dataset's filters (frame 53): how many rows the file will hold for these filters within the caller's
 * scope, and how fresh the figures are. It reads again when the dataset or a filter changes; the API counts the rows.
 */
const props = defineProps<{ dataset: DatasetSummary; filters: DatasetFilters }>()

const size = useApiQuery<DatasetPage>((signal) => fetchDatasetSize(props.dataset, props.filters, signal), {
  watch: [() => props.dataset.code, () => JSON.stringify(props.filters)],
  refusal: 'inline',
})

const rows = computed(() => new Intl.NumberFormat('en-ZA').format(size.data.value?.totalRows ?? 0))
</script>

<template>
  <p
    v-if="size.state.value === 'loading'"
    class="estimate"
    role="status"
  >
    Counting the rows
  </p>
  <div
    v-else-if="size.state.value === 'error'"
    class="estimate estimate--error"
    role="alert"
  >
    <span>{{ size.error.value?.title ?? 'The rows could not be counted.' }}</span>
    <button
      type="button"
      class="button"
      @click="size.reload"
    >
      Retry
    </button>
  </div>
  <p
    v-else-if="size.data.value !== null"
    class="estimate"
    role="status"
  >
    <template v-if="size.data.value.totalRows === 0">
      No rows for these filters within your scope.
    </template>
    <template v-else>
      {{ rows }} {{ size.data.value.totalRows === 1 ? 'row' : 'rows' }}.
    </template>
    <template v-if="size.data.value.figuresAsAt !== null">
      The file is built from the last reporting refresh ({{ formatDateTime(size.data.value.figuresAsAt) }})
    </template>
    <template v-else>
      The figures have not been refreshed yet; the file is built from the reporting refresh
    </template>
    and includes only records in your scope. The download is logged.
  </p>
</template>

<style scoped>
.estimate {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  margin: 0;
  padding: 0.625rem 0.875rem;
  border-radius: var(--radius-control);
  background: var(--status-info-soft);
  color: var(--status-info);
  font-size: 0.875rem;
}

p.estimate {
  display: block;
}

.estimate--error {
  background: var(--status-danger-soft);
  color: var(--status-danger);
}
</style>

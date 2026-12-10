<script setup lang="ts">
import { computed, ref } from 'vue'
import PageHeader from '../../components/PageHeader.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ViewState from '../../components/ViewState.vue'
import type { ApiError } from '../../api/client'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatDateTime } from '../admin/format'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import { saveFile } from '../dashboards/dashboardsApi'
import DatasetEstimate from './DatasetEstimate.vue'
import {
  datasetPath,
  exportDataset,
  downloadDatasetExport,
  fetchDatasetExports,
  fetchDatasets,
  isQueuedExport,
  type DatasetExport,
  type DatasetFilters,
  type DatasetList,
  type DatasetSummary,
} from './datasetsApi'
import { exportStatusLabel, type ReportExport } from './reportsApi'
import ReportsNav from './ReportsNav.vue'
import { useReportFilters } from './useReportFilters'

/**
 * The Datasets screen (frame 53; `dataset.export`; E12 section 3): choose a dataset, set its filters, see how many rows
 * the file will hold, and download the Excel workbook the API produces. The API applies the caller's scope, counts the
 * rows and logs every download; "Your recent downloads" lists the caller's own exports, and "Download again" exports
 * again with the filters of that download. A download too large for one request (ADR-0057 decision 9) is prepared in the
 * background: the screen says so, and "Being prepared" lists the user's background exports with their status and, once
 * ready, their download through the API, which streams the file (ADR-0063).
 */
const FILTER_NAMES = ['dataset', 'submittedFrom', 'submittedTo', 'branchId', 'productProviderId'] as const
type Query = Record<(typeof FILTER_NAMES)[number], string>

const { filters: query, apply } = useReportFilters<Query>(FILTER_NAMES)
const list = useApiQuery<DatasetList>((signal) => fetchDatasets(signal), { isEmpty: (data) => data.datasets.length === 0 })
const lookups = useLookupOptions(() => ['branches', 'providers'])

/** The datasets this build can read: a dataset the API lists and the screen does not know is not offered. */
const datasets = computed(() => (list.data.value?.datasets ?? []).filter((item) => datasetPath(item.code) !== undefined))
const selected = computed<DatasetSummary | null>(() => datasets.value.find((item) => item.code === query.value.dataset) ?? datasets.value[0] ?? null)
const filters = computed<DatasetFilters>(() => {
  const names = selected.value?.filters ?? []
  return Object.fromEntries(names.map((name) => [name, (query.value as Record<string, string | undefined>)[name] ?? '']))
})
const recent = computed(() => (list.data.value?.recentExports ?? []).filter((item) => datasetPath(item.code) !== undefined))

const busy = ref<string | null>(null)
const failure = ref<ApiError | null>(null)
const queued = ref(false)

/** The user's background exports of the datasets; the screen does not depend on them, so a failure to read them hides the list. */
const background = useApiQuery<{ exports: ReportExport[] }>((signal) => fetchDatasetExports(signal))
const backgroundExports = computed(() => (background.data.value?.exports ?? []).filter((item) => datasetPath(item.reportCode) !== undefined))
const datasetNames = computed(() => new Map((list.data.value?.datasets ?? []).map((item) => [item.code, item.name])))

function choose(dataset: DatasetSummary): void {
  apply({ ...query.value, dataset: dataset.code })
}

function setFilter(name: Exclude<(typeof FILTER_NAMES)[number], 'dataset'>, value: string): void {
  apply({ ...query.value, [name]: value })
}

function takes(name: string): boolean {
  return selected.value?.filters.includes(name) === true
}

function columns(dataset: DatasetSummary): string {
  return dataset.columnCount === null ? 'Columns follow your product providers' : `${String(dataset.columnCount)} columns`
}

function rowsOf(item: DatasetExport): string {
  return item.rowCount === null ? '' : `${new Intl.NumberFormat('en-ZA').format(item.rowCount)} ${item.rowCount === 1 ? 'row' : 'rows'} · `
}

async function download(key: string, code: string, filterNames: readonly string[], values: DatasetFilters, fallbackName: string): Promise<void> {
  if (busy.value !== null) {
    return
  }
  busy.value = key
  failure.value = null
  queued.value = false
  try {
    const file = await exportDataset(code, filterNames, values)
    if (isQueuedExport(file)) {
      queued.value = true
      await background.reload()
    } else {
      saveFile(file, fallbackName)
      await list.reload()
    }
  } catch (caught) {
    failure.value = asApiError(caught)
  } finally {
    busy.value = null
  }
}

function downloadSelected(): void {
  if (selected.value !== null) {
    void download('selected', selected.value.code, selected.value.filters, filters.value, `${selected.value.name}.xlsx`)
  }
}

async function downloadPrepared(item: ReportExport): Promise<void> {
  if (busy.value !== null) {
    return
  }
  busy.value = `prepared-${item.id}`
  failure.value = null
  try {
    saveFile(await downloadDatasetExport(item.id), item.fileName)
  } catch (caught) {
    failure.value = asApiError(caught)
  } finally {
    busy.value = null
  }
}

function downloadAgain(item: DatasetExport, index: number): void {
  void download(`recent-${String(index)}`, item.code, Object.keys(item.filters), item.filters, item.fileName)
}
</script>

<template>
  <PageHeader
    title="Datasets"
    :breadcrumb="[{ label: 'Reports', to: '/reports' }, { label: 'Datasets' }]"
  >
    <template #actions>
      <button
        v-if="selected !== null"
        type="button"
        class="button button--primary"
        :disabled="busy !== null"
        :aria-busy="busy === 'selected' ? 'true' : undefined"
        @click="downloadSelected"
      >
        {{ busy === 'selected' ? 'Preparing the file' : 'Download Excel' }}
      </button>
    </template>
  </PageHeader>
  <div class="page-body datasets">
    <ReportsNav current="datasets" />
    <div class="datasets__main">
      <ViewState
        :state="list.state.value"
        :error-message="list.error.value?.title"
        :error-status="list.error.value?.status"
        :correlation-id="list.error.value?.correlationId ?? undefined"
        empty-message="There is no dataset to download yet."
        @retry="list.reload"
      >
        <p
          v-if="failure !== null"
          role="alert"
          class="datasets__failure"
        >
          {{ failure.title }}
        </p>
        <p
          v-if="queued"
          role="status"
          class="datasets__queued"
        >
          This download is large, so it is being prepared in the background. You will be notified when it is ready, and it is listed under "Being prepared" below.
        </p>
        <ul
          class="datasets__picker"
          aria-label="Datasets"
        >
          <li
            v-for="dataset in datasets"
            :key="dataset.code"
          >
            <button
              type="button"
              class="datasets__choice"
              :class="{ 'datasets__choice--selected': dataset.code === selected?.code }"
              :aria-pressed="dataset.code === selected?.code ? 'true' : 'false'"
              @click="choose(dataset)"
            >
              <span class="datasets__name">{{ dataset.name }}</span>
              <span class="datasets__description">{{ dataset.description }}</span>
              <span class="datasets__columns">{{ columns(dataset) }}</span>
            </button>
          </li>
        </ul>
        <section
          v-if="selected !== null"
          class="card"
          aria-labelledby="datasets-filters"
        >
          <h2 id="datasets-filters">
            Filters for {{ selected.name }}
          </h2>
          <div class="datasets__filters">
            <TextInput
              v-if="takes('submittedFrom')"
              :model-value="query.submittedFrom"
              label="Submitted from"
              type="date"
              @update:model-value="setFilter('submittedFrom', $event)"
            />
            <TextInput
              v-if="takes('submittedTo')"
              :model-value="query.submittedTo"
              label="Submitted to"
              type="date"
              @update:model-value="setFilter('submittedTo', $event)"
            />
            <SelectInput
              v-if="takes('branchId')"
              :model-value="query.branchId"
              label="Branch"
              :options="lookups.optionsFor('branches', 'All in your scope')"
              @update:model-value="setFilter('branchId', $event)"
            />
            <SelectInput
              v-if="takes('productProviderId')"
              :model-value="query.productProviderId"
              label="Provider"
              :options="lookups.optionsFor('providers', 'All')"
              @update:model-value="setFilter('productProviderId', $event)"
            />
          </div>
          <DatasetEstimate
            :dataset="selected"
            :filters="filters"
          />
        </section>
        <section
          v-if="backgroundExports.length > 0"
          class="card"
          aria-labelledby="datasets-prepared"
        >
          <div class="datasets__head">
            <h2 id="datasets-prepared">
              Being prepared
            </h2>
            <button
              type="button"
              class="button"
              @click="background.reload"
            >
              Refresh the list
            </button>
          </div>
          <ul class="datasets__recent">
            <li
              v-for="item in backgroundExports"
              :key="item.id"
              class="datasets__file"
            >
              <div>
                <p class="datasets__file-name">
                  {{ item.fileName }}
                </p>
                <p class="datasets__file-meta">
                  {{ datasetNames.get(item.reportCode) ?? item.reportCode }} · asked for {{ formatDateTime(item.requestedAt) }} · kept until {{ formatDateTime(item.expiresAt) }}
                  <template v-if="item.status === 'Failed' && item.failureReason !== null">
                    · {{ item.failureReason }}
                  </template>
                </p>
              </div>
              <button
                v-if="item.status === 'Ready'"
                type="button"
                class="button button--primary"
                :disabled="busy !== null"
                :aria-label="`Download ${item.fileName}`"
                @click="downloadPrepared(item)"
              >
                Download
              </button>
              <span
                v-else
                class="datasets__status"
              >{{ exportStatusLabel(item.status) }}</span>
            </li>
          </ul>
        </section>
        <section
          class="card"
          aria-labelledby="datasets-recent"
        >
          <h2 id="datasets-recent">
            Your recent downloads
          </h2>
          <p
            v-if="recent.length === 0"
            class="datasets__none"
          >
            You have not downloaded a dataset yet.
          </p>
          <ul
            v-else
            class="datasets__recent"
          >
            <li
              v-for="(item, index) in recent"
              :key="`${item.code}-${item.exportedAt}`"
              class="datasets__file"
            >
              <div>
                <p class="datasets__file-name">
                  {{ item.fileName }}
                </p>
                <p class="datasets__file-meta">
                  {{ rowsOf(item) }}{{ formatDateTime(item.exportedAt) }}
                </p>
              </div>
              <button
                type="button"
                class="button datasets__again"
                :disabled="busy !== null"
                :aria-busy="busy === `recent-${String(index)}` ? 'true' : undefined"
                :aria-label="`Download again ${item.fileName}`"
                @click="downloadAgain(item, index)"
              >
                Download again
              </button>
            </li>
          </ul>
        </section>
      </ViewState>
    </div>
  </div>
</template>

<style scoped>
.datasets {
  display: grid;
  grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.datasets__main {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  min-width: 0;
}

.datasets__main :deep(.card) {
  margin-top: 1rem;
}

.datasets__picker {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  gap: 0.875rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.datasets__choice {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  width: 100%;
  height: 100%;
  padding: 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  color: var(--text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.datasets__choice--selected {
  border-color: var(--accent-text);
  background: var(--accent-soft);
  box-shadow: inset 0 0 0 1px var(--accent-text);
}

/* On the selected card's tint the muted and secondary greys do not reach 4.5:1; the accent text does, in both themes. */
.datasets__choice--selected .datasets__description,
.datasets__choice--selected .datasets__columns {
  color: var(--accent-text);
}

.datasets__name {
  font-weight: 600;
}

.datasets__description {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.datasets__columns,
.datasets__file-meta,
.datasets__none {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.8125rem;
}

.datasets__filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  gap: 0.875rem;
}

.datasets__recent {
  display: flex;
  flex-direction: column;
  gap: 0.875rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.datasets__file {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}

.datasets__file-name {
  margin: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.datasets__again {
  flex: none;
}

.datasets__head {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}

.datasets__head > h2 {
  margin: 0;
  font-size: 1.125rem;
}

.datasets__status {
  flex: none;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.datasets__queued {
  margin: 0 0 1rem;
  padding: 0.625rem 0.875rem;
  border-radius: var(--radius-control);
  background: var(--status-info-soft);
  color: var(--status-info);
}

.datasets__failure {
  margin: 0 0 1rem;
  color: var(--status-danger);
}

@media (max-width: 60rem) {
  .datasets {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

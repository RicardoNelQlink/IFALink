<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ApiError } from '../../api/client'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatDateTime } from '../admin/format'
import { saveFile } from '../dashboards/dashboardsApi'
import { downloadReportExport, exportStatusLabel, fetchReportExports, REPORTS, reportTitle, type ReportExport } from './reportsApi'

/**
 * The user's own background exports (ADR-0057 decision 9), on the reports menu: each with its status and, once ready,
 * a download of the file, which the API streams and logs (ADR-0063). Nothing is shown while there is none, or while the list
 * cannot be read: the menu itself does not depend on it.
 */
const exports = useApiQuery<{ exports: ReportExport[] }>((signal) => fetchReportExports(signal))
const items = computed(() => exports.data.value?.exports ?? [])
const failure = ref<ApiError | null>(null)
const opening = ref<string | null>(null)

function title(code: string): string {
  const report = REPORTS.find((item) => item.code === code)
  return report === undefined ? code : reportTitle(report)
}

async function download(item: ReportExport): Promise<void> {
  failure.value = null
  opening.value = item.id
  try {
    saveFile(await downloadReportExport(item.id), item.fileName)
  } catch (caught) {
    failure.value = asApiError(caught)
  } finally {
    opening.value = null
  }
}
</script>

<template>
  <section
    v-if="exports.state.value === 'data' && items.length > 0"
    class="exports"
    aria-labelledby="exports-heading"
  >
    <div class="exports__head">
      <h2
        id="exports-heading"
        class="exports__heading"
      >
        Your exports
      </h2>
      <button
        type="button"
        class="button"
        @click="exports.reload"
      >
        Refresh the list
      </button>
    </div>
    <p
      v-if="failure !== null"
      role="alert"
      class="exports__error"
    >
      {{ failure.title }}
    </p>
    <ul class="exports__list">
      <li
        v-for="item in items"
        :key="item.id"
        class="exports__item"
      >
        <div>
          <strong>{{ title(item.reportCode) }}</strong>
          <span class="exports__meta">{{ item.fileName }} · asked for {{ formatDateTime(item.requestedAt) }} · kept until {{ formatDateTime(item.expiresAt) }}</span>
          <span
            v-if="item.status === 'Failed' && item.failureReason !== null"
            class="exports__meta"
          >{{ item.failureReason }}</span>
        </div>
        <button
          v-if="item.status === 'Ready'"
          type="button"
          class="button button--primary"
          :disabled="opening === item.id"
          :aria-label="`Download ${item.fileName}`"
          @click="download(item)"
        >
          Download
        </button>
        <span
          v-else
          class="exports__status"
        >{{ exportStatusLabel(item.status) }}</span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.exports {
  margin-top: 1.5rem;
}

.exports__head {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}

.exports__heading {
  margin: 0;
  font-size: 1rem;
}

.exports__list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0.75rem 0 0;
  padding: 0;
  list-style: none;
}

.exports__item {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.exports__meta {
  display: block;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.exports__status {
  color: var(--text-secondary);
}

.exports__error {
  margin: 0.5rem 0 0;
  color: var(--status-danger);
}
</style>

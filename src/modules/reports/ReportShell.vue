<script setup lang="ts">
import PageHeader from '../../components/PageHeader.vue'
import ReportDataAsAt from './ReportDataAsAt.vue'
import ReportExportButton from './ReportExportButton.vue'
import ReportFreshnessNotice from './ReportFreshnessNotice.vue'
import ReportRefreshButton from './ReportRefreshButton.vue'
import ReportsNav from './ReportsNav.vue'
import { useReportFreshness } from './useReportFreshness'
import { REPORTS, reportTitle, type ReportCode } from './reportsApi'
import './report.css'

/**
 * The frame of a report screen (frames 59a to 59e, 59n to 59q): the header with "Data as at", "Refresh report" and "Export
 * to Excel", the reports side menu, the freshness notice, the filters with their Apply button, and the report below. The
 * export is offered while the report is shown; `refreshed` is emitted when a requested refresh has finished, for the
 * report to load again.
 */
const props = defineProps<{ code: ReportCode; exportPath: string | null }>()
const emit = defineEmits<{ apply: []; refreshed: [] }>()

const freshness = useReportFreshness(() => {
  emit('refreshed')
})

const report = REPORTS.find((item) => item.code === props.code)
const title = report === undefined ? 'Report' : reportTitle(report)
</script>

<template>
  <PageHeader
    :title="title"
    :breadcrumb="[{ label: 'Reports', to: '/reports' }, { label: report?.number ?? 'Report' }]"
  >
    <template #subtitle>
      <ReportDataAsAt :freshness="freshness" />
    </template>
    <template #actions>
      <ReportRefreshButton :freshness="freshness" />
      <ReportExportButton
        v-if="exportPath !== null"
        :path="exportPath"
        :file-name="`${code}.xlsx`"
      />
    </template>
  </PageHeader>
  <div class="page-body report-shell">
    <ReportsNav :current="code" />
    <div class="report-shell__main">
      <ReportFreshnessNotice :freshness="freshness" />
      <form
        class="report-shell__filters"
        aria-label="Report filters"
        @submit.prevent="$emit('apply')"
      >
        <slot name="filters" />
        <button
          type="submit"
          class="button button--primary report-shell__apply"
        >
          Apply
        </button>
      </form>
      <slot />
    </div>
  </div>
</template>

<style scoped>
.report-shell {
  display: grid;
  grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.report-shell__main {
  min-width: 0;
}

.report-shell__filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)) auto;
  gap: 0.75rem 1rem;
  align-items: end;
  margin-bottom: 1rem;
}

.report-shell__apply {
  justify-self: start;
}

@media (max-width: 60rem) {
  .report-shell {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

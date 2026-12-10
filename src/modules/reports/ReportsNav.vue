<script setup lang="ts">
import { computed } from 'vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { useSessionStore } from '../../stores/session'
import { fetchReportMenu, REPORTS, reportTitle, type ReportCode, type ReportMenu } from './reportsApi'

/**
 * The reports side menu (frames 59 to 59e and 53): the reports the user may open, as the API says for each one (E12-R05;
 * the same answer as the reports menu), the open one marked, and under "Data" the datasets for a user who may export them
 * (`dataset.export`). A report the user may not open is not listed; until the answer arrives, or when it cannot be read,
 * no report is listed, and the menu screen shows the error. A report whose screen is not built yet is listed without a link.
 */
const props = defineProps<{
  current?: ReportCode | 'datasets'
  /** The menu the screen has already read (the reports menu itself), so it is not read twice; otherwise the nav reads it. */
  menu?: ReportMenu | null
}>()

const canExportDatasets = computed(() => useSessionStore().hasAnyPermission('dataset.export'))
const ownMenu = props.menu === undefined ? useApiQuery<ReportMenu>((signal) => fetchReportMenu(signal), { refusal: 'inline' }) : null
const permitted = computed(() => {
  const menu = props.menu === undefined ? ownMenu?.data.value : props.menu
  return new Set((menu?.reports ?? []).filter((item) => item.permitted).map((item) => item.code))
})
const reports = computed(() => REPORTS.filter((report) => permitted.value.has(report.code)))
</script>

<template>
  <nav
    class="reports-nav"
    aria-label="Reports"
  >
    <template v-if="reports.length > 0">
      <h2 class="reports-nav__heading">
        Reports
      </h2>
      <ul
        class="reports-nav__list"
        data-testid="reports-nav-reports"
      >
        <li
          v-for="report in reports"
          :key="report.code"
        >
          <RouterLink
            v-if="report.to !== null"
            class="reports-nav__item"
            :class="{ 'reports-nav__item--current': report.code === current }"
            :to="report.to"
            :aria-current="report.code === current ? 'page' : undefined"
          >
            {{ reportTitle(report) }}
          </RouterLink>
          <span
            v-else
            class="reports-nav__item reports-nav__item--pending"
          >
            {{ reportTitle(report) }}
          </span>
        </li>
      </ul>
    </template>
    <template v-if="canExportDatasets">
      <h2
        class="reports-nav__heading"
        :class="{ 'reports-nav__heading--next': reports.length > 0 }"
      >
        Data
      </h2>
      <ul class="reports-nav__list">
        <li>
          <RouterLink
            class="reports-nav__item"
            :class="{ 'reports-nav__item--current': current === 'datasets' }"
            to="/reports/datasets"
            :aria-current="current === 'datasets' ? 'page' : undefined"
          >
            Datasets (Excel)
          </RouterLink>
        </li>
      </ul>
    </template>
  </nav>
</template>

<style scoped>
.reports-nav {
  padding: 0.75rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.reports-nav__heading {
  margin: 0 0 0.25rem;
  padding: 0 0.25rem;
  color: var(--text-muted);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.reports-nav__heading--next {
  margin-top: 0.75rem;
}

.reports-nav__list {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.reports-nav__item {
  display: block;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-control);
  color: var(--text-primary);
  text-decoration: none;
}

.reports-nav__item--current {
  background: var(--accent-soft);
  color: var(--accent-text);
  font-weight: 600;
}

.reports-nav__item--pending {
  color: var(--text-muted);
}
</style>

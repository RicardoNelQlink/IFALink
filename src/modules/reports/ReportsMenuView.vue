<script setup lang="ts">
import { computed } from 'vue'
import PageHeader from '../../components/PageHeader.vue'
import ViewState from '../../components/ViewState.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { formatDateTime } from '../admin/format'
import { useSessionStore } from '../../stores/session'
import { datasetPath, fetchDatasets, type DatasetList } from './datasetsApi'
import ReportExportsList from './ReportExportsList.vue'
import ReportsNav from './ReportsNav.vue'
import { fetchReportMenu, REPORTS, reportTitle, type ReportMenu } from './reportsApi'

/**
 * Reporting (frame 59; `reports.view`, every role): the landing screen of the Executive Viewer, General Manager and
 * General User (BRS v1.6 FR01.3). It lists the reports the user may open, as the API says for each one (E12-R05; until
 * OI-97 is settled, the Operational Manager only), and the datasets the user may open, as `GET /api/datasets` lists them
 * for a holder of `dataset.export` (E12-R06), each opening the Datasets screen with it chosen. Anything the user may not
 * open is not shown; the API refuses it all the same. As frames R5 to R7 draw it (Q LINK's screen review of 23 November
 * 2026): a user who may open no report sees a line saying reports appear once their role is given access, and a user who
 * may open nothing sees the empty state saying so.
 */
const session = useSessionStore()
const canExportDatasets = computed(() => session.hasAnyPermission('dataset.export'))

const menu = useApiQuery<ReportMenu>((signal) => fetchReportMenu(signal))
// A section of the page: a refusal of the datasets is shown in it and the reports stay.
const datasetList = useApiQuery<DatasetList | null>((signal) => (canExportDatasets.value ? fetchDatasets(signal) : Promise.resolve(null)), { refusal: 'inline' })

const permitted = computed(() => new Set((menu.data.value?.reports ?? []).filter((item) => item.permitted).map((item) => item.code)))
const reports = computed(() => REPORTS.filter((report) => report.to !== null && permitted.value.has(report.code)))
/** The datasets this build can open; one the API lists that this build does not know is left out. */
const datasets = computed(() => (datasetList.data.value?.datasets ?? []).filter((dataset) => datasetPath(dataset.code) !== undefined))
const figuresAsAt = computed(() => menu.data.value?.figuresAsAt ?? null)

/** Empty when the user may open no report and holds no dataset permission; the datasets' own read shows its states. */
const menuState = computed(() => (menu.state.value === 'data' && reports.value.length === 0 && !canExportDatasets.value ? 'empty' : menu.state.value))
const datasetState = computed(() => (datasetList.state.value === 'data' && datasets.value.length === 0 ? 'empty' : datasetList.state.value))

function columns(count: number | null): string {
  return count === null ? 'Download Excel · within your scope' : `${String(count)} columns · Download Excel · within your scope`
}
</script>

<template>
  <PageHeader
    title="Reports"
    :breadcrumb="[{ label: 'Reports' }]"
  />
  <div class="page-body reports">
    <ReportsNav :menu="menu.data.value" />
    <div class="reports__main">
      <p class="reports__intro">
        Choose a report or a dataset. You see only the reports and datasets you hold the permission for. Reports show your organisation's figures within your scope, as at the last refresh; select a figure to open the cases behind it. Every report you open or export, and every dataset you download, is recorded in the audit trail.
      </p>
      <ViewState
        :state="menuState"
        :error-message="menu.error.value?.title"
        :error-status="menu.error.value?.status"
        :correlation-id="menu.error.value?.correlationId ?? undefined"
        empty-message="No reports or datasets are available to you yet. Your System Administrator can give your role access to them."
        @retry="menu.reload"
      >
        <p
          v-if="reports.length === 0"
          class="reports__note"
          data-testid="reports-none"
        >
          Reports appear here when your System Administrator gives your role access to them.
        </p>
        <section
          v-else
          class="reports__group"
          aria-labelledby="reports-heading"
        >
          <h2
            id="reports-heading"
            class="reports__heading"
          >
            Reports
          </h2>
          <ul class="reports__cards">
            <li
              v-for="report in reports"
              :key="report.code"
              class="card reports__card"
            >
              <h3 class="reports__title">
                {{ reportTitle(report) }}
              </h3>
              <p class="reports__description">
                {{ report.description }}
              </p>
              <p class="reports__access">
                Within your scope
              </p>
              <RouterLink
                class="reports__open"
                :to="report.to ?? '/reports'"
                :aria-label="`Open report: ${reportTitle(report)}`"
              >
                Open report <span aria-hidden="true">→</span>
              </RouterLink>
            </li>
          </ul>
        </section>
        <section
          v-if="canExportDatasets"
          class="reports__group"
          aria-labelledby="datasets-heading"
        >
          <h2
            id="datasets-heading"
            class="reports__heading"
          >
            Datasets
          </h2>
          <ViewState
            :state="datasetState"
            :error-message="datasetList.error.value?.title"
            :error-status="datasetList.error.value?.status"
            :correlation-id="datasetList.error.value?.correlationId ?? undefined"
            empty-message="There are no datasets you may open."
            @retry="datasetList.reload"
          >
            <ul class="reports__cards">
              <li
                v-for="dataset in datasets"
                :key="dataset.code"
                class="card reports__card"
              >
                <h3 class="reports__title">
                  {{ dataset.name }}
                </h3>
                <p class="reports__description">
                  {{ dataset.description }}
                </p>
                <p class="reports__access">
                  {{ columns(dataset.columnCount) }}
                </p>
                <RouterLink
                  class="reports__open"
                  :to="{ path: '/reports/datasets', query: { dataset: dataset.code } }"
                  :aria-label="`Open dataset: ${dataset.name}`"
                >
                  Open dataset <span aria-hidden="true">→</span>
                </RouterLink>
              </li>
            </ul>
          </ViewState>
        </section>
        <p class="reports__note">
          <template v-if="figuresAsAt !== null">
            Figures as at {{ formatDateTime(figuresAsAt) }}.
          </template>
          <template v-else>
            The figures have not been refreshed yet.
          </template>
        </p>
      </ViewState>
      <ReportExportsList />
    </div>
  </div>
</template>

<style scoped>
.reports {
  display: grid;
  grid-template-columns: minmax(14rem, 18rem) minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

.reports__intro {
  margin: 0 0 1rem;
  color: var(--text-secondary);
}

.reports__cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.reports__card {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.reports__group {
  margin: 0 0 1.5rem;
}

.reports__heading {
  margin: 0 0 0.75rem;
  font-size: 1.125rem;
}

.reports__title {
  margin: 0;
  font-size: 1rem;
}

.reports__description {
  flex: 1;
  margin: 0;
  color: var(--text-secondary);
}

.reports__access,
.reports__unavailable,
.reports__note {
  margin: 0;
  color: var(--text-muted);
  font-size: 0.875rem;
}

.reports__open {
  color: var(--accent-text);
  font-weight: 600;
  text-decoration: none;
}

.reports__note {
  margin-top: 1rem;
}

@media (max-width: 60rem) {
  .reports {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>

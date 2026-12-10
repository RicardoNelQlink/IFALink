<script setup lang="ts">
import { computed, nextTick, onScopeDispose } from 'vue'
import PageHeader from '../../components/PageHeader.vue'
import ViewState from '../../components/ViewState.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { formatDay } from '../admin/format'
import DashboardFilterBar from './DashboardFilterBar.vue'
import ExportMenu from './ExportMenu.vue'
import ManagerPanel from './ManagerPanel.vue'
import OwnWorkPanel from './OwnWorkPanel.vue'
import { useLiveUpdatesStore } from '../../stores/liveUpdates'
import { useSessionStore } from '../../stores/session'
import { caseTaskExportPath, fetchCaseTask, viewLabel, type CaseTaskDashboard, type CaseTaskViewName, type DashboardFilters } from './dashboardsApi'
import { useDashboardFilters } from './useDashboardFilters'

/**
 * The Case/Task dashboard (`dashboard.progress.view`, E11-R06): the Operational Manager view over the team (or the
 * whole organisation for the Executive Viewer and the System Administrator, BRS v1.6 Appendix A) and the own-work view,
 * as the API decides from the user's roles. A user given both sees them as tabs; the System Administrator lands on
 * "My cases" and switches to "All cases". Filters and the view live in the route query (`view=manager|own`); without a view the
 * API's default opens. Both views export to CSV and Excel from one Export menu (E11-R05, frame 55); the header says when the
 * figures were counted ("Data as at", frames 55, 55e and R1), in every state once the dashboard has been read (E11-R03).
 */
const { filters, query, change } = useDashboardFilters()

const requested = computed<CaseTaskViewName | null>(() => {
  const raw = query('view')
  return raw === 'manager' ? 'Manager' : raw === 'own' ? 'Own' : null
})

const dashboard = useApiQuery<CaseTaskDashboard>((signal) => fetchCaseTask(requested.value, filters.value, null, signal), {
  watch: [filters, requested],
})

// ADR-0065 (IFALink-qe04): a notification about a case or task reads the tiles again in place.
onScopeDispose(
  useLiveUpdatesStore().subscribe(() => {
    void dashboard.reload()
  }),
)

const data = computed(() => dashboard.data.value)
const active = computed<CaseTaskViewName | null>(() => data.value?.view ?? requested.value)
const views = computed<CaseTaskViewName[]>(() => data.value?.views ?? [])

function onFilter(patch: Partial<DashboardFilters>): void {
  change(Object.fromEntries(Object.entries(patch)))
}

const DASHBOARD_FILTER_KEYS = ['branchId', 'productProviderId', 'caseType', 'status', 'from', 'to']
const filtered = computed(() => DASHBOARD_FILTER_KEYS.some((key) => query(key) !== ''))

function clearFilters(): void {
  change(Object.fromEntries(DASHBOARD_FILTER_KEYS.map((key) => [key, ''])))
}

function selectView(view: CaseTaskViewName): void {
  change({ view: view === 'Manager' ? 'manager' : 'own', cursor: '' })
}

function onTabKeydown(event: KeyboardEvent, index: number): void {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  const last = views.value.length - 1
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? last : index + step
  const target = views.value[Math.min(Math.max(next, 0), last)]
  if (target === undefined || (step === 0 && event.key !== 'Home' && event.key !== 'End')) {
    return
  }
  event.preventDefault()
  selectView(target)
  void nextTick(() => document.getElementById(`case-task-tab-${target}`)?.focus())
}

const session = useSessionStore()
const label = (view: CaseTaskViewName): string => viewLabel(view, session.me?.roles ?? [])
const title = computed(() => (active.value === null ? 'Case/Task dashboard' : `Case/Task dashboard: ${label(active.value)}`))
const exportPath = computed(() => (active.value === null ? null : caseTaskExportPath(active.value, filters.value, 'csv')))
const excelPath = computed(() => (active.value === null ? null : caseTaskExportPath(active.value, filters.value, 'xlsx')))
</script>

<template>
  <PageHeader
    :title="title"
    :breadcrumb="[{ label: 'Dashboard', to: '/' }, { label: 'Case/Task dashboard' }]"
  >
    <template #actions>
      <span
        v-if="data !== null"
        class="data-as-at"
        data-testid="data-as-at"
      >Data as at {{ formatDay(data.asOn) }}</span>
      <ExportMenu
        v-if="exportPath !== null && excelPath !== null && dashboard.state.value === 'data'"
        id="case-task-export"
        :csv-path="exportPath"
        :excel-path="excelPath"
        file-name="case-task-dashboard"
      />
    </template>
  </PageHeader>
  <div class="page-body">
    <div
      v-if="views.length > 1"
      role="tablist"
      aria-label="Dashboard views"
      class="tabs"
    >
      <button
        v-for="(view, index) in views"
        :id="`case-task-tab-${view}`"
        :key="view"
        type="button"
        role="tab"
        class="tabs__tab"
        :aria-selected="active === view"
        aria-controls="case-task-panel"
        :tabindex="active === view ? 0 : -1"
        @click="selectView(view)"
        @keydown="onTabKeydown($event, index)"
      >
        {{ label(view) }}
      </button>
    </div>
    <DashboardFilterBar
      :filters="filters"
      :applied="data?.filters ?? null"
      with-sort
      @change="onFilter"
    />
    <div
      id="case-task-panel"
      :role="views.length > 1 ? 'tabpanel' : undefined"
      :aria-labelledby="views.length > 1 && active !== null ? `case-task-tab-${active}` : undefined"
    >
      <ViewState
        :state="dashboard.state.value"
        :error-message="dashboard.error.value?.title"
        :correlation-id="dashboard.error.value?.correlationId ?? undefined"
        empty-message="There is nothing to show for these filters."
        :placeholder="{ shape: 'cards', cards: 4 }"
        @retry="dashboard.reload"
      >
        <template #empty-action>
          <button
            v-if="filtered"
            type="button"
            class="button"
            @click="clearFilters"
          >
            Clear filters
          </button>
          <RouterLink
            v-if="session.hasAnyPermission('case.create')"
            class="button"
            to="/cases/new"
          >
            Create a case
          </RouterLink>
        </template>
        <template v-if="data !== null">
          <p class="as-on">
            Period {{ formatDay(data.filters.from) }} to {{ formatDay(data.filters.to) }}.
          </p>
          <ManagerPanel
            v-if="data.manager !== null"
            :view="data.manager"
            :filters="filters"
            :applied="data.filters"
          />
          <OwnWorkPanel
            v-if="data.own !== null"
            :view="data.own"
            :filters="filters"
            :applied="data.filters"
          />
        </template>
      </ViewState>
    </div>
  </div>
</template>

<style scoped>
.data-as-at {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.as-on {
  margin: 0 0 1rem;
  color: var(--text-secondary);
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin-bottom: 1rem;
  border-bottom: 1px solid var(--border-default);
}

.tabs__tab {
  padding: 0.5rem 1rem;
  border: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font-weight: 600;
  cursor: pointer;
}

.tabs__tab[aria-selected='true'] {
  border-bottom-color: var(--accent-primary);
  color: var(--accent-text);
}
</style>

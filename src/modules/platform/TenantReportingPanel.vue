<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import StatusPill from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatDateTime } from '../admin/format'
import { refusalMessage } from './platformApi'
import ReportingReconciliationTable from './ReportingReconciliationTable.vue'
import {
  loadTenantReporting,
  PROBLEM_REBUILD_IN_PROGRESS,
  rebuildInProgress,
  REBUILD_REASON_MAX_LENGTH,
  REBUILD_REASON_MIN_LENGTH,
  requestReportingRebuild,
  type TenantReporting,
} from './tenantReportingApi'

/**
 * A tenant's Reporting panel in the Admin Portal (ADR-0060 decision 5; frames 61l to 61o): "data as at", the last nightly
 * reconciliation of the reporting tables with the operational tables, and the rebuild of the tenant's reporting tables with
 * a required reason (61m), in progress (61n) and finished (61o). While a rebuild waits or runs, the panel reads the tenant's
 * reporting again every {@link POLL_SECONDS} seconds. The API checks the permission, the reason and the tenant's status again.
 */
const props = defineProps<{
  tenantId: string
  tenantName: string
  /** Active, Suspended or Deactivated: only an Active tenant runs tenant jobs, so only its tables can be rebuilt. */
  tenantStatus: string
}>()

const POLL_SECONDS = 10

const query = useApiQuery<TenantReporting>((signal) => loadTenantReporting(props.tenantId, signal), { watch: [() => props.tenantId], refusal: 'inline' })
const reporting = computed(() => query.data.value)
const rebuild = computed(() => reporting.value?.rebuild ?? null)
const inProgress = computed(() => rebuild.value !== null && rebuildInProgress(rebuild.value))
const canRebuild = computed(() => props.tenantStatus === 'Active' && !inProgress.value)

const dialogOpen = ref(false)
const dialogError = ref<string | undefined>(undefined)
const busy = ref(false)
const failure = ref<string | null>(null)

let timer: ReturnType<typeof setInterval> | null = null

function stopPolling(): void {
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

watch(
  inProgress,
  (running) => {
    if (running && timer === null) {
      timer = setInterval(() => void query.reload(), POLL_SECONDS * 1000)
    } else if (!running) {
      stopPolling()
    }
  },
  { immediate: true },
)

onBeforeUnmount(stopPolling)

function openDialog(): void {
  dialogError.value = undefined
  dialogOpen.value = true
}

async function confirmRebuild(reason: string | undefined): Promise<void> {
  const text = (reason ?? '').trim()
  if (text.length < REBUILD_REASON_MIN_LENGTH) {
    dialogError.value = `Give a reason of at least ${String(REBUILD_REASON_MIN_LENGTH)} characters.`
    return
  }
  busy.value = true
  dialogError.value = undefined
  try {
    query.data.value = await requestReportingRebuild(props.tenantId, text)
    dialogOpen.value = false
  } catch (caught) {
    const error = asApiError(caught)
    if (error.code === PROBLEM_REBUILD_IN_PROGRESS) {
      dialogOpen.value = false
      failure.value = error.title
      await query.reload()
    } else {
      dialogError.value = refusalMessage(error)
    }
  } finally {
    busy.value = false
  }
}

function time(value: string | null): string {
  return formatDateTime(value)
}
</script>

<template>
  <section
    class="card reporting"
    aria-labelledby="tenant-reporting-title"
  >
    <h2 id="tenant-reporting-title">
      Reporting
    </h2>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="There is no reporting for this tenant."
      @retry="query.reload"
    >
      <template v-if="reporting !== null && rebuild !== null">
        <dl class="reporting__facts">
          <div>
            <dt>Data as at</dt>
            <dd>{{ reporting.figuresAsAt === null ? 'Not refreshed yet' : time(reporting.figuresAsAt) }}</dd>
          </div>
          <div>
            <dt>Last nightly reconciliation</dt>
            <dd>{{ reporting.lastReconciliation === null ? 'Not run yet' : time(reporting.lastReconciliation.reconciledAt) }}</dd>
          </div>
          <div v-if="reporting.lastReconciliation !== null">
            <dt>Result</dt>
            <dd>
              <StatusPill
                :status="reporting.lastReconciliation.differs ? 'Differences found' : 'No differences'"
                :tone="reporting.lastReconciliation.differs ? 'danger' : 'success'"
              />
            </dd>
          </div>
        </dl>

        <ReportingReconciliationTable
          v-if="reporting.lastReconciliation !== null"
          :reconciliation="reporting.lastReconciliation"
          caption="The last nightly reconciliation"
        />
        <p
          v-else
          class="reporting__note"
        >
          The reconciliation runs in the nightly run; its first result appears here the morning after.
        </p>

        <ToastMessage
          v-if="failure !== null"
          tone="danger"
          @dismiss="failure = null"
        >
          {{ failure }}
        </ToastMessage>

        <div
          v-if="rebuild.state === 'Pending' || rebuild.state === 'Running'"
          class="reporting__notice reporting__notice--info"
          role="status"
        >
          <strong>{{ rebuild.state === 'Pending' ? 'Rebuild waiting to start' : 'Rebuild in progress' }}</strong>
          <span v-if="rebuild.state === 'Running'">Started at {{ time(rebuild.startedAt) }}. Reports show the previous figures until the rebuild finishes.</span>
          <span v-else>Asked for at {{ time(rebuild.requestedAt) }}. Reports show the previous figures until the rebuild finishes.</span>
        </div>
        <div
          v-else-if="rebuild.state === 'Finished'"
          class="reporting__notice reporting__notice--success"
          role="status"
        >
          <strong>Rebuild finished</strong>
          <span>Finished at {{ time(rebuild.completedAt) }}. The reports now show the rebuilt figures. The next nightly reconciliation runs tonight.</span>
        </div>
        <div
          v-else-if="rebuild.state === 'Failed'"
          class="reporting__notice reporting__notice--danger"
          role="alert"
        >
          <strong>Rebuild failed</strong>
          <span>Failed at {{ time(rebuild.completedAt) }}. {{ rebuild.failureReason ?? '' }} The reports still show the previous figures.</span>
        </div>

        <dl
          v-if="rebuild.state !== 'None'"
          class="reporting__rebuild"
        >
          <div>
            <dt>Asked for by</dt>
            <dd>Super User <code>{{ rebuild.requestedByPlatformUserId ?? '–' }}</code>, {{ time(rebuild.requestedAt) }}</dd>
          </div>
          <div>
            <dt>Reason</dt>
            <dd>{{ rebuild.reason ?? '–' }}</dd>
          </div>
        </dl>

        <template v-if="rebuild.state === 'Finished' && rebuild.reconciliation !== null">
          <h3 class="reporting__subtitle">
            Reconciliation after the rebuild
            <StatusPill
              :status="rebuild.reconciliation.differs ? 'Differences found' : 'No differences'"
              :tone="rebuild.reconciliation.differs ? 'danger' : 'success'"
            />
          </h3>
          <ReportingReconciliationTable
            :reconciliation="rebuild.reconciliation"
            caption="The reconciliation after the rebuild"
          />
        </template>

        <div class="button-row">
          <button
            type="button"
            class="button"
            :disabled="!canRebuild"
            @click="openDialog"
          >
            {{ inProgress ? 'Rebuilding…' : 'Rebuild reporting tables' }}
          </button>
        </div>
        <p class="reporting__note">
          A rebuild recalculates this tenant's reporting tables from the operational data. It runs as a background job and is recorded in the audit trail.
          <template v-if="tenantStatus !== 'Active'">
            Only an Active tenant's reporting tables can be rebuilt.
          </template>
        </p>
      </template>
    </ViewState>
  </section>
  <ConfirmDialog
    v-if="dialogOpen"
    :title="`Rebuild the reporting tables of ${tenantName}?`"
    :message="`The reporting tables are rebuilt from the operational data. Reports show the previous figures until the rebuild finishes. The rebuild is recorded in the audit trail. Give a reason of ${String(REBUILD_REASON_MIN_LENGTH)} to ${String(REBUILD_REASON_MAX_LENGTH)} characters.`"
    confirm-label="Rebuild"
    require-reason
    reason-label="Reason"
    :reason-max-length="REBUILD_REASON_MAX_LENGTH"
    :busy="busy"
    :error-message="dialogError"
    @confirm="confirmRebuild"
    @cancel="dialogOpen = false"
  />
</template>

<style scoped>
.reporting__facts,
.reporting__rebuild {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 2rem;
  margin: 0;
}

.reporting__facts dt,
.reporting__rebuild dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.reporting__facts dd,
.reporting__rebuild dd {
  margin: 0.25rem 0 0;
}

.reporting__rebuild code {
  font-size: 0.8125rem;
}

.reporting__subtitle {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  margin: 0;
  font-size: 1rem;
}

.reporting__notice {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  max-width: 32rem;
  padding: 0.75rem 1rem;
  border-left: 4px solid;
  border-radius: var(--radius-control);
  color: var(--text-primary);
}

.reporting__notice span {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.reporting__notice--info {
  border-color: var(--status-info);
  background: var(--status-info-soft);
}

.reporting__notice--success {
  border-color: var(--status-success);
  background: var(--status-success-soft);
}

.reporting__notice--danger {
  border-color: var(--status-danger);
  background: var(--status-danger-soft);
}

.reporting__note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}
</style>

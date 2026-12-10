<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatInstantDay } from '../admin/format'
import { activateTenant, deactivateTenant, listTenants, REASON_MAX_LENGTH, refusalMessage, suspendTenant, type TenantView } from './platformApi'
import TenantHistoryCard from './TenantHistoryCard.vue'
import TenantNotificationPreferencesPanel from './TenantNotificationPreferencesPanel.vue'
import TenantReportingPanel from './TenantReportingPanel.vue'

/**
 * A tenant in the Admin Portal (`tenant.manage`; frames 61c and 61l): its code, host name, status and onboarding date, and
 * its status actions with a required reason and its change history (frame 27d), its Reporting panel (ADR-0060 decision 5) and its notification preferences, read only (BRS v1.7, "Notifications"). The tenant is read from the tenant list, as the platform API has no read of a
 * single tenant. Laid out as the frames, with the Super User banner (E01-R08).
 */
const route = useRoute()
const id = computed(() => String(route.params['id'] ?? ''))

const query = useApiQuery(async (signal) => (await listTenants(signal)).find((tenant) => tenant.id === id.value) ?? null, { watch: [id] })
const tenant = computed(() => query.data.value)

/**
 * Frame 27d: Suspend, Activate and Deactivate on the tenant page, each with a required reason recorded in the tenant's
 * audit trail (E01-R05, E01-R33). Activate is available while the tenant is Suspended or Deactivated.
 */
type StatusAction = 'suspend' | 'activate' | 'deactivate'

const action = ref<StatusAction | null>(null)
const actionError = ref<string | undefined>(undefined)
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
/** Bumped after a change, so the change history reads it. */
const historyKey = ref(0)

const can = computed(() => {
  const status = tenant.value?.status
  return {
    suspend: status === 'Active',
    activate: status === 'Suspended' || status === 'Deactivated',
    deactivate: status === 'Active' || status === 'Suspended',
  }
})

const dialogProps = computed(() => {
  const current = tenant.value
  if (current === null || action.value === null) {
    return null
  }
  const name = current.name
  switch (action.value) {
    case 'suspend':
      return {
        title: `Suspend ${name}?`,
        message: `While the tenant is Suspended its users are refused from their next request. Nothing is removed: data, documents and settings stay in place. Activate tenant returns it to Active. The change is recorded in the audit trail.`,
        confirmLabel: 'Suspend tenant',
        danger: true,
      }
    case 'deactivate':
      return {
        title: `Deactivate ${name}?`,
        message: `While the tenant is Deactivated its users are refused from their next request. Nothing is deleted: data, documents and the audit trail are kept, and Activate tenant returns it to Active. The change is recorded in the audit trail.`,
        confirmLabel: 'Deactivate tenant',
        danger: true,
      }
    default:
      return {
        title: `Activate ${name}?`,
        message: `${name} returns to Active and its users are admitted again from their next request. The change is recorded in the audit trail.`,
        confirmLabel: 'Activate tenant',
        danger: false,
      }
  }
})

function openAction(kind: StatusAction): void {
  action.value = kind
  actionError.value = undefined
}

function closeAction(): void {
  action.value = null
  actionError.value = undefined
}

const DONE: Record<StatusAction, (name: string) => string> = {
  suspend: (name) => `${name} was suspended. Its users are refused from their next request.`,
  deactivate: (name) => `${name} was deactivated. Its users are refused from their next request; nothing was deleted.`,
  activate: (name) => `${name} was activated. Its users are admitted again from their next request.`,
}

async function confirmAction(reason: string | undefined): Promise<void> {
  const current = tenant.value
  const kind = action.value
  if (current === null || kind === null || reason === undefined) {
    return
  }
  busy.value = true
  actionError.value = undefined
  try {
    const change = { suspend: suspendTenant, deactivate: deactivateTenant, activate: activateTenant }[kind]
    const updated: TenantView = await change(current.id, reason)
    query.data.value = updated
    notice.value = { tone: 'success', text: DONE[kind](updated.name) }
    action.value = null
    historyKey.value += 1
  } catch (caught) {
    actionError.value = refusalMessage(asApiError(caught))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <PageHeader
    :title="tenant === null ? 'Tenant' : `Tenant: ${tenant.name}`"
    show-back
    back-fallback="/platform"
    :breadcrumb="[{ label: 'Platform', to: '/platform' }, { label: tenant?.name ?? 'Tenant' }]"
  />
  <div class="page-body stack">
    <p class="super-user">
      <span class="super-user__label"><span aria-hidden="true">●</span> Super User</span>
      <span>You are in the platform Admin Portal. Opening a tenant shows it read-only, and every screen you view there is recorded in that tenant's audit trail.</span>
    </p>
    <ToastMessage
      v-if="notice !== null"
      :tone="notice.tone"
      @dismiss="notice = null"
    >
      {{ notice.text }}
    </ToastMessage>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This tenant no longer exists."
      @retry="query.reload"
    >
      <div
        v-if="tenant !== null"
        class="stack"
      >
        <section
          class="card"
          aria-labelledby="tenant-title"
        >
          <h2 id="tenant-title">
            Tenant
          </h2>
          <dl class="tenant-facts">
            <div>
              <dt>Code</dt>
              <dd>{{ tenant.code }}</dd>
            </div>
            <div>
              <dt>Host name</dt>
              <dd>{{ tenant.hostname }}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusPill :status="tenant.status" />
              </dd>
            </div>
            <div>
              <dt>Onboarded</dt>
              <dd>{{ formatInstantDay(tenant.createdAt) }}</dd>
            </div>
          </dl>
          <p class="hint">
            Status actions. Activate is available while the tenant is Suspended or Deactivated. Each action asks for a reason and is recorded in the audit trail.
          </p>
          <div
            class="button-row"
            role="group"
            aria-label="Status actions"
          >
            <button
              type="button"
              class="button"
              :disabled="!can.suspend || busy"
              @click="openAction('suspend')"
            >
              Suspend tenant
            </button>
            <button
              type="button"
              class="button"
              :disabled="!can.activate || busy"
              @click="openAction('activate')"
            >
              Activate tenant
            </button>
            <button
              type="button"
              class="button"
              :disabled="!can.deactivate || busy"
              @click="openAction('deactivate')"
            >
              Deactivate tenant
            </button>
          </div>
          <div class="button-row">
            <RouterLink
              class="button"
              :to="{ name: 'platform-tenant-edit', params: { id: tenant.id } }"
            >
              Edit settings
            </RouterLink>
            <RouterLink
              class="button"
              :to="{ name: 'platform-tenant-catalogue', params: { id: tenant.id } }"
            >
              Catalogue
            </RouterLink>
          </div>
        </section>
        <TenantHistoryCard
          :tenant-id="tenant.id"
          :reload-key="historyKey"
        />
        <TenantReportingPanel
          :tenant-id="tenant.id"
          :tenant-name="tenant.name"
          :tenant-status="tenant.status"
        />
        <TenantNotificationPreferencesPanel :tenant-id="tenant.id" />
      </div>
    </ViewState>
  </div>
  <ConfirmDialog
    v-if="action !== null && dialogProps !== null"
    :title="dialogProps.title"
    :message="dialogProps.message"
    :confirm-label="dialogProps.confirmLabel"
    require-reason
    reason-label="Reason"
    :reason-max-length="REASON_MAX_LENGTH"
    :danger="dialogProps.danger"
    :busy="busy"
    :error-message="actionError"
    @confirm="confirmAction"
    @cancel="closeAction"
  />
</template>

<style scoped>
.super-user {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.5rem;
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-card);
  background: var(--status-warning-soft);
  color: var(--text-primary);
}

.super-user__label {
  color: var(--status-warning);
  font-weight: 600;
}

.tenant-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 2rem;
  margin: 0;
}

.tenant-facts dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.tenant-facts dd {
  margin: 0.25rem 0 0;
}

.hint {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>

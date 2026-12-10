<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import ActivationLinkPanel from '../admin/ActivationLinkPanel.vue'
import { formatDateTime } from '../admin/format'
import { mainMenu } from '../../router/navigation'
import { useSessionStore } from '../../stores/session'
import { useIssuedAdministratorLinkStore } from './issuedAdministratorLink'
import {
  activateTenant,
  deactivateTenant,
  listTenants,
  reissueAdministratorInvitation,
  REASON_MAX_LENGTH,
  refusalMessage,
  selectTenantContext,
  suspendTenant,
  type TenantView,
  VIEW_REASON_MAX_LENGTH,
  VIEW_REASON_MIN_LENGTH,
} from './platformApi'

/**
 * The Admin Portal (`tenant.manage`, E01-R32): every tenant with its host name and status, onboarding,
 * suspension, deactivation and activation (E01-R33), a new invitation for the first System Administrator, and viewing an
 * Active or Suspended tenant read-only with a reason (ADR-0037). An activation link is shown once and held in memory only
 * (E01-R14). Laid out as frame 27: the Super User banner (E01-R08), the list, and a new tenant created in a panel beside it.
 */
const columns: readonly DataTableColumn[] = [
  { key: 'name', label: 'Tenant' },
  { key: 'hostname', label: 'Host name' },
  { key: 'status', label: 'Status' },
  { key: 'createdAt', label: 'Created' },
  { key: 'actions', label: 'Actions' },
]

type DialogKind = 'suspend' | 'deactivate' | 'activate' | 'invitation' | 'view'

const issued = useIssuedAdministratorLinkStore()
const query = useApiQuery<TenantView[]>((signal) => listTenants(signal), { isEmpty: (items) => items.length === 0 })
const tenants = computed(() => query.data.value ?? [])

const dialog = ref<{ kind: DialogKind; tenant: TenantView } | null>(null)
const dialogError = ref<string | undefined>(undefined)
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const router = useRouter()
const session = useSessionStore()

function open(kind: DialogKind, tenant: TenantView): void {
  dialog.value = { kind, tenant }
  dialogError.value = undefined
}

function closeDialog(): void {
  dialog.value = null
  dialogError.value = undefined
}

function replace(updated: TenantView): void {
  query.data.value = tenants.value.map((tenant) => (tenant.id === updated.id ? updated : tenant))
}

/** A dialog's action closes it on success; a refusal stays inside it so the reason is read where it was asked. */
async function runDialog(action: () => Promise<string>): Promise<void> {
  busy.value = true
  dialogError.value = undefined
  try {
    notice.value = { tone: 'success', text: await action() }
    dialog.value = null
  } catch (caught) {
    dialogError.value = refusalMessage(asApiError(caught))
  } finally {
    busy.value = false
  }
}

async function confirm(reason: string | undefined): Promise<void> {
  const current = dialog.value
  if (current === null) {
    return
  }
  const { kind, tenant } = current
  if (kind === 'view') {
    await view(tenant, reason ?? '')
    return
  }
  await runDialog(async () => {
    if (kind === 'suspend') {
      replace(await suspendTenant(tenant.id, reason ?? ''))
      return `${tenant.name} was suspended. Its users are refused from their next request.`
    }
    if (kind === 'deactivate') {
      replace(await deactivateTenant(tenant.id, reason ?? ''))
      return `${tenant.name} was deactivated. Its users are refused from their next request; nothing was deleted.`
    }
    if (kind === 'activate') {
      replace(await activateTenant(tenant.id, reason ?? ''))
      return `${tenant.name} was activated. Its users are admitted again from their next request.`
    }
    const invited = await reissueAdministratorInvitation(tenant.id, reason ?? '')
    issued.set({
      tenantId: tenant.id,
      tenantName: tenant.name,
      email: invited.email,
      activationLink: invited.activationLink,
      expiresAt: invited.activationLinkExpiresAt,
    })
    return `A new invitation was issued to the first System Administrator of ${tenant.name}. The previous link no longer works.`
  })
}

/**
 * ADR-0037: selects the tenant with the reason, then loads the profile again, which now carries the tenant's Read codes
 * and the view banner, and opens the first of the tenant's screens they allow.
 */
async function view(tenant: TenantView, reason: string): Promise<void> {
  if (reason.trim().length < VIEW_REASON_MIN_LENGTH) {
    dialogError.value = `Give a reason of at least ${String(VIEW_REASON_MIN_LENGTH)} characters, such as a support ticket reference.`
    return
  }
  busy.value = true
  dialogError.value = undefined
  try {
    await selectTenantContext(tenant.id, reason)
    dialog.value = null
    await session.load()
    const first = mainMenu.find((item) => item.name !== 'platform' && session.hasAnyPermission(item.permissions))
    await router.push(first?.to ?? '/')
  } catch (caught) {
    dialogError.value = refusalMessage(asApiError(caught))
  } finally {
    busy.value = false
  }
}

const dialogProps = computed(() => {
  const current = dialog.value
  if (current === null) {
    return null
  }
  const name = current.tenant.name
  switch (current.kind) {
    case 'suspend':
      return {
        title: 'Suspend this tenant?',
        message: `${name} is suspended and its users are refused from their next request. Its data is kept.`,
        confirmLabel: 'Suspend',
        requireReason: true,
        danger: true,
      }
    case 'deactivate':
      return {
        title: 'Deactivate this tenant?',
        message: `${name} is deactivated and its users are refused from their next request. Nothing is deleted: its data, documents and audit trail are kept, and it can be activated again.`,
        confirmLabel: 'Deactivate',
        requireReason: true,
        danger: true,
      }
    case 'view':
      return {
        title: 'View this tenant?',
        message: `You see ${name} read-only for 60 minutes, without its exports, downloads or document content. Every screen you open is recorded in its audit trail with this reason.`,
        confirmLabel: 'View tenant',
        requireReason: true,
        danger: false,
      }
    case 'activate':
      return {
        title: 'Activate this tenant?',
        message: `${name} is activated and its users are admitted again from their next request.`,
        confirmLabel: 'Activate',
        requireReason: true,
        danger: false,
      }
    default:
      return {
        title: 'Invite the administrator again?',
        message: `The open invitation of the first System Administrator of ${name} is revoked and a new activation link is issued. Only a still invited administrator can be invited again.`,
        confirmLabel: 'Issue new invitation',
        requireReason: true,
        danger: false,
      }
  }
})
</script>

<template>
  <PageHeader
    title="Tenants"
    :breadcrumb="[{ label: 'Admin Portal' }]"
  >
    <template #actions>
      <RouterLink
        class="button button--primary"
        to="/platform/tenants/new"
      >
        Create tenant
      </RouterLink>
    </template>
  </PageHeader>
  <div class="page-body tenants">
    <div class="stack">
      <p class="super-user">
        <span class="super-user__label"><span aria-hidden="true">●</span> Super User</span>
        <span>You are in the platform Admin Portal. Selecting a tenant is recorded in its audit trail, and every screen and record you then view inside it is recorded there too.</span>
      </p>
      <ToastMessage
        v-if="notice !== null"
        :tone="notice.tone"
        @dismiss="notice = null"
      >
        {{ notice.text }}
      </ToastMessage>
      <template v-if="issued.link !== null">
        <p class="link-owner">
          First System Administrator of {{ issued.link.tenantName }}: {{ issued.link.email }}
        </p>
        <ActivationLinkPanel
          :link="issued.link.activationLink"
          :expires-at="issued.link.expiresAt"
          :title="`Invitation sent to ${issued.link.email}`"
          :recipient="issued.link.email"
          resend-label="Re-invite administrator on the tenant list"
          @dismiss="issued.clear()"
        />
      </template>
      <DataTable
        label="Tenants"
        :columns="columns"
        :rows="tenants"
        :row-key="(tenant: TenantView) => tenant.id"
        :state="query.state.value"
        :error="query.error.value"
        empty-message="There are no tenants yet."
        @retry="query.reload"
      >
        <template #cell-name="{ row }">
          <RouterLink :to="{ name: 'platform-tenant', params: { id: row.id } }">
            <strong>{{ row.name }}</strong>
          </RouterLink>
          <span class="tenant-code">Code {{ row.code }} · {{ row.timeZone }}</span>
        </template>
        <template #cell-hostname="{ row }">
          <span class="host-name">{{ row.hostname }}</span>
        </template>
        <template #cell-status="{ row }">
          <StatusPill :status="row.status" />
        </template>
        <template #cell-createdAt="{ row }">
          {{ formatDateTime(row.createdAt) }}
        </template>
        <template #cell-actions="{ row }">
          <div class="row-actions">
            <button
              v-if="row.status === 'Active' || row.status === 'Suspended'"
              type="button"
              class="button"
              :aria-label="`View tenant: ${row.name}, read-only`"
              @click="open('view', row)"
            >
              View tenant
            </button>
            <button
              v-if="row.status === 'Active'"
              type="button"
              class="button"
              :aria-label="`Suspend ${row.name}`"
              @click="open('suspend', row)"
            >
              Suspend
            </button>
            <button
              v-if="row.status === 'Active' || row.status === 'Suspended'"
              type="button"
              class="button"
              :aria-label="`Deactivate ${row.name}`"
              @click="open('deactivate', row)"
            >
              Deactivate
            </button>
            <button
              v-if="row.status === 'Suspended' || row.status === 'Deactivated'"
              type="button"
              class="button"
              :aria-label="`Activate ${row.name}`"
              @click="open('activate', row)"
            >
              Activate
            </button>
            <RouterLink
              class="button"
              :to="{ name: 'platform-tenant-edit', params: { id: row.id } }"
              :aria-label="`Edit settings: ${row.name}`"
            >
              Edit settings
            </RouterLink>
            <RouterLink
              class="button"
              :to="{ name: 'platform-tenant-catalogue', params: { id: row.id } }"
              :aria-label="`Catalogue: ${row.name}`"
            >
              Catalogue
            </RouterLink>
            <button
              v-if="row.status === 'Active'"
              type="button"
              class="button"
              :aria-label="`Re-invite administrator: ${row.name}`"
              @click="open('invitation', row)"
            >
              Re-invite administrator
            </button>
          </div>
        </template>
        <template #empty-action>
          <RouterLink
            class="button button--primary"
            to="/platform/tenants/new"
          >
            Onboard tenant
          </RouterLink>
        </template>
      </DataTable>
      <p class="tenants__note">
        Suspended and Deactivated tenants refuse every request from their users, administrators included. Deactivation deletes nothing.
      </p>
    </div>
  </div>
  <ConfirmDialog
    v-if="dialog !== null && dialogProps !== null"
    :title="dialogProps.title"
    :message="dialogProps.message"
    :confirm-label="dialogProps.confirmLabel"
    :require-reason="dialogProps.requireReason"
    reason-label="Reason"
    :reason-max-length="dialog.kind === 'view' ? VIEW_REASON_MAX_LENGTH : REASON_MAX_LENGTH"
    :danger="dialogProps.danger"
    :busy="busy"
    :error-message="dialogError"
    @confirm="confirm"
    @cancel="closeDialog"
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

.tenants {
  display: grid;
  gap: 1.25rem;
  align-items: start;
}

.tenants__note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.tenant-code {
  display: block;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.link-owner {
  margin: 0;
  color: var(--text-secondary);
}

/* The list fits the page: a long host name breaks and the actions wrap, rather than the table scrolling sideways. */
.tenants :deep(table) {
  min-width: 0;
}

.host-name {
  overflow-wrap: anywhere;
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>

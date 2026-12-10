<script setup lang="ts">
import { computed } from 'vue'
import PageHeader from '../../components/PageHeader.vue'
import ViewState from '../../components/ViewState.vue'
import { useSessionStore } from '../../stores/session'
import { HUB_KINDS } from './masterdata/kinds'

/** The Administration hub: a card for each administration screen the user may open. */
interface AdminScreen {
  to: string
  title: string
  description: string
  permissions: readonly string[]
}

const screens: readonly AdminScreen[] = [
  {
    to: '/admin/users',
    title: 'Users',
    description: 'Invite users, assign roles and data scope, resend or revoke invitations, deactivate and reactivate.',
    permissions: ['admin.users'],
  },
  ...HUB_KINDS.map((kind) => ({
    to: kind.uiPath({}),
    title: kind.heading ?? kind.plural.charAt(0).toUpperCase() + kind.plural.slice(1),
    description: kind.description,
    permissions: [kind.permission],
  })),
  {
    to: '/admin/role-permissions',
    title: 'Role permissions',
    description: 'See which permissions each role holds, switch them on or off, and set how many users may hold a role.',
    permissions: ['admin.permissions', 'admin.roles'],
  },
  {
    to: '/admin/audit',
    title: 'Audit viewer',
    description: 'Search the audit trail by entity, record, user, action and date, with the before and after values.',
    permissions: ['audit.view'],
  },
  {
    to: '/admin/data-subject-export',
    title: 'Data-subject export',
    description: 'Download, as a JSON file, all the personal information held for one broker or client.',
    permissions: ['audit.view'],
  },
  {
    to: '/admin/import-batches',
    title: 'Import batches',
    description: 'See the batches of historical data imported, with their status and counts, and download their exception reports.',
    permissions: ['audit.view'],
  },
  {
    to: '/admin/branding',
    title: 'Branding',
    description: 'Set the product name and the banner and accent colours, with a live contrast check.',
    permissions: ['config.branding.manage'],
  },
  {
    to: '/admin/notifications',
    title: 'Notifications',
    description: 'Choose which optional in-system notifications the tenant sends. Mandatory notifications are always sent.',
    permissions: ['config.notifications.manage'],
  },
  {
    to: '/admin/numbering',
    title: 'Numbering rules',
    description: 'Set the prefix, padding and next value of case, task, broker and other numbers.',
    permissions: ['config.numbering.manage'],
  },
  {
    to: '/admin/calendars',
    title: 'Business calendars',
    description: 'Maintain working days and public holidays, which due dates are counted on.',
    permissions: ['config.calendar.manage'],
  },
  {
    to: '/admin/sla-rules',
    title: 'SLA rules',
    description: 'Name service level durations in business days for task templates and ad hoc tasks.',
    permissions: ['config.sla.manage'],
  },
  {
    to: '/admin/retention',
    title: 'Retention configuration',
    description: 'Set how long each document type is kept after its policy ends or its case closes, and the folders new uploads are stored in.',
    permissions: ['config.retention.manage'],
  },
  {
    to: '/admin/rate-sets',
    title: 'Rate sets',
    description: 'Create a draft of the commission rates and reference tables, change it, and publish it from an effective date.',
    permissions: ['commission.reference.manage'],
  },
  {
    to: '/admin/task-templates',
    title: 'Task template library',
    description: 'Maintain the task templates of each case type and provider: sequence, SLA, priority and whether a task is mandatory.',
    permissions: ['config.tasklibrary.manage'],
  },
  {
    to: '/admin/provider-configurations',
    title: 'Provider configuration',
    description: 'Link each provider and product to its capture screen and task template set, and see which configuration applies.',
    permissions: ['config.masterdata.manage'],
  },
  {
    to: '/admin/pdf-templates',
    title: 'PDF templates',
    description: 'Register the pre-fillable PDF application forms of each provider and product, and map their fields to the capture screen.',
    permissions: ['config.pdftemplate.manage'],
  },
  {
    to: '/admin/validation-rules',
    title: 'Validation rules',
    description: 'Set the mandatory, data type, format, range and cross-field rules of the capture screen fields.',
    permissions: ['config.validation.manage'],
  },
  {
    to: '/admin/reference-lists',
    title: 'Reference lists',
    description: 'Edit the values of the lists that dropdowns offer: priorities, titles, document types and others.',
    permissions: ['config.masterdata.manage'],
  },
]

const session = useSessionStore()
const available = computed(() => screens.filter((screen) => session.hasAnyPermission(screen.permissions)))
</script>

<template>
  <PageHeader title="Administration" />
  <div class="page-body">
    <ViewState
      :state="available.length === 0 ? 'empty' : 'data'"
      empty-message="No administration screens are available to you yet."
    >
      <ul class="hub">
        <li
          v-for="screen in available"
          :key="screen.to"
          class="card hub__card"
        >
          <h2>
            <RouterLink :to="screen.to">
              {{ screen.title }}
            </RouterLink>
          </h2>
          <p>{{ screen.description }}</p>
        </li>
      </ul>
    </ViewState>
  </div>
</template>

<style scoped>
.hub {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.hub__card p {
  margin: 0;
  color: var(--text-secondary);
}
</style>

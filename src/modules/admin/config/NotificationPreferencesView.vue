<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PageHeader from '../../../components/PageHeader.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeHistory from './ChangeHistory.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { useAction } from './common'
import { HISTORY_PATHS, recordedValue, type ConfigurationChange } from './history'
import NotificationPreferenceList from './NotificationPreferenceList.vue'
import { changedPreferences, draftOf, hasPreferences, loadNotificationPreferences, saveNotificationPreferences } from './notificationPreferences'

/**
 * Notification preferences (BRS v1.7, Configuration and Master Data, "Notifications"): which optional in-system notifications
 * the tenant generates. The mandatory ones (case or task assigned or reassigned, SLA breach and its escalation, the membership
 * workflow) are shown on and locked with their reason; each optional one is a switch, on until switched off. A change applies
 * to the notifications generated after it is saved, never to those already sent. Every change carries the version each type
 * was read at and a reason, and is in the change history. The System Administrator's screen (`config.notifications.manage`).
 */
const query = useApiQuery((signal) => loadNotificationPreferences(signal), { isEmpty: (data) => !hasPreferences(data) })
const action = useAction(() => 'notification preference')

const draft = ref<Record<string, boolean>>({})
const reason = ref('')
const reasonProblem = ref<string[]>([])
const items = computed(() => query.data.value?.items ?? [])
const changes = computed(() => changedPreferences(items.value, draft.value))

watch(
  () => query.data.value,
  (value) => {
    if (value !== null && hasPreferences(value)) {
      draft.value = draftOf(value.items)
    }
  },
  { immediate: true },
)

useUnsavedChanges(() => changes.value.length > 0 || reason.value !== '')

function toggle(type: string): void {
  const item = items.value.find((candidate) => candidate.type === type)
  if (item === undefined || item.mandatory) {
    return
  }
  draft.value = { ...draft.value, [type]: draft.value[type] !== true }
}

function discard(): void {
  draft.value = draftOf(items.value)
  reason.value = ''
  reasonProblem.value = []
}

async function save(): Promise<void> {
  reasonProblem.value = []
  if (changes.value.length === 0) {
    action.notice.value = { tone: 'success', text: 'The notification preferences were not changed.', stale: false }
    return
  }
  if (reason.value.trim() === '') {
    reasonProblem.value = ['A reason for the change is required.']
    return
  }
  const result = await action.run(
    () => saveNotificationPreferences(changes.value, reason.value),
    'The notification preferences were saved. They apply to notifications generated from now on.',
  )
  if (result !== undefined) {
    reason.value = ''
    query.data.value = result.value
  }
}

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}

/** Names the type each change of the history is about, from the values the audit trail recorded. */
function typeLabel(change: ConfigurationChange): string | undefined {
  // A change is an update of the type's row and records only the value it changed, so the record names the type; the row's
  // creation, when the tenant was onboarded, records the type itself.
  const type = recordedValue(change, 'notification_type')
  const item = items.value.find((candidate) => candidate.type === type || (change.entityId !== null && candidate.id === change.entityId))
  return item?.name ?? type
}
</script>

<template>
  <PageHeader
    title="Notifications"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Notifications' }]"
  />
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="No notification types are available."
      @retry="query.reload"
    >
      <div class="stack">
        <ActionNotice
          :notice="action.notice.value"
          @dismiss="action.reset"
          @reload="reload"
        />
        <section
          class="card"
          aria-labelledby="notification-preferences-heading"
        >
          <h2 id="notification-preferences-heading">
            Notification preferences
          </h2>
          <p class="hint">
            In-system notifications only. Mandatory notifications are always sent and cannot be switched off. A change applies to notifications generated after it is saved; notifications already sent are not affected.
          </p>
          <form
            class="stack"
            novalidate
            aria-label="Notification preferences"
            @submit.prevent="save"
          >
            <NotificationPreferenceList
              :items="items"
              :draft="draft"
              :disabled="action.busy.value"
              @toggle="toggle"
            />
            <p
              v-if="changes.length > 0"
              class="hint"
              role="status"
            >
              {{ changes.length === 1 ? 'One notification type is changed.' : `${changes.length} notification types are changed.` }} Save to apply.
            </p>
            <ChangeReasonField
              v-model="reason"
              :errors="[...reasonProblem, ...action.errorsOf('reason')]"
            />
            <div class="button-row">
              <button
                type="button"
                class="button"
                :disabled="action.busy.value || (changes.length === 0 && reason === '')"
                @click="discard"
              >
                Discard changes
              </button>
              <button
                type="submit"
                class="button button--primary"
                :disabled="action.busy.value"
              >
                {{ action.busy.value ? 'Saving' : 'Save notification preferences' }}
              </button>
            </div>
          </form>
        </section>
        <ChangeHistory
          :path="HISTORY_PATHS.notificationPreferences"
          subject="the notification preferences"
          :record-label="typeLabel"
        />
      </div>
    </ViewState>
  </div>
</template>

<style scoped>
h2 {
  margin: 0 0 0.5rem;
  font-size: 1.0625rem;
}

.hint {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}
</style>

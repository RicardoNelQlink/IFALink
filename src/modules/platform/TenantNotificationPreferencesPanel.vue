<script setup lang="ts">
import { computed } from 'vue'
import ViewState from '../../components/ViewState.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import NotificationPreferenceList from '../admin/config/NotificationPreferenceList.vue'
import { draftOf, hasPreferences, loadTenantNotificationPreferences } from '../admin/config/notificationPreferences'

/**
 * A tenant's notification preferences in the Admin Portal (BRS v1.7, "Notifications"): the Super User may view them, for
 * support only, and never change them; only the tenant's System Administrator does. Read only, from
 * `GET /api/platform/tenants/{id}/notification-preferences` (`tenant.manage`).
 */
const props = defineProps<{ tenantId: string }>()

const query = useApiQuery((signal) => loadTenantNotificationPreferences(props.tenantId, signal), {
  watch: [() => props.tenantId],
  refusal: 'inline',
  isEmpty: (data) => !hasPreferences(data),
})
const items = computed(() => query.data.value?.items ?? [])
const draft = computed(() => draftOf(items.value))
</script>

<template>
  <section
    class="card"
    aria-labelledby="tenant-notifications-title"
  >
    <h2 id="tenant-notifications-title">
      Notification preferences
    </h2>
    <p class="hint">
      Read only. The tenant's System Administrator chooses which optional notifications are sent; mandatory notifications are always sent.
    </p>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="No notification types are available for this tenant."
      @retry="query.reload"
    >
      <NotificationPreferenceList
        :items="items"
        :draft="draft"
        readonly
      />
    </ViewState>
  </section>
</template>

<style scoped>
h2 {
  margin: 0 0 0.5rem;
  font-size: 1.0625rem;
}

.hint {
  margin: 0 0 0.5rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}
</style>

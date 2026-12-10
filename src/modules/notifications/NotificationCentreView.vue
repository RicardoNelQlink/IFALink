<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '../../components/PageHeader.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { asApiError } from '../../composables/useApiQuery'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatDateTime } from '../admin/format'
import { listNotifications, markAllNotificationsRead, markNotificationRead, notificationTarget, type NotificationView } from './notificationsApi'
import { useNotificationsStore } from './notificationsStore'

/**
 * The notification centre (`system.access`, E01-R27): the caller's notifications, newest first,
 * each opening the record it is about and marked read when opened. It reads again whenever the
 * bell does, so a pushed notification appears here too.
 */
const router = useRouter()
const store = useNotificationsStore()
const notice = ref<string | null>(null)
const confirmation = ref<string | null>(null)
const markingAll = ref(false)

const list = useKeysetList<NotificationView>(
  async (cursor, signal) => listNotifications({ cursor, signal }),
  [() => store.revision], { keepOnWatch: true }
)

/** Marks one notification read in the list as shown and refreshes the bell. */
async function markRead(notification: NotificationView): Promise<void> {
  if (notification.readAt !== null) {
    return
  }
  try {
    const updated = await markNotificationRead(notification.id)
    list.items.value = list.items.value.map((item) => (item.id === updated.id ? updated : item))
    void store.refresh()
  } catch (caught) {
    notice.value = asApiError(caught).title
  }
}

const hasUnread = computed(() => store.unreadCount > 0 || list.items.value.some((item) => item.readAt === null))

/** Marks every unread notification read in one request, then reads the bell, and so this list, again. */
async function markAllRead(): Promise<void> {
  markingAll.value = true
  notice.value = null
  confirmation.value = null
  try {
    const result = await markAllNotificationsRead()
    confirmation.value = result.marked === 0 ? 'There were no unread notifications.' : `${String(result.marked)} ${result.marked === 1 ? 'notification' : 'notifications'} marked as read.`
    await store.refresh()
  } catch (caught) {
    notice.value = asApiError(caught).title
  } finally {
    markingAll.value = false
  }
}

async function open(notification: NotificationView): Promise<void> {
  const target = notificationTarget(notification)
  // Opening is never held up by the read mark; a failure of it shows on the page we leave.
  const marking = markRead(notification)
  if (target !== null) {
    await router.push(target)
  }
  await marking
}
</script>

<template>
  <PageHeader
    title="Notifications"
    :breadcrumb="[{ label: 'Notifications' }]"
  >
    <template #actions>
      <button
        type="button"
        class="button"
        :disabled="markingAll || !hasUnread"
        @click="markAllRead"
      >
        {{ markingAll ? 'Marking' : 'Mark all as read' }}
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ToastMessage
      v-if="notice !== null"
      tone="danger"
      @dismiss="notice = null"
    >
      {{ notice }}
    </ToastMessage>
    <ToastMessage
      v-if="confirmation !== null"
      tone="success"
      @dismiss="confirmation = null"
    >
      {{ confirmation }}
    </ToastMessage>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.title"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      empty-message="You have no notifications."
      @retry="list.reload()"
    >
      <ul class="notifications">
        <li
          v-for="item in list.items.value"
          :key="item.id"
          class="notification"
          :class="{ 'notification--unread': item.readAt === null }"
        >
          <div class="notification__text">
            <button
              v-if="notificationTarget(item) !== null"
              type="button"
              class="notification__open"
              @click="open(item)"
            >
              {{ item.title }}
            </button>
            <span
              v-else
              class="notification__title"
            >{{ item.title }}</span>
            <span
              v-if="item.readAt === null"
              class="notification__flag"
            >Unread</span>
            <p class="notification__body">
              {{ item.body }}
            </p>
            <time
              class="notification__time"
              :datetime="item.createdAt"
            >{{ formatDateTime(item.createdAt) }}</time>
          </div>
          <button
            v-if="item.readAt === null"
            type="button"
            class="button"
            @click="markRead(item)"
          >
            Mark as read
          </button>
        </li>
      </ul>
      <p
        v-if="list.moreError.value !== null"
        class="notification__error"
        role="alert"
      >
        {{ list.moreError.value.title }}
      </p>
      <button
        v-if="list.hasMore.value"
        type="button"
        class="button"
        :disabled="list.loadingMore.value"
        @click="list.loadMore()"
      >
        Load more
      </button>
    </ViewState>
  </div>
</template>

<style scoped>
.notifications {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.notification {
  display: flex;
  gap: 1rem;
  align-items: flex-start;
  justify-content: space-between;
  padding: 0.875rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.notification--unread {
  border-color: var(--accent-primary);
  background: var(--accent-soft);
}

.notification__text {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.notification__open {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--accent-text);
  font: inherit;
  font-weight: 600;
  text-align: left;
  text-decoration: underline;
  cursor: pointer;
}

.notification__title {
  font-weight: 600;
}

.notification__flag {
  align-self: flex-start;
  padding: 0 0.5rem;
  border-radius: var(--radius-pill);
  background: var(--accent-primary);
  color: var(--text-on-accent);
  font-size: 0.75rem;
}

.notification__body {
  margin: 0;
  color: var(--text-primary);
}

.notification__time {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.notification__error {
  color: var(--status-danger);
}
</style>

<script setup lang="ts">
import ViewState from '../../components/ViewState.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatAuditTime } from '../admin/format'
import { listBrokerHistory, type BrokerHistoryChange, type BrokerHistoryEntry } from './brokersApi'

/**
 * The History tab of the broker profile hub (`content.view`, scoped; E09-R01, IFALink-x1b): the changes to every area of the hub
 * the user may read, newest first. The API leaves out an area whose permission the user does not hold (consent, the relationship
 * areas, contracts), so the tab shows what it is sent. Each entry names the area and the record, the action, who acted and when,
 * the reason if one was given, and the changes as "Field: before → after"; an empty value reads as a dash, and a field recorded
 * without its value (an identity number) reads as set on the record's creation and as changed otherwise (IFALink-kap).
 */
const props = defineProps<{ brokerId: string }>()

const list = useKeysetList<BrokerHistoryEntry>((cursor, signal) => listBrokerHistory(props.brokerId, cursor, signal), [() => props.brokerId], { refusal: 'inline' })

function heading(entry: BrokerHistoryEntry): string {
  return entry.recordLabel === null ? entry.area : `${entry.area}: ${entry.recordLabel}`
}

function actor(entry: BrokerHistoryEntry): string {
  if (entry.actorName !== null) {
    return entry.actorName
  }
  if (entry.isCrossTenant) {
    return 'Platform support'
  }
  return entry.actorUserId === null ? 'System' : 'Another user'
}

function shown(value: string | null): string {
  return value === null || value === '' ? '–' : value
}

function change(item: BrokerHistoryChange, entry: BrokerHistoryEntry): string {
  if (item.redacted) {
    return entry.action === 'Created' ? 'set' : 'changed'
  }
  return `${shown(item.before)} → ${shown(item.after)}`
}
</script>

<template>
  <section aria-labelledby="broker-history-title">
    <h2
      id="broker-history-title"
      class="panel-title"
    >
      History
    </h2>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.title"
      :error-status="list.error.value?.status"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      empty-message="Nothing has been recorded for this broker yet."
      @retry="list.reload"
    >
      <ol class="history">
        <li
          v-for="entry in list.items.value"
          :key="entry.id"
          class="history__entry"
        >
          <p class="history__title">
            <strong>{{ heading(entry) }}</strong>
            <span class="history__action">{{ entry.actionLabel }}</span>
            <span>by {{ actor(entry) }}</span>
            <time :datetime="entry.occurredAt">{{ formatAuditTime(entry.occurredAt) }}</time>
          </p>
          <p
            v-if="entry.reason !== null"
            class="history__reason"
          >
            Reason: {{ entry.reason }}
          </p>
          <ul
            v-if="entry.changes.length > 0"
            class="history__changes"
            :aria-label="`Changes: ${heading(entry)}, ${entry.actionLabel}`"
          >
            <li
              v-for="item in entry.changes"
              :key="item.field"
            >
              <span class="history__field">{{ item.field }}:</span> {{ change(item, entry) }}
            </li>
          </ul>
        </li>
      </ol>
      <p
        v-if="list.moreError.value !== null"
        role="alert"
      >
        {{ list.moreError.value.title }}
      </p>
      <button
        v-if="list.hasMore.value"
        type="button"
        class="button"
        :disabled="list.loadingMore.value"
        @click="list.loadMore"
      >
        Load more
      </button>
    </ViewState>
  </section>
</template>

<style scoped>
.panel-title {
  margin: 0 0 0.75rem;
  font-size: 1.125rem;
}

.history {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.history__entry {
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.history__entry p {
  margin: 0;
  overflow-wrap: anywhere;
}

.history__title {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.history__title strong,
.history__action {
  color: var(--text-primary);
}

.history__action {
  font-weight: 600;
}

.history__entry .history__reason {
  margin-top: 0.25rem;
}

.history__changes {
  margin: 0.5rem 0 0;
  padding-left: 1.25rem;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

.history__field {
  font-weight: 600;
}
</style>

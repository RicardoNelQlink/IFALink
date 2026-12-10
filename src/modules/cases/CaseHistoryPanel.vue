<script setup lang="ts">
import ViewState from '../../components/ViewState.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatAuditTime } from '../admin/format'
import { diffValues } from '../admin/config/audit'
import { listHistory, type HistoryEntry, type Page } from './caseDetailApi'

/**
 * The History tab (E04-R09): the audit events of the case and of its tasks, newest first, each with who acted,
 * when, the reason if one was given, and the field changes (before and after) the event records. Comments and
 * assignment rows (assigned, reassigned, claimed, released, with their reasons) are among the events and are
 * labelled in plain words.
 */
const props = withDefaults(
  defineProps<{
    caseId?: string
    /** Changes when the case does, so a new action shows at once. */
    refresh?: number
    /** Reads a page of another record's trail (the policy view's Audit trail tab); the case's own history when omitted. */
    load?: (cursor: string | null, signal: AbortSignal) => Promise<Page<HistoryEntry>>
    panelTitle?: string
    emptyMessage?: string
  }>(),
  { caseId: undefined, refresh: 0, load: undefined, panelTitle: 'History', emptyMessage: 'Nothing has been recorded for this case yet.' },
)

const list = useKeysetList<HistoryEntry>(
  (cursor, signal) => (props.load === undefined ? listHistory(props.caseId ?? '', cursor, signal) : props.load(cursor, signal)),
  [() => props.refresh],
  { refusal: 'inline', keepOnWatch: true },
)

const ENTITY_LABELS: Readonly<Record<string, string>> = { CaseRecord: 'case', TaskRecord: 'task', Policy: 'policy', Broker: 'broker', BrokerConsent: 'consent' }
const KIND_LABELS = { added: 'Added', removed: 'Removed', changed: 'Changed', same: 'Unchanged' } as const

const COMMENT_LABELS: Readonly<Record<string, string>> = { Created: 'Comment added', Updated: 'Comment changed', Deleted: 'Comment removed' }
const ASSIGNMENT_ACTIONS: Readonly<Record<string, string>> = { Assigned: 'Assigned', Reassigned: 'Reassigned', Claimed: 'Claimed', Released: 'Released' }

/** What an assignment row recorded, read from the values the event holds; a row created by the event says which. */
function assignmentLabel(entry: HistoryEntry): string {
  try {
    const values: unknown = JSON.parse(entry.afterValues ?? entry.beforeValues ?? 'null')
    if (typeof values === 'object' && values !== null) {
      const recorded = (values as Record<string, unknown>)['Action'] ?? (values as Record<string, unknown>)['action']
      const label = typeof recorded === 'string' ? ASSIGNMENT_ACTIONS[recorded] : undefined
      if (label !== undefined) {
        return label
      }
    }
  } catch {
    // The values are not readable: the plain label below is used.
  }
  return 'Assignment recorded'
}

function heading(entry: HistoryEntry): string {
  if (entry.entityType === 'CaseComment') {
    return COMMENT_LABELS[entry.action] ?? 'Comment changed'
  }
  if (entry.entityType === 'CaseAssignment') {
    return assignmentLabel(entry)
  }
  return `${entry.action} ${ENTITY_LABELS[entry.entityType] ?? entry.entityType}`
}

function actor(entry: HistoryEntry): string {
  return entry.actorName ?? (entry.actorUserId === null ? 'System' : 'Another user')
}

function changes(entry: HistoryEntry) {
  return diffValues(entry.beforeValues, entry.afterValues)?.filter((row) => row.kind !== 'same') ?? null
}
</script>

<template>
  <section aria-labelledby="case-history-title">
    <h2
      id="case-history-title"
      class="panel-title"
    >
      {{ panelTitle }}
    </h2>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.title"
      :error-status="list.error.value?.status"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      :empty-message="emptyMessage"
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
            <span>by {{ actor(entry) }}</span>
            <time :datetime="entry.occurredAt">{{ formatAuditTime(entry.occurredAt) }}</time>
          </p>
          <p v-if="entry.reason !== null">
            Reason: {{ entry.reason }}
          </p>
          <div
            v-if="changes(entry) !== null && (changes(entry)?.length ?? 0) > 0"
            class="history__changes"
            tabindex="0"
            role="region"
            :aria-label="`Changes made by ${heading(entry)}`"
          >
            <table>
              <caption class="sr-only">
                Changed fields
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    Field
                  </th>
                  <th scope="col">
                    Change
                  </th>
                  <th scope="col">
                    Before
                  </th>
                  <th scope="col">
                    After
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in changes(entry)"
                  :key="row.field"
                >
                  <th scope="row">
                    {{ row.field }}
                  </th>
                  <td>{{ KIND_LABELS[row.kind] }}</td>
                  <td>{{ row.before === '' ? '–' : row.before }}</td>
                  <td>{{ row.after === '' ? '–' : row.after }}</td>
                </tr>
              </tbody>
            </table>
          </div>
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

.history__title strong {
  color: var(--text-primary);
}

.history__changes {
  max-width: 100%;
  margin-top: 0.5rem;
  overflow-x: auto;
}

.history__changes table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}

.history__changes th,
.history__changes td {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  vertical-align: top;
  overflow-wrap: anywhere;
}
</style>

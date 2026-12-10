<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import ViewState from '../../components/ViewState.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { diffValues } from '../admin/config/audit'
import { formatAuditTime } from '../admin/format'
import { listTaskHistory, type TaskHistoryEntry } from './tasksApi'

/**
 * The history of one task (E05-R16) in a dialog, opened from its row in a task list: its audit events, newest
 * first, with who acted, when, the reason if one was given and the field changes. Read page by page.
 */
const props = defineProps<{
  taskId: string
  taskNumber: string
}>()

const emit = defineEmits<{ close: [] }>()

const id = useId()
const dialog = ref<HTMLDialogElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

const list = useKeysetList<TaskHistoryEntry>((cursor, signal) => listTaskHistory(props.taskId, cursor, signal), [], { refusal: 'inline' })

const KIND_LABELS = { added: 'Added', removed: 'Removed', changed: 'Changed', same: 'Unchanged' } as const

function actor(entry: TaskHistoryEntry): string {
  if (entry.actorName !== null) {
    return entry.actorName
  }
  return entry.isCrossTenant ? 'Platform support' : entry.actorUserId === null ? 'System' : 'Another user'
}

function changes(entry: TaskHistoryEntry) {
  return diffValues(entry.beforeValues, entry.afterValues)?.filter((row) => row.kind !== 'same') ?? null
}

/** Escape: the dialog stays open until the parent removes it. */
function onCancel(event: Event): void {
  event.preventDefault()
  emit('close')
}

onMounted(() => {
  dialog.value?.showModal()
  void nextTick(() => closeButton.value?.focus())
})

onBeforeUnmount(() => {
  dialog.value?.close()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="dialog"
    :aria-labelledby="`${id}-title`"
    @cancel="onCancel"
  >
    <h2
      :id="`${id}-title`"
      class="dialog__title"
    >
      History of task {{ taskNumber }}
    </h2>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.status === 404 ? 'This task no longer exists or is outside your scope.' : list.error.value?.title"
      :error-status="list.error.value?.status"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      empty-message="Nothing has been recorded for this task yet."
      @retry="list.reload"
    >
      <ol class="history">
        <li
          v-for="entry in list.items.value"
          :key="entry.id"
          class="history__entry"
        >
          <p class="history__title">
            <strong>{{ entry.action }}</strong>
            <span>by {{ actor(entry) }}</span>
            <time :datetime="entry.occurredAt">{{ formatAuditTime(entry.occurredAt) }}</time>
          </p>
          <p v-if="entry.reason !== null">
            Reason: {{ entry.reason }}
          </p>
          <div
            v-if="(changes(entry)?.length ?? 0) > 0"
            class="history__changes"
            tabindex="0"
            role="region"
            :aria-label="`Changes made by ${entry.action}`"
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
    <div class="button-row dialog__actions">
      <button
        ref="closeButton"
        type="button"
        class="button"
        @click="emit('close')"
      >
        Close
      </button>
    </div>
  </dialog>
</template>

<style scoped>
dialog:modal {
  overscroll-behavior: contain;
}

dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background: color-mix(in srgb, var(--bg-app) 70%, transparent);
}

.dialog[open] {
  display: flex;
  flex-direction: column;
}

.dialog {
  width: min(100% - 2rem, 44rem);
  max-height: 90vh;
  padding: 1.5rem;
  overflow-y: auto;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  color: var(--text-primary);
}

.dialog__title {
  margin: 0 0 1rem;
  font-size: 1.125rem;
}

.dialog__actions {
  margin-top: 1rem;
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

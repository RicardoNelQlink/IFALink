<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import ViewState from '../../components/ViewState.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatAuditTime, formatDay } from '../admin/format'
import { listTaskSlaOverrides, type TaskSlaOverrideEntry } from './tasksApi'

/**
 * The SLA override history of one task (E05-R16) in a dialog: its due-date overrides and SLA restarts, newest
 * first, with the due dates before and after, the reason, who acted and when. Read page by page.
 */
const props = defineProps<{
  taskId: string
  taskTitle: string
}>()

const emit = defineEmits<{ close: [] }>()

const id = useId()
const dialog = ref<HTMLDialogElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)

const list = useKeysetList<TaskSlaOverrideEntry>((cursor, signal) => listTaskSlaOverrides(props.taskId, cursor, signal), [], { refusal: 'inline' })

function actor(entry: TaskSlaOverrideEntry): string {
  return entry.actionedByName ?? 'Another user'
}

function day(value: string | null): string {
  return value === null ? '–' : formatDay(value)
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
      SLA history of {{ taskTitle }}
    </h2>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.status === 404 ? 'This task no longer exists or is outside your scope.' : list.error.value?.title"
      :error-status="list.error.value?.status"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      empty-message="The due date of this task has not been overridden and its SLA has not been restarted."
      @retry="list.reload"
    >
      <ol class="history">
        <li
          v-for="entry in list.items.value"
          :key="entry.id"
          class="history__entry"
        >
          <p class="history__title">
            <strong>{{ entry.overrideType === 'RestartSla' ? 'SLA restarted' : 'Due date overridden' }}</strong>
            <span>by {{ actor(entry) }}</span>
            <time :datetime="entry.actionedAt">{{ formatAuditTime(entry.actionedAt) }}</time>
          </p>
          <p>Due date: {{ day(entry.previousDueDate) }} to {{ day(entry.newDueDate) }}</p>
          <p>Reason: {{ entry.reason }}</p>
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
  width: min(100% - 2rem, 40rem);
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
</style>

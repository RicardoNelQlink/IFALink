<script setup lang="ts">
import { ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import AssigneePicker from '../cases/AssigneePicker.vue'
import type { AssigneeTarget } from '../cases/casesApi'
import { fetchTaskAssigneeCandidates } from './tasksApi'

/**
 * Chooses who the selected tasks move to (E05-R19). The choice is offered from the candidates of the first selected task
 * (`GET /api/tasks/{id}/assignee-candidates`), users only (no task moves to a queue, BRS v1.7); the API checks every task again
 * (`task.manage`, or the case's assignee), and a task the choice does not suit is reported in the result, as it always was. A candidates read the
 * API refuses shows in the picker with a retry, never as the not-permitted view.
 */
export interface BulkReassignChoice {
  assigneeUserId: string
}

const props = defineProps<{
  /** The task the candidates are read for: the first of the selected tasks. */
  taskId: string
  count: number
  busy: boolean
  errorMessage?: string
  debounceMs?: number
}>()

const emit = defineEmits<{ confirm: [choice: BulkReassignChoice]; cancel: [] }>()

const target = ref<AssigneeTarget | null>(null)

function load(query: { search: string; cursor: string | null }, signal: AbortSignal) {
  return fetchTaskAssigneeCandidates(props.taskId, query, signal)
}

function confirm(): void {
  const chosen = target.value
  if (chosen === null) {
    return
  }
  emit('confirm', { assigneeUserId: chosen.id })
}
</script>

<template>
  <ConfirmDialog
    title="Reassign tasks"
    :message="`Choose who holds the ${String(count)} selected ${count === 1 ? 'task' : 'tasks'} from now on. Each change is recorded; a task you may not move is reported and left as it is.`"
    confirm-label="Reassign"
    :busy="busy"
    :confirm-disabled="target === null"
    :confirm-disabled-reason="'Choose who the tasks are reassigned to.'"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <AssigneePicker
      v-model="target"
      label="Reassign to"
      :load="load"
      :debounce-ms="debounceMs"
    />
  </ConfirmDialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import CheckboxInput from '../../components/CheckboxInput.vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import AssigneePicker from './AssigneePicker.vue'
import { fetchReassignmentCandidates, type AssigneeTarget } from './casesApi'

/**
 * Reassigns a case (`case.reassign`, E04-R10) to a user chosen from the candidates the API lists for this case (never
 * a queue: BRS v1.7, Q LINK 28 November 2026), with the required reason and the choice, ticked by default, to move the open tasks the previous
 * holder holds.
 */
export interface ReassignChoice {
  assigneeUserId: string
  reason: string
  alsoReassignOpenTasks: boolean
}

const props = defineProps<{
  caseId: string
  busy: boolean
  errorMessage?: string
  debounceMs?: number
}>()

const emit = defineEmits<{ confirm: [choice: ReassignChoice]; cancel: [] }>()

const target = ref<AssigneeTarget | null>(null)
const alsoTasks = ref(true)

const incomplete = computed(() => target.value === null)

function load(query: { search: string; cursor: string | null }, signal: AbortSignal) {
  return fetchReassignmentCandidates(props.caseId, query, signal)
}

function confirm(reason: string | undefined): void {
  const chosen = target.value
  if (chosen === null) {
    return
  }
  const text = reason ?? ''
  emit('confirm', {
    assigneeUserId: chosen.id,
    reason: text,
    alsoReassignOpenTasks: alsoTasks.value,
  })
}
</script>

<template>
  <ConfirmDialog
    title="Reassign case"
    message="Choose who holds the case from now on. The previous holder, the new holder, your name and the time are recorded."
    confirm-label="Reassign"
    require-reason
    reason-label="Reason for reassigning"
    :busy="busy"
    :confirm-disabled="incomplete"
    :confirm-disabled-reason="'Choose who the case is reassigned to.'"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <div class="reassign">
      <AssigneePicker
        v-model="target"
        label="Reassign to"
        :load="load"
        :debounce-ms="debounceMs"
      />
      <CheckboxInput
        v-model="alsoTasks"
        label="Also reassign open tasks held by the previous assignee"
      />
    </div>
  </ConfirmDialog>
</template>

<style scoped>
.reassign {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
</style>

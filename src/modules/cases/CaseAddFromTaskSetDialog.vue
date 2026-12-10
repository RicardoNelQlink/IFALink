<script setup lang="ts">
import { computed, ref } from 'vue'
import CheckboxInput from '../../components/CheckboxInput.vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import ViewState from '../../components/ViewState.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { getCaseTaskSet, type CaseTaskSet, type TaskSetTemplate } from './caseDetailApi'

/**
 * Adds optional tasks of the case's task set to the case (client ruling 4 of 25 November 2026; new frame "Add tasks from the
 * task set"): the optional templates of the set the case resolves to (its provider and case type), each with its SLA, that are
 * not on the case yet. A template already on the case is not offered again. The tasks are held by the case's holder and take
 * their template's SLA, which starts when each task moves to In Progress. The set is read when the dialog opens, with its
 * loading, error, empty and data states; the API decides who may add (the case's assignee or `task.manage`) and checks the
 * choice again.
 */
const props = withDefaults(
  defineProps<{
    caseId: string
    /** The case's number, for the dialog title. */
    caseNumber?: string
    busy: boolean
    errorMessage?: string
    fieldErrors?: Readonly<Record<string, readonly string[]>>
  }>(),
  { caseNumber: undefined, errorMessage: undefined, fieldErrors: () => ({}) },
)

const emit = defineEmits<{ confirm: [taskTemplateIds: string[]]; cancel: [] }>()

const query = useApiQuery<CaseTaskSet>((signal) => getCaseTaskSet(props.caseId, signal), {
  refusal: 'inline',
  isEmpty: (set) => set.offered.length === 0,
})

const chosen = ref<string[]>([])

const emptyMessage = computed(() => {
  const set = query.data.value
  if (set === null || set.taskTemplateSetId === null) {
    return 'No task set applies to this case, so it has no optional tasks to add.'
  }
  return set.optionalOnCase === 0 ? 'The task set of this case has no optional tasks.' : 'Every optional task of the task set is on the case already.'
})

const intro = computed(() => {
  const name = query.data.value?.taskTemplateSetName
  return name === null || name === undefined
    ? 'Choose the optional tasks of the case\'s task set to add. Each is assigned to the case\'s assignee.'
    : `Choose the optional tasks of ${name} to add. Each is assigned to the case's assignee.`
})

function isChosen(template: TaskSetTemplate): boolean {
  return chosen.value.includes(template.taskTemplateId)
}

function toggle(template: TaskSetTemplate, value: boolean): void {
  chosen.value = value ? [...chosen.value, template.taskTemplateId] : chosen.value.filter((id) => id !== template.taskTemplateId)
}

function slaText(template: TaskSetTemplate): string {
  if (template.slaBusinessDays === null) {
    return 'No SLA'
  }
  return `SLA ${String(template.slaBusinessDays)} business ${template.slaBusinessDays === 1 ? 'day' : 'days'}, from when the task starts`
}

const selectionErrors = computed(() => props.fieldErrors['taskTemplateIds'] ?? [])

function confirm(): void {
  const set = query.data.value
  if (set === null) {
    return
  }
  // In the set's order, as the tasks will be listed on the case.
  emit('confirm', set.offered.filter((template) => chosen.value.includes(template.taskTemplateId)).map((template) => template.taskTemplateId))
}
</script>

<template>
  <ConfirmDialog
    :title="caseNumber === undefined ? 'Add tasks from the task set' : `Add tasks from the task set to ${caseNumber}`"
    :message="intro"
    confirm-label="Add tasks"
    :busy="busy"
    :confirm-disabled="chosen.length === 0 || query.state.value !== 'data'"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <div class="task-set">
      <ViewState
        :state="query.state.value"
        :error-message="query.error.value?.title"
        :correlation-id="query.error.value?.correlationId ?? undefined"
        :empty-message="emptyMessage"
        @retry="query.reload()"
      >
        <fieldset class="task-set__options">
          <legend class="sr-only">
            Optional tasks
          </legend>
          <div
            v-for="template in query.data.value?.offered ?? []"
            :key="template.taskTemplateId"
            class="task-set__option"
          >
            <CheckboxInput
              :model-value="isChosen(template)"
              :label="template.title"
              :hint="template.description === null ? slaText(template) : `${template.description} ${slaText(template)}.`"
              @update:model-value="toggle(template, $event)"
            />
          </div>
        </fieldset>
        <p
          v-if="selectionErrors.length > 0"
          class="task-set__error"
          role="alert"
        >
          {{ selectionErrors.join(' ') }}
        </p>
        <p
          v-if="(query.data.value?.optionalOnCase ?? 0) > 0"
          class="task-set__muted"
        >
          {{ query.data.value?.optionalOnCase }} optional {{ query.data.value?.optionalOnCase === 1 ? 'task is' : 'tasks are' }} on the case already and
          {{ query.data.value?.optionalOnCase === 1 ? 'is' : 'are' }} not offered again.
        </p>
      </ViewState>
    </div>
  </ConfirmDialog>
</template>

<style scoped>
.task-set {
  margin-bottom: 0.75rem;
}

.task-set__options {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.task-set__option {
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  background: var(--bg-surface);
}

.task-set__muted {
  margin: 0.75rem 0 0;
  color: var(--text-secondary);
}

.task-set__error {
  margin: 0.75rem 0 0;
  color: var(--status-danger);
}
</style>

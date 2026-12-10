<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import FormField from '../../components/FormField.vue'
import TextInput from '../../components/TextInput.vue'

/**
 * Adds an ad hoc "Other" task to the case (E05-R05): a required title and an optional description. The task is held by
 * the case's assignee and takes the tenant's ad hoc SLA, which the API decides. The field errors of a refused request
 * (`title`, `description`) show beside their fields.
 */
const props = withDefaults(
  defineProps<{
    busy: boolean
    /** The case's number, for the dialog title (frame 39). */
    caseNumber?: string
    errorMessage?: string
    fieldErrors?: Readonly<Record<string, readonly string[]>>
  }>(),
  { caseNumber: undefined, errorMessage: undefined, fieldErrors: () => ({}) },
)

const emit = defineEmits<{ confirm: [title: string, description: string | null]; cancel: [] }>()

const TITLE_MAX = 150
const DESCRIPTION_MAX = 4000

const title = ref('')
const description = ref('')

const incomplete = computed(() => title.value.trim() === '')
const titleErrors = computed(() => props.fieldErrors['title'] ?? [])
const descriptionErrors = computed(() => props.fieldErrors['description'] ?? [])

function confirm(): void {
  const text = description.value.trim()
  emit('confirm', title.value.trim(), text === '' ? null : text)
}
</script>

<template>
  <ConfirmDialog
    :title="caseNumber === undefined ? 'Add task' : `Add a task to ${caseNumber}`"
    message="Add an Other task: a one-off task you describe."
    confirm-label="Add task"
    :busy="busy"
    :confirm-disabled="incomplete"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <div class="add-task">
      <TextInput
        v-model="title"
        label="Title"
        required
        :maxlength="TITLE_MAX"
        :errors="titleErrors"
      />
      <FormField
        v-slot="{ id, describedby, invalid }"
        label="Description"
        :errors="descriptionErrors"
      >
        <textarea
          :id="id"
          v-model="description"
          class="form-control"
          rows="4"
          :maxlength="DESCRIPTION_MAX"
          :aria-describedby="describedby"
          :aria-invalid="invalid ? 'true' : undefined"
        />
      </FormField>
      <dl class="add-task__facts">
        <div>
          <dt>Assignee</dt>
          <dd>The case's assignee</dd>
        </div>
        <div>
          <dt>SLA</dt>
          <dd>The ad hoc default SLA (5 business days unless your organisation has changed it), starting when the task moves to In Progress.</dd>
        </div>
      </dl>
    </div>
  </ConfirmDialog>
</template>

<style scoped>
.add-task {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
.add-task__facts {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.add-task__facts div {
  display: grid;
  gap: 0.75rem;
  grid-template-columns: 6rem minmax(0, 1fr);
}

.add-task__facts dt {
  color: var(--text-secondary);
}

.add-task__facts dd {
  margin: 0;
}
</style>

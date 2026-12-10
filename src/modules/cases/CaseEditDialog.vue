<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import FormField from '../../components/FormField.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { TITLE_MAX_LENGTH } from './caseCreateApi'
import { asPriority, PRIORITY_OPTIONS, type CasePriority } from './caseDetailApi'

/**
 * Edits the title, description and priority of an open case (`case.update`, E04-R06, BA ruling 18 of 11 November 2026). The
 * title is required; the field errors of a refused request (`title`, `description`, `priority`) show beside their fields.
 * While the form differs from the case as it was opened, leaving the page asks first (the unsaved changes guard), and Save
 * stays disabled until something has changed.
 */
export interface CaseEditChoice {
  title: string
  description: string | null
  priority: CasePriority
}

const props = withDefaults(
  defineProps<{
    caseNumber: string
    title: string
    description: string | null
    priority: string
    busy: boolean
    errorMessage?: string
    fieldErrors?: Readonly<Record<string, readonly string[]>>
    /** The case was changed by someone else: the typed values are kept, and the latest details can be read. */
    stale?: boolean
  }>(),
  { errorMessage: undefined, fieldErrors: () => ({}), stale: false },
)

const emit = defineEmits<{ confirm: [choice: CaseEditChoice]; cancel: []; reload: [] }>()

const titleText = ref(props.title)
const descriptionText = ref(props.description ?? '')
const priorityValue = ref<string>(props.priority)

const changed = computed(
  () => titleText.value.trim() !== props.title || descriptionText.value.trim() !== (props.description ?? '') || priorityValue.value !== props.priority,
)
useUnsavedChanges(() => changed.value && !props.busy)

const incomplete = computed(() => titleText.value.trim() === '' || !changed.value)
const titleErrors = computed(() => props.fieldErrors['title'] ?? [])
const descriptionErrors = computed(() => props.fieldErrors['description'] ?? [])
const priorityErrors = computed(() => props.fieldErrors['priority'] ?? [])

function confirm(): void {
  const text = descriptionText.value.trim()
  emit('confirm', { title: titleText.value.trim(), description: text === '' ? null : text, priority: asPriority(priorityValue.value) })
}
</script>

<template>
  <ConfirmDialog
    :title="`Edit ${caseNumber}`"
    message="Change the title, description or priority of the case. The change is recorded in the case history."
    confirm-label="Save changes"
    :busy="busy"
    :confirm-disabled="incomplete"
    :confirm-disabled-reason="titleText.trim() === '' ? 'Enter the title.' : 'Change a detail to save it.'"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <div class="edit-case">
      <p
        v-if="stale"
        class="edit-case__stale"
      >
        <button
          type="button"
          class="button"
          :disabled="busy"
          @click="emit('reload')"
        >
          Reload latest details
        </button>
        Your changes are kept in the form.
      </p>
      <TextInput
        v-model="titleText"
        label="Case title"
        required
        :maxlength="TITLE_MAX_LENGTH"
        :errors="titleErrors"
      />
      <SelectInput
        v-model="priorityValue"
        label="Priority"
        required
        :options="PRIORITY_OPTIONS"
        :errors="priorityErrors"
      />
      <FormField
        v-slot="{ id, describedby, invalid }"
        label="Description"
        :errors="descriptionErrors"
      >
        <textarea
          :id="id"
          v-model="descriptionText"
          class="form-control"
          rows="4"
          :aria-describedby="describedby"
          :aria-invalid="invalid ? 'true' : undefined"
        />
      </FormField>
    </div>
  </ConfirmDialog>
</template>

<style scoped>
.edit-case__stale {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  margin: 0;
}

.edit-case {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
</style>

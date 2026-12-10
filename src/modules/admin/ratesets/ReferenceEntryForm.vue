<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { FieldErrors } from '../../../api/client'
import CheckboxInput from '../../../components/CheckboxInput.vue'
import FormErrorSummary from '../../../components/FormErrorSummary.vue'
import SelectInput from '../../../components/SelectInput.vue'
import TextInput from '../../../components/TextInput.vue'
import { asApiError } from '../../../composables/useApiQuery'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { failureText } from '../config/common'
import { createEntry, updateEntry } from './referenceApi'
import { cloneDraft, draftOf, sameDraft, toBody, validateDraft, type FieldDef, type ReferenceEntry, type TableDef } from './referenceTables'

/**
 * The form to add an entry to a table of a draft rate set version, or to change one. The API's rules are evaluated as the user
 * saves, for immediate feedback; its own refusals, a stale version included, are shown against the field they name. The values
 * that policies and products refer to are fixed when the entry is created.
 */
const props = defineProps<{ rateSetId: string; def: TableDef; entry: ReferenceEntry | null }>()
const emit = defineEmits<{ saved: [created: boolean]; cancel: []; stale: [] }>()

const creating = computed(() => props.entry === null)
const initial = draftOf(props.def, props.entry)
const draft = ref(cloneDraft(initial))
const errors = ref<FieldErrors>({})
/** A refusal that names no field (with the API's conflicts, where it lists them); field errors go to the error summary. */
const summary = ref<string | null>(null)
const showProblems = ref(false)
const problems = ref<InstanceType<typeof FormErrorSummary> | null>(null)
const conflicts = ref<string[]>([])
const busy = ref(false)

useUnsavedChanges(() => !sameDraft(draft.value, initial))

const heading = computed(() => `${creating.value ? 'Add' : 'Edit'} ${props.def.singular}`)

function textOf(key: string): string {
  const value = draft.value.values[key]
  return typeof value === 'string' ? value : ''
}

function setText(key: string, value: string): void {
  draft.value = { ...draft.value, values: { ...draft.value.values, [key]: value } }
}

function flag(key: string): boolean {
  return draft.value.values[key] === true
}

function setFlag(key: string, value: boolean): void {
  draft.value = { ...draft.value, values: { ...draft.value.values, [key]: value } }
}

function disabled(field: FieldDef): boolean {
  return field.fixed === true && !creating.value
}

function conflictsOf(problem: Readonly<Record<string, unknown>>): string[] {
  const value = problem['conflicts']
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/** Shows the error summary and moves focus to it, once it is on the page. */
async function listProblems(): Promise<void> {
  showProblems.value = true
  await nextTick()
  await problems.value?.focus()
}

async function save(): Promise<void> {
  summary.value = null
  showProblems.value = false
  conflicts.value = []
  const found = validateDraft(props.def, draft.value, creating.value)
  errors.value = found
  if (Object.keys(found).length > 0) {
    await listProblems()
    return
  }
  busy.value = true
  try {
    const body = toBody(props.def, draft.value, props.entry)
    await (props.entry === null ? createEntry(props.rateSetId, props.def.key, body) : updateEntry(props.rateSetId, props.def.key, props.entry.id, body))
    emit('saved', props.entry === null)
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    conflicts.value = conflictsOf(error.problem)
    const byField = error.status === 400 && Object.keys(error.fieldErrors).length > 0
    summary.value = byField ? null : failureText(error, props.def.singular)
    if (error.status === 409 && error.code === 'concurrency.stale') {
      emit('stale')
    }
  } finally {
    busy.value = false
  }
  if (Object.keys(errors.value).length > 0 && summary.value === null) {
    await listProblems()
  }
}
</script>

<template>
  <form
    class="entry-form stack"
    novalidate
    :aria-label="heading"
    @submit.prevent="save"
  >
    <h3 class="entry-form__title">
      {{ heading }}
    </h3>
    <FormErrorSummary
      v-if="showProblems"
      ref="problems"
      :errors="errors"
      @dismiss="showProblems = false"
    />
    <div
      v-if="summary !== null"
      class="entry-form__summary"
      role="alert"
    >
      <p>{{ summary }}</p>
      <ul v-if="conflicts.length > 0">
        <li
          v-for="item in conflicts"
          :key="item"
        >
          {{ item }}
        </li>
      </ul>
    </div>
    <div class="form-grid">
      <template
        v-for="field in def.fields"
        :key="field.key"
      >
        <SelectInput
          v-if="field.kind === 'select'"
          :model-value="textOf(field.key)"
          :label="field.label"
          :options="field.options ?? []"
          :hint="field.hint"
          :required="field.required === true"
          :name="field.key"
          :errors="errors[field.key] ?? []"
          @update:model-value="setText(field.key, $event)"
        />
        <CheckboxInput
          v-else-if="field.kind === 'boolean'"
          :model-value="flag(field.key)"
          :label="field.label"
          :hint="field.hint"
          :name="field.key"
          :errors="errors[field.key] ?? []"
          @update:model-value="setFlag(field.key, $event)"
        />
        <TextInput
          v-else
          :model-value="textOf(field.key)"
          :label="field.label"
          :type="field.kind === 'date' ? 'date' : 'text'"
          :hint="field.fixed === true && !creating ? 'Fixed when the entry was added; deactivate it and add another to change it.' : field.hint"
          :required="field.required === true"
          :maxlength="field.maxLength"
          :disabled="disabled(field)"
          :name="field.key"
          :errors="errors[field.key] ?? []"
          @update:model-value="setText(field.key, $event)"
        />
      </template>
    </div>
    <div class="entry-form__actions">
      <button
        type="submit"
        class="button button--primary"
        :disabled="busy"
      >
        {{ busy ? 'Saving' : creating ? `Add ${def.singular}` : 'Save changes' }}
      </button>
      <button
        type="button"
        class="button"
        :disabled="busy"
        @click="emit('cancel')"
      >
        Cancel
      </button>
    </div>
  </form>
</template>

<style scoped>
.entry-form {
  padding: 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.entry-form__title {
  margin: 0;
  font-size: 1.125rem;
}

.entry-form__summary {
  margin: 0;
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-danger);
  border-radius: var(--radius-control);
  background: var(--status-danger-soft);
  color: var(--text-primary);
}

.entry-form__summary p {
  margin: 0;
}

.entry-form__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
</style>

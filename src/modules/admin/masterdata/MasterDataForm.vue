<script setup lang="ts">
import type { FieldErrors } from '../../../api/client'
import CheckboxInput from '../../../components/CheckboxInput.vue'
import FormField from '../../../components/FormField.vue'
import LookupSelect from '../../../components/LookupSelect.vue'
import SelectInput, { type SelectOption } from '../../../components/SelectInput.vue'
import TextInput from '../../../components/TextInput.vue'
import { isShown, type Draft, type DraftValue } from './form'
import type { FieldDefinition, KindConfig } from './types'

/**
 * The fields of one master data kind, grouped in cards and drawn from its configuration. The
 * form holds no state of its own: the draft is the parent's, and every change goes up as a new
 * draft. The messages the API returns for a field show beside it.
 */
const props = withDefaults(
  defineProps<{
    kind: KindConfig
    draft: Draft
    errors?: FieldErrors
    disabled?: boolean
  }>(),
  { errors: () => ({}), disabled: false },
)

const emit = defineEmits<{ 'update:draft': [draft: Draft] }>()

function fieldsOf(keys: readonly string[]): FieldDefinition[] {
  return keys.flatMap((key) => {
    const field = props.kind.fields.find((candidate) => candidate.key === key)
    return field !== undefined && isShown(field, props.draft) ? [field] : []
  })
}

function text(key: string): string {
  const value = props.draft[key]
  return typeof value === 'string' ? value : ''
}

function flag(key: string): boolean {
  return props.draft[key] === true
}

function set(key: string, value: DraftValue): void {
  emit('update:draft', { ...props.draft, [key]: value })
}

function errorsFor(key: string): string[] {
  return props.errors[key] ?? []
}

function choices(field: FieldDefinition): SelectOption[] {
  return [{ value: '', label: field.required === true ? 'Select' : 'Not set' }, ...(field.options ?? [])]
}
</script>

<template>
  <section
    v-for="(group, index) in kind.groups"
    :key="group.title"
    class="card"
    :aria-labelledby="`group-${String(index)}`"
  >
    <h2 :id="`group-${String(index)}`">
      {{ group.title }}
    </h2>
    <div class="form-grid">
      <template
        v-for="field in fieldsOf(group.keys)"
        :key="field.key"
      >
        <SelectInput
          v-if="field.type === 'select'"
          :model-value="text(field.key)"
          :label="field.label"
          :options="choices(field)"
          :hint="field.hint"
          :required="field.required === true"
          :disabled="disabled"
          :name="field.key"
          :errors="errorsFor(field.key)"
          @update:model-value="set(field.key, $event)"
        />
        <LookupSelect
          v-else-if="field.type === 'lookup' && field.list !== undefined"
          :model-value="text(field.key)"
          :list="field.list"
          :role-type="field.roleType"
          :label="field.label"
          :hint="field.hint ?? (field.required === true ? 'Required.' : undefined)"
          :disabled="disabled || field.readonly === true"
          :name="field.key"
          :errors="errorsFor(field.key)"
          @update:model-value="set(field.key, $event)"
        />
        <CheckboxInput
          v-else-if="field.type === 'checkbox'"
          :model-value="flag(field.key)"
          :label="field.label"
          :hint="field.hint"
          :disabled="disabled"
          :name="field.key"
          :errors="errorsFor(field.key)"
          @update:model-value="set(field.key, $event)"
        />
        <FormField
          v-else-if="field.type === 'date'"
          v-slot="{ id, describedby, invalid }"
          :label="field.label"
          :hint="field.hint"
          :name="field.key"
          :errors="errorsFor(field.key)"
          :required="field.required === true"
        >
          <input
            :id="id"
            class="form-control"
            type="date"
            :value="text(field.key)"
            :disabled="disabled"
            :required="field.required === true"
            :aria-describedby="describedby"
            :aria-invalid="invalid ? 'true' : undefined"
            @input="set(field.key, ($event.target as HTMLInputElement).value)"
          >
        </FormField>
        <FormField
          v-else-if="field.type === 'number'"
          v-slot="{ id, describedby, invalid }"
          :label="field.label"
          :hint="field.hint"
          :name="field.key"
          :errors="errorsFor(field.key)"
          :required="field.required === true"
        >
          <input
            :id="id"
            class="form-control"
            type="number"
            :step="field.step ?? '1'"
            :inputmode="field.step === undefined ? 'numeric' : 'decimal'"
            :value="text(field.key)"
            :disabled="disabled"
            :required="field.required === true"
            :aria-describedby="describedby"
            :aria-invalid="invalid ? 'true' : undefined"
            @input="set(field.key, ($event.target as HTMLInputElement).value)"
          >
        </FormField>
        <TextInput
          v-else
          :model-value="text(field.key)"
          :label="field.label"
          :type="field.inputType ?? 'text'"
          :hint="field.hint"
          :maxlength="field.maxlength"
          :required="field.required === true"
          :disabled="disabled"
          :name="field.key"
          :errors="errorsFor(field.key)"
          @update:model-value="set(field.key, $event)"
        />
      </template>
    </div>
  </section>
</template>

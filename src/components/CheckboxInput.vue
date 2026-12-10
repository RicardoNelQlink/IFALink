<script setup lang="ts">
import { computed, useId } from 'vue'
import { fieldId } from './fieldId'

const props = withDefaults(
  defineProps<{
    label: string
    hint?: string
    errors?: readonly string[]
    disabled?: boolean
    /** The field's key in the errors dictionary: the box's id is then `fieldId(name)`, which the form's error summary links to. */
    name?: string
  }>(),
  { hint: undefined, errors: () => [], disabled: false, name: undefined },
)

const model = defineModel<boolean>({ required: true })
const generated = useId()
const id = props.name === undefined ? generated : fieldId(props.name)
const hintId = `${id}-hint`
const errorId = `${id}-error`
const invalid = computed(() => props.errors.length > 0)
const describedby = computed(() => {
  const ids = [props.hint === undefined ? '' : hintId, invalid.value ? errorId : ''].filter((item) => item !== '')
  return ids.length === 0 ? undefined : ids.join(' ')
})
</script>

<template>
  <div class="checkbox-input">
    <input
      :id="id"
      v-model="model"
      type="checkbox"
      :disabled="disabled"
      :aria-describedby="describedby"
      :aria-invalid="invalid ? 'true' : 'false'"
    >
    <div>
      <label :for="id">{{ label }}</label>
      <p
        v-if="hint !== undefined"
        :id="hintId"
        class="checkbox-input__hint"
      >
        {{ hint }}
      </p>
      <p
        v-if="invalid"
        :id="errorId"
        class="checkbox-input__error"
      >
        <span class="sr-only">Error: </span>{{ errors.join(' ') }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.checkbox-input {
  display: flex;
  gap: 0.625rem;
  align-items: flex-start;
}

.checkbox-input input {
  width: 1.125rem;
  height: 1.125rem;
  margin-top: 0.2rem;
  accent-color: var(--accent-primary);
}

.checkbox-input label {
  font-weight: 600;
}

.checkbox-input__hint,
.checkbox-input__error {
  margin: 0;
  font-size: 0.875rem;
}

.checkbox-input__hint {
  color: var(--text-secondary);
}

.checkbox-input__error {
  color: var(--status-danger);
}
</style>

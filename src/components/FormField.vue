<script setup lang="ts">
import { computed, useId } from 'vue'
import { fieldId } from './fieldId'

/**
 * A labelled form control with a hint and the field's errors (the messages the API returns in
 * the problem details `errors` dictionary). The control in the default slot takes the `id`
 * and the `describedby` list from the slot props, so a screen reader reads label, hint and errors.
 * Given `name` (the field's key in the errors dictionary), the control's id is `fieldId(name)`, so
 * that the form's error summary can link to it; otherwise the id is generated.
 */
const props = withDefaults(
  defineProps<{
    label: string
    hint?: string
    errors?: readonly string[]
    required?: boolean
    name?: string
  }>(),
  { hint: undefined, errors: () => [], required: false, name: undefined },
)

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
  <div class="form-field">
    <label
      :for="id"
      class="form-field__label"
    >{{ label }}<span
      v-if="required"
      class="form-field__required"
    > (required)</span></label>
    <!-- The hint follows the control, so the controls of a row of fields line up whatever the length of their hints. -->
    <slot
      :id="id"
      :describedby="describedby"
      :invalid="invalid"
    />
    <p
      v-if="hint !== undefined"
      :id="hintId"
      class="form-field__hint"
    >
      {{ hint }}
    </p>
    <p
      v-if="invalid"
      :id="errorId"
      class="form-field__error"
    >
      <span class="sr-only">Error: </span>{{ errors.join(' ') }}
    </p>
  </div>
</template>

<style scoped>
.form-field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.form-field__label {
  font-weight: 600;
}

.form-field__required,
.form-field__hint {
  color: var(--text-secondary);
  font-size: 0.875rem;
  font-weight: 400;
}

.form-field__hint,
.form-field__error {
  margin: 0;
}

.form-field__error {
  color: var(--status-danger);
  font-size: 0.875rem;
}
</style>

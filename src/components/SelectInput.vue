<script setup lang="ts">
import FormField from './FormField.vue'

export interface SelectOption {
  value: string
  label: string
}

withDefaults(
  defineProps<{
    label: string
    options: readonly SelectOption[]
    hint?: string
    errors?: readonly string[]
    required?: boolean
    disabled?: boolean
    name?: string
  }>(),
  { hint: undefined, errors: () => [], required: false, disabled: false, name: undefined },
)

const model = defineModel<string>({ required: true })
/** `blur` when the control loses focus, so that a form can check the field as it is left. */
const emit = defineEmits<{ blur: [] }>()
</script>

<template>
  <FormField
    v-slot="{ id, describedby, invalid }"
    :label="label"
    :hint="hint"
    :errors="errors"
    :required="required"
    :name="name"
  >
    <select
      :id="id"
      v-model="model"
      class="form-control"
      :disabled="disabled"
      :required="required"
      :aria-describedby="describedby"
      :aria-invalid="invalid ? 'true' : 'false'"
      @blur="emit('blur')"
    >
      <option
        v-for="option in options"
        :key="option.value"
        :value="option.value"
      >
        {{ option.label }}
      </option>
    </select>
  </FormField>
</template>

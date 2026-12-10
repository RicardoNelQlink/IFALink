<script setup lang="ts">
import FormField from './FormField.vue'

withDefaults(
  defineProps<{
    label: string
    hint?: string
    errors?: readonly string[]
    required?: boolean
    type?: 'text' | 'email' | 'tel' | 'search' | 'date'
    autocomplete?: string
    /**
     * The on-screen keyboard to offer; unset leaves the browser's choice: `decimal` for an amount or a percentage,
     * `numeric` for a whole number or a numeric identifier (audit step 5). Identifiers and phone numbers are never
     * `type="number"`.
     */
    inputmode?: 'text' | 'decimal' | 'numeric' | 'tel' | 'email'
    /** `false` turns spellchecking off (identifiers, codes); unset leaves the browser's choice. */
    spellcheck?: boolean
    maxlength?: number
    disabled?: boolean
    name?: string
  }>(),
  { hint: undefined, errors: () => [], required: false, type: 'text', autocomplete: 'off', inputmode: undefined, spellcheck: undefined, maxlength: undefined, disabled: false, name: undefined },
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
    <input
      :id="id"
      v-model="model"
      class="form-control"
      :type="type"
      :autocomplete="autocomplete"
      :inputmode="inputmode"
      :spellcheck="spellcheck === undefined ? undefined : (spellcheck ? 'true' : 'false')"
      :maxlength="maxlength"
      :disabled="disabled"
      :required="required"
      :aria-describedby="describedby"
      :aria-invalid="invalid ? 'true' : 'false'"
      @blur="emit('blur')"
    >
  </FormField>
</template>

<script setup lang="ts">
import FormField from '../../../components/FormField.vue'
import { REASON_MAX_LENGTH } from './history'

/**
 * The reason for a configuration change (BA ruling 2 November 2026): required, recorded with the change in the audit trail
 * and shown in the area's change history. The API refuses a change without one and names this field.
 */
/**
 * A page can hold several reasons (one per section), so the field keeps a generated id and is marked `data-field`, by
 * default `reason`, the key the API names it by: the error summary of its own form or section finds it by that mark.
 */
withDefaults(defineProps<{ errors?: readonly string[]; field?: string }>(), { errors: () => [], field: 'reason' })

const model = defineModel<string>({ required: true })
</script>

<template>
  <FormField
    v-slot="{ id, describedby, invalid }"
    label="Reason for the change"
    hint="Recorded with the change and shown in the change history."
    required
    :errors="errors"
  >
    <textarea
      :id="id"
      v-model="model"
      :data-field="field"
      class="form-control"
      rows="2"
      :maxlength="REASON_MAX_LENGTH"
      required
      :aria-describedby="describedby"
      :aria-invalid="invalid ? 'true' : undefined"
    />
  </FormField>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'

/**
 * The actions of a page form, by the one rule of the screens (audit step 6): Cancel first, then the primary button. A long
 * form shows them in the page header and again at the bottom; in the header, `form` names the form's id, so the button
 * submits that form from outside it. Cancel leaves for `cancelTo`; the warning on unsaved changes still applies.
 */
withDefaults(
  defineProps<{
    submitLabel: string
    /** The label while the save runs, for example "Saving". */
    busyLabel?: string
    busy?: boolean
    cancelTo: RouteLocationRaw
    /** The id of the form the primary button submits, when the actions are outside it. */
    form?: string
  }>(),
  { busyLabel: 'Saving', busy: false, form: undefined },
)
</script>

<template>
  <div class="button-row form-actions">
    <RouterLink
      class="button"
      :to="cancelTo"
    >
      Cancel
    </RouterLink>
    <button
      type="submit"
      class="button button--primary"
      :form="form"
      :disabled="busy"
    >
      {{ busy ? busyLabel : submitLabel }}
    </button>
  </div>
</template>

<style scoped>
.form-actions {
  justify-content: flex-end;
}
</style>

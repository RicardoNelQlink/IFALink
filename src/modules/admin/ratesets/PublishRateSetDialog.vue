<script setup lang="ts">
import { computed, ref } from 'vue'
import type { FieldErrors } from '../../../api/client'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import TextInput from '../../../components/TextInput.vue'
import { asApiError } from '../../../composables/useApiQuery'
import { failureText } from '../config/common'
import { isIsoDate } from './decimals'
import { publishRateSet, type RateSetVersion } from './rateSets'

/**
 * Publishing a draft from an effective-from date (E16-R15). It is said plainly that the version cannot be edited afterwards and
 * that there is no approval step (E16-R09 is withdrawn). The API's refusals (a date it does not accept, a stale version, a version
 * that is no longer a draft) are shown in the dialog, the date's against its field.
 */
const props = defineProps<{ rateSet: RateSetVersion }>()
const emit = defineEmits<{ published: [rateSet: RateSetVersion]; cancel: [] }>()

const effectiveFrom = ref('')
const busy = ref(false)
const refusal = ref<string | undefined>(undefined)
const fieldErrors = ref<FieldErrors>({})

const dateErrors = computed(() => {
  const own = fieldErrors.value['effectiveFrom'] ?? []
  return effectiveFrom.value !== '' && !isIsoDate(effectiveFrom.value) ? ['The effective date must be a date as yyyy-mm-dd.', ...own] : own
})

async function confirm(): Promise<void> {
  busy.value = true
  refusal.value = undefined
  fieldErrors.value = {}
  try {
    emit('published', await publishRateSet(props.rateSet, effectiveFrom.value))
  } catch (caught) {
    const error = asApiError(caught)
    fieldErrors.value = error.fieldErrors
    refusal.value = failureText(error, 'rate set version')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    :title="`Publish rate set version ${String(rateSet.versionNo)}`"
    message="From the effective date this version applies to policies submitted on or after it; earlier submissions keep the version they used. Once published it cannot be edited: to change rates again, create a new draft. There is no approval step."
    confirm-label="Publish version"
    :busy="busy"
    :confirm-disabled="!isIsoDate(effectiveFrom)"
    :confirm-disabled-reason="'Enter the date the rate set takes effect from.'"
    :error-message="refusal"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <TextInput
      v-model="effectiveFrom"
      label="Effective from"
      type="date"
      required
      :errors="dateErrors"
    />
  </ConfirmDialog>
</template>

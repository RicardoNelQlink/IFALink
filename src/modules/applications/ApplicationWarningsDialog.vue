<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import TextInput from '../../components/TextInput.vue'
import type { ValidationWarning, WarningConfirmation } from './applicationApi'

/**
 * The warnings of a submission (E04-R14): each is accepted only with a reason, which is recorded with the submission. A
 * warning does not block; the user confirms every one, and the submission is sent again with the confirmations.
 */
const props = defineProps<{
  warnings: readonly ValidationWarning[]
  labelOf: (code: string | null) => string | null
  busy: boolean
  errorMessage?: string
}>()

const emit = defineEmits<{ confirm: [confirmations: WarningConfirmation[]]; cancel: [] }>()

const reasons = ref<string[]>(props.warnings.map(() => ''))
const incomplete = computed(() => reasons.value.some((reason) => reason.trim() === ''))

function confirm(): void {
  const seen = new Set<string>()
  const confirmations: WarningConfirmation[] = []
  props.warnings.forEach((warning, index) => {
    if (!seen.has(warning.ruleId)) {
      seen.add(warning.ruleId)
      confirmations.push({ ruleId: warning.ruleId, reason: (reasons.value[index] ?? '').trim() })
    }
  })
  emit('confirm', confirmations)
}
</script>

<template>
  <ConfirmDialog
    title="Confirm the warnings"
    message="Give a reason for each warning to submit the application anyway."
    confirm-label="Submit anyway"
    :confirm-disabled="incomplete"
    :confirm-disabled-reason="'Write a reason for each warning.'"
    :busy="busy"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <ul class="warnings">
      <li
        v-for="(warning, index) in warnings"
        :key="index"
        class="warnings__item"
      >
        <p class="warnings__message">
          <template v-if="labelOf(warning.fieldCode) !== null">
            <strong>{{ labelOf(warning.fieldCode) }}:</strong>
          </template>
          {{ warning.message }}
        </p>
        <TextInput
          :model-value="reasons[index] ?? ''"
          :label="`Reason for: ${warning.message}`"
          :maxlength="1000"
          required
          @update:model-value="reasons[index] = $event"
        />
      </li>
    </ul>
  </ConfirmDialog>
</template>

<style scoped>
.warnings {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.warnings__item {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.warnings__message {
  margin: 0;
}
</style>

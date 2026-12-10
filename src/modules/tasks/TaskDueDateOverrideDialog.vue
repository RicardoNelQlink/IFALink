<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import TextInput from '../../components/TextInput.vue'

/**
 * Overrides the due date of one task (`task.duedate.override`, E05-R13) to a date and a required reason. The
 * date the API refuses (missing, in the past) shows beside the field; the API checks everything again.
 */
defineProps<{
  taskTitle: string
  busy: boolean
  errorMessage?: string
  dueDateErrors?: readonly string[]
}>()

const emit = defineEmits<{ confirm: [dueDate: string, reason: string]; cancel: [] }>()

const dueDate = ref('')
const incomplete = computed(() => dueDate.value === '')

function confirm(reason: string | undefined): void {
  emit('confirm', dueDate.value, reason ?? '')
}
</script>

<template>
  <ConfirmDialog
    title="Override due date"
    :message="`Choose a new due date for ${taskTitle}. The original due date, the new one, your name and the time are recorded, and the SLA breach flag is cleared.`"
    confirm-label="Override due date"
    require-reason
    reason-label="Reason for the override"
    :reason-max-length="1000"
    :busy="busy"
    :confirm-disabled="incomplete"
    :confirm-disabled-reason="'Choose the new due date.'"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <div class="override">
      <TextInput
        v-model="dueDate"
        type="date"
        label="New due date"
        required
        :errors="dueDateErrors"
      />
    </div>
  </ConfirmDialog>
</template>

<style scoped>
.override {
  margin-bottom: 0.75rem;
}
</style>

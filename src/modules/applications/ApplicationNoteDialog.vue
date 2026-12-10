<script setup lang="ts">
import { ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import TextInput from '../../components/TextInput.vue'

/**
 * Pends the case for outstanding information, or escalates it (E06-R11): both take an optional note for the task that
 * the API adds, which the case's holder is notified of.
 */
defineProps<{
  title: string
  message: string
  confirmLabel: string
  busy: boolean
  errorMessage?: string
}>()

const emit = defineEmits<{ confirm: [note: string | null]; cancel: [] }>()

const note = ref('')

function confirm(): void {
  const text = note.value.trim()
  emit('confirm', text === '' ? null : text)
}
</script>

<template>
  <ConfirmDialog
    :title="title"
    :message="message"
    :confirm-label="confirmLabel"
    :busy="busy"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <TextInput
      v-model="note"
      label="Note (optional)"
      :maxlength="1000"
    />
  </ConfirmDialog>
</template>

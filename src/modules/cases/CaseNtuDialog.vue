<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import { NTU_REASON_OPTIONS } from './caseDetailApi'

/** Closes a New Business or Increase case as Not Taken Up (only a New Business case sets its policy) with the reason category; "NTU Other" needs its text (E03-R13). */
defineProps<{ busy: boolean; errorMessage?: string; setsPolicy: boolean }>()

const emit = defineEmits<{ confirm: [category: string, text: string | null]; cancel: [] }>()

const category = ref('')
const text = ref('')

const incomplete = computed(() => category.value === '' || (category.value === 'Other' && text.value.trim() === ''))

function confirm(): void {
  emit('confirm', category.value, category.value === 'Other' ? text.value.trim() : null)
}
</script>

<template>
  <ConfirmDialog
    title="Close as Not Taken Up"
    :message="setsPolicy ? 'The policy is set to Not Taken Up with this reason and the case is completed.' : 'The case is completed as Not Taken Up with this reason, and its open tasks are cancelled. The policy is not changed.'"
    confirm-label="Close as NTU"
    danger
    :busy="busy"
    :confirm-disabled="incomplete"
    :confirm-disabled-reason="category === '' ? 'Choose the NTU category.' : 'Write the reason for NTU Other.'"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <div class="ntu">
      <SelectInput
        v-model="category"
        label="NTU category"
        required
        :options="[{ value: '', label: 'Choose a category' }, ...NTU_REASON_OPTIONS]"
      />
      <TextInput
        v-if="category === 'Other'"
        v-model="text"
        label="Reason for NTU Other"
        required
        :maxlength="500"
      />
    </div>
  </ConfirmDialog>
</template>

<style scoped>
.ntu {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
</style>

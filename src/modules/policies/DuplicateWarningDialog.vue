<script setup lang="ts">
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import { policyStatusLabel, type DuplicateWarning } from './policiesApi'

/**
 * The duplicate warning (E03-R08): another active policy of the provider holds this policy number. The save proceeds
 * only when the user confirms with a reason, which is recorded and audited with it. The matches listed are those the user
 * may see; a match outside their scope is not named.
 */
defineProps<{ warning: DuplicateWarning; busy?: boolean; errorMessage?: string }>()
const emit = defineEmits<{ confirm: [reason: string]; cancel: [] }>()

function onConfirm(reason: string | undefined): void {
  if (reason !== undefined) {
    emit('confirm', reason)
  }
}
</script>

<template>
  <ConfirmDialog
    title="Possible duplicate policy"
    :message="warning.message"
    confirm-label="Save anyway"
    require-reason
    reason-label="Why this policy is not a duplicate"
    :reason-max-length="1000"
    :busy="busy"
    :error-message="errorMessage"
    @confirm="onConfirm"
    @cancel="emit('cancel')"
  >
    <ul
      v-if="warning.candidates.length > 0"
      class="duplicate-list"
    >
      <li
        v-for="candidate in warning.candidates"
        :key="candidate.id"
      >
        <RouterLink :to="{ name: 'policy', params: { id: candidate.id } }">
          Policy {{ candidate.policyIdDisplay }}
        </RouterLink>
        · {{ candidate.policyNumber ?? 'Not yet issued' }} · {{ policyStatusLabel(candidate.status) }}
      </li>
    </ul>
    <p
      v-else
      class="duplicate-note"
    >
      The matching policy is outside the records you can see.
    </p>
  </ConfirmDialog>
</template>

<style scoped>
.duplicate-list {
  margin: 0;
  padding-left: 1.25rem;
}

.duplicate-note {
  margin: 0;
  color: var(--text-secondary);
}
</style>

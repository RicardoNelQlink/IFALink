<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import { getPolicy, policyStatusLabel, SELECTABLE_POLICY_STATUS_OPTIONS } from '../policies/policiesApi'
import { NTU_REASON_OPTIONS, type CompletionPolicyStatus } from './caseDetailApi'

/**
 * Completes a Servicing case (E07-R06): the outcome may change the policy's status, which is chosen from the fixed
 * list (E03-R13: Upgrade is never offered, Cancelled applies only to an Accepted policy) or left as it is. Not Taken Up
 * needs its reason category, and "NTU Other" its text. The change is audited by the API, which checks every choice again.
 * <p>
 * The summary (audit step 8, frame 13): the dialog reads the case's policy and shows its number, client and current status,
 * and what the chosen outcome does to it. Cancelled is offered only while the policy is Accepted, the one status from which
 * the API accepts it (E03-R13). If the policy cannot be read, the dialog says so and offers every status; the API decides.
 */
const props = defineProps<{ busy: boolean; errorMessage?: string; policyId?: string | null; policyNumber?: string | null; clientName?: string | null }>()

const emit = defineEmits<{ confirm: [policyStatus: CompletionPolicyStatus | null]; cancel: [] }>()

const NOT_TAKEN_UP = 'NotTakenUp'
const CANCELLED = 'Cancelled'

/** The policy's status now: undefined while it is read, null when it could not be read (or the case has no policy). */
const current = ref<string | null | undefined>(undefined)
const readFailed = ref(false)
const controller = new AbortController()

async function readPolicy(): Promise<void> {
  readFailed.value = false
  if (props.policyId === undefined || props.policyId === null) {
    current.value = null
    return
  }
  current.value = undefined
  try {
    current.value = (await getPolicy(props.policyId, controller.signal)).status
  } catch {
    if (!controller.signal.aborted) {
      current.value = null
      readFailed.value = true
    }
  }
}

onMounted(() => {
  void readPolicy()
})
onBeforeUnmount(() => {
  controller.abort()
})

// E03-R13: Upgrade is never offered; Cancelled only while the policy is Accepted (or its status could not be read).
const statusChoices = computed(() => [
  { value: '', label: 'Leave the policy status unchanged' },
  ...SELECTABLE_POLICY_STATUS_OPTIONS.filter((option) => option.value !== CANCELLED || current.value === 'Accepted' || readFailed.value),
])

const status = ref('')

/** What the chosen outcome does to the policy, in words. */
const consequence = computed(() => {
  if (current.value === undefined) {
    return undefined
  }
  const now = current.value === null ? null : policyStatusLabel(current.value)
  if (status.value === '') {
    return now === null ? 'The policy status is left as it is.' : `The policy keeps its status, ${now}.`
  }
  const next = policyStatusLabel(status.value)
  return now === null ? `The policy's status becomes ${next}. The change is audited.` : `The policy's status changes from ${now} to ${next}. The change is audited.`
})
const category = ref('')
const text = ref('')

const incomplete = computed(
  () => status.value === NOT_TAKEN_UP && (category.value === '' || (category.value === 'Other' && text.value.trim() === '')),
)

function confirm(): void {
  if (status.value === '') {
    emit('confirm', null)
    return
  }
  if (status.value !== NOT_TAKEN_UP) {
    emit('confirm', { policyStatus: status.value })
    return
  }
  emit('confirm', {
    policyStatus: status.value,
    ntuReasonCategory: category.value,
    ...(category.value === 'Other' ? { ntuReasonText: text.value.trim() } : {}),
  })
}
</script>

<template>
  <ConfirmDialog
    title="Complete case"
    message="Complete this Servicing case? You may set the policy's status as its outcome; the change is audited."
    confirm-label="Complete case"
    :busy="busy"
    :confirm-disabled="incomplete"
    :confirm-disabled-reason="category === '' ? 'Choose the NTU category.' : 'Write the reason for NTU Other.'"
    :error-message="errorMessage"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <div class="complete">
      <dl
        v-if="policyId"
        class="complete__summary"
        aria-label="The case's policy"
      >
        <div>
          <dt>Policy number</dt>
          <dd>{{ policyNumber ?? 'Not issued' }}</dd>
        </div>
        <div v-if="clientName">
          <dt>Client</dt>
          <dd>{{ clientName }}</dd>
        </div>
        <div>
          <dt>Current status</dt>
          <dd>{{ current === undefined ? 'Loading' : current === null ? (readFailed ? 'Could not be read' : 'No status') : policyStatusLabel(current) }}</dd>
        </div>
      </dl>
      <p
        v-if="readFailed"
        class="complete__note"
        role="alert"
      >
        The policy's current status could not be read, so every status is offered; the save is checked again.
        <button
          type="button"
          class="button"
          @click="readPolicy"
        >
          Try again
        </button>
      </p>
      <SelectInput
        v-model="status"
        label="Policy status (optional)"
        :options="statusChoices"
      />
      <p
        v-if="consequence !== undefined"
        class="complete__note"
        role="status"
      >
        {{ consequence }}
      </p>
      <template v-if="status === NOT_TAKEN_UP">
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
          :maxlength="1000"
        />
      </template>
    </div>
  </ConfirmDialog>
</template>

<style scoped>
.complete__summary {
  display: grid;
  gap: 0.5rem 1rem;
  grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  margin: 0;
}

.complete__summary dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}

.complete__summary dd {
  margin: 0;
}

.complete .complete__note {
  margin: 0;
  color: var(--text-secondary);
}

.complete {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}
</style>

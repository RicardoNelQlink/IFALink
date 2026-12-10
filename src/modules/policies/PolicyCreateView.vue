<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useRouter } from 'vue-router'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import FormActions from '../../components/FormActions.vue'
import FormDraftNotice from '../../components/FormDraftNotice.vue'
import PageHeader from '../../components/PageHeader.vue'
import TextInput from '../../components/TextInput.vue'
import { useFormDraft } from '../../composables/useFormDraft'
import { requestFormSubmit, useShortcuts } from '../../composables/useShortcuts'
import DuplicateWarningDialog from './DuplicateWarningDialog.vue'
import PolicyForm from './PolicyForm.vue'
import { createPolicy, emptyFields } from './policiesApi'
import { formStateOf, POLICY_DRAFT_EXCLUDED, type PolicyFormState } from './policyForm'
import { usePolicySave } from './usePolicySave'

/**
 * The System Administrator's direct creation of a policy for a migration correction (`config.masterdata.manage`, OI-31,
 * BA ruling 28 October 2026 (18)): the fields of the New Business screen and a required reason. The policy ID is allocated
 * by the API. A duplicate warning is confirmed with a reason in a dialog (E03-R08).
 */
const router = useRouter()
const base = ref(emptyFields())
const state = ref(formStateOf(base.value))
const reason = ref('')

const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)
const saver = usePolicySave(state, base, (fields, confirmation) => createPolicy(fields, reason.value.trim(), confirmation), [], () => reason.value)

// ADR-0067: the unsaved changes, with the reason, kept in the tab's session and offered back when the form opens again.
const draft = useFormDraft<PolicyFormState & { reason: string }>({
  form: 'policy-create',
  record: () => 'new',
  values: () => ({ ...state.value, reason: reason.value }),
  apply: ({ reason: restoredReason, ...changes }) => {
    state.value = { ...state.value, ...changes }
    if (restoredReason !== undefined) {
      reason.value = restoredReason
    }
  },
  excluded: POLICY_DRAFT_EXCLUDED,
})
draft.begin()

async function finish(saved: Awaited<ReturnType<typeof saver.save>>): Promise<void> {
  if (saved !== null) {
    draft.clear()
    await router.replace({ name: 'policy', params: { id: saved.id } })
  }
}

async function submit(): Promise<void> {
  const saved = await saver.save()
  if (saved === null && saver.showSummary.value) {
    await nextTick()
    await summary.value?.focus()
    return
  }
  await finish(saved)
}

async function confirm(text: string): Promise<void> {
  await finish(await saver.confirm(text))
}
useShortcuts([
  {
    keys: 'Mod+S',
    description: 'Save',
    handler: () => {
      requestFormSubmit(document.querySelector<HTMLFormElement>('#policy-create-form'))
    },
  },
])
</script>

<template>
  <PageHeader
    title="Create policy"
    show-back
    back-fallback="/policies"
    :breadcrumb="[{ label: 'Policies', to: '/policies' }, { label: 'Create policy' }]"
  >
    <template #actions>
      <FormActions
        form="policy-create-form"
        submit-label="Create policy"
        :busy="saver.submitting.value"
        cancel-to="/policies"
      />
    </template>
  </PageHeader>
  <div class="page-body">
    <form
      id="policy-create-form"
      class="stack"
      novalidate
      aria-label="Create policy"
      @submit.prevent="submit"
    >
      <FormDraftNotice
        :offer="draft.offer.value"
        :reenter="draft.reenter.value"
        @restore="draft.restore"
        @discard="draft.discard"
        @dismiss="draft.dismissReenter"
      />
      <FormErrorSummary
        v-if="saver.showSummary.value"
        ref="summary"
        :errors="saver.errors.value"
        :message="saver.message.value"
        @dismiss="saver.dismissSummary"
      />
      <TextInput
        v-model="reason"
        name="reason"
        label="Reason for creating the policy directly"
        required
        :maxlength="1000"
        :errors="saver.errors.value['reason'] ?? []"
      />
      <PolicyForm
        v-model="state"
        :errors="saver.errors.value"
        :capture-fields="saver.captureFields.value"
        :capture-fields-failed="saver.captureFieldsFailed.value"
        :disabled="saver.submitting.value"
        @retry-capture-fields="saver.retryCaptureFields"
      />
      <FormActions
        submit-label="Create policy"
        :busy="saver.submitting.value"
        cancel-to="/policies"
      />
    </form>
  </div>
  <DuplicateWarningDialog
    v-if="saver.warning.value !== null"
    :warning="saver.warning.value"
    :busy="saver.submitting.value"
    :error-message="saver.failure.value?.title"
    @confirm="confirm"
    @cancel="saver.dismiss"
  />
</template>

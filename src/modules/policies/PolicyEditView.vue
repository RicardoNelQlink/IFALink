<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FormErrorSummary from '../../components/FormErrorSummary.vue'
import FormActions from '../../components/FormActions.vue'
import FormDraftNotice from '../../components/FormDraftNotice.vue'
import PageHeader from '../../components/PageHeader.vue'
import ViewState from '../../components/ViewState.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { useFormDraft } from '../../composables/useFormDraft'
import { requestFormSubmit, useShortcuts } from '../../composables/useShortcuts'
import DuplicateWarningDialog from './DuplicateWarningDialog.vue'
import PolicyForm from './PolicyForm.vue'
import { emptyFields, fieldsOf, getPolicy, updatePolicy, type PolicyFieldsInput } from './policiesApi'
import { formStateOf, POLICY_DRAFT_EXCLUDED, type PolicyFormState } from './policyForm'
import { usePolicySave } from './usePolicySave'

/**
 * Edits a policy (`policy.update`, E03 section 8): the fields of the New Business screen (E03-R04) with the three premium
 * fields, Submitted, the group scheme and the provider's capture sections, under the version read. A duplicate warning is
 * confirmed with a reason in a dialog (E03-R08).
 */
const route = useRoute()
const router = useRouter()

const policyId = computed(() => (typeof route.params['id'] === 'string' ? route.params['id'] : ''))
const query = useApiQuery((signal) => getPolicy(policyId.value, signal), { watch: [policyId] })
const record = computed(() => query.data.value)
const notFound = computed(() => query.error.value?.status === 404)

const base = ref<PolicyFieldsInput>(emptyFields())
const state = ref<PolicyFormState>(formStateOf(emptyFields()))
const version = ref(0)

const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)
const saver = usePolicySave(state, base, (fields, confirmation) => updatePolicy(policyId.value, fields, version.value, confirmation))

// ADR-0067: the unsaved changes kept in the tab's session for this policy. A restore fills the fields only: the save still
// sends the version read, so the API's version check applies as to any other save.
const draft = useFormDraft<PolicyFormState>({
  form: 'policy-edit',
  record: () => policyId.value,
  values: () => state.value,
  apply: (changes) => {
    state.value = { ...state.value, ...changes }
  },
  excluded: POLICY_DRAFT_EXCLUDED,
  version: () => version.value,
})

watch(
  record,
  (value) => {
    if (value === null) {
      return
    }
    base.value = fieldsOf(value)
    state.value = formStateOf(base.value)
    version.value = value.version
    saver.captureFields.value = [...value.captureFields]
    saver.resetBaseline()
    draft.begin()
  },
  { immediate: true },
)

const title = computed(() => (record.value === null ? 'Edit policy' : `Edit policy ${record.value.policyIdDisplay}`))

async function finish(saved: Awaited<ReturnType<typeof saver.save>>): Promise<void> {
  if (saved !== null) {
    draft.clear()
    await router.push({ name: 'policy', params: { id: saved.id } })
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

async function confirm(reason: string): Promise<void> {
  await finish(await saver.confirm(reason))
}
useShortcuts([
  {
    keys: 'Mod+S',
    description: 'Save',
    handler: () => {
      requestFormSubmit(document.querySelector<HTMLFormElement>('#policy-edit-form'))
    },
    when: () => record.value !== null,
  },
])
</script>

<template>
  <PageHeader
    :title="title"
    show-back
    back-fallback="/policies"
    :breadcrumb="record === null ? [{ label: 'Policies', to: '/policies' }] : [{ label: 'Policies', to: '/policies' }, { label: record.policyIdDisplay, to: `/policies/${record.id}` }, { label: 'Edit' }]"
  >
    <template
      v-if="record !== null"
      #actions
    >
      <FormActions
        form="policy-edit-form"
        submit-label="Save policy"
        :busy="saver.submitting.value"
        :cancel-to="`/policies/${record.id}`"
      />
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="notFound ? 'Policy not found' : query.error.value?.title"
      :correlation-id="notFound ? undefined : (query.error.value?.correlationId ?? undefined)"
      empty-message="Policy not found"
      @retry="query.reload"
    >
      <form
        v-if="record !== null"
        id="policy-edit-form"
        class="stack"
        novalidate
        :aria-label="title"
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
        <PolicyForm
          v-model="state"
          :errors="saver.errors.value"
          :capture-fields="saver.captureFields.value"
          :current-status="record.status"
          :capture-fields-failed="saver.captureFieldsFailed.value"
          :disabled="saver.submitting.value"
          @retry-capture-fields="saver.retryCaptureFields"
        />
        <FormActions
          submit-label="Save policy"
          :busy="saver.submitting.value"
          :cancel-to="`/policies/${record.id}`"
        />
      </form>
    </ViewState>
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

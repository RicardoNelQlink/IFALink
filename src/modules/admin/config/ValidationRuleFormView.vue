<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import CheckboxInput from '../../../components/CheckboxInput.vue'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import PageHeader from '../../../components/PageHeader.vue'
import SelectInput from '../../../components/SelectInput.vue'
import StatusPill from '../../../components/StatusPill.vue'
import TextInput from '../../../components/TextInput.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { failureText, humanise, single, useAction } from './common'
import { REASON_MAX_LENGTH } from './history'
import ValidationParametersFields from './ValidationParametersFields.vue'
import { createRule, loadRule, optionsOf, RULE_TYPES, ruleDraftOf, SEVERITIES, updateRule, type RuleDraft } from './validationRules'

/**
 * Adds a validation rule, or maintains one. The screen, field and rule type are fixed once the rule
 * exists; severity, message, confirmation and the parameters of the rule type can change. Only a
 * warning can require confirmation. Every change, deactivation and reactivation included, carries the
 * reason for it; the change history is on the validation rules screen (BA ruling 2 November 2026, IFALink-k7b).
 */
const route = useRoute()
const router = useRouter()
const id = computed(() => single(route.params['id']))
const isNew = computed(() => id.value === '')
const query = useApiQuery(async (signal) => (isNew.value ? null : await loadRule(id.value, signal)), { watch: [id] })
const action = useAction(() => 'validation rule')

const rule = computed(() => query.data.value)
const draft = ref<RuleDraft>(ruleDraftOf(null))
const reason = ref('')
const dialog = ref<boolean | null>(null)
const dialogError = ref<string | undefined>(undefined)

watch(rule, (value) => {
  if (value !== null) {
    draft.value = ruleDraftOf(value)
  }
})

/** Set once a new rule is added, so that opening it is not held back by the warning. */
let added = false
useUnsavedChanges(() => {
  const source = isNew.value ? null : rule.value
  return (isNew.value ? !added : source !== null) && JSON.stringify([draft.value, reason.value]) !== JSON.stringify([ruleDraftOf(source), ''])
})

const title = computed(() => (isNew.value ? 'Add validation rule' : rule.value === null ? 'Validation rule' : `${rule.value.fieldCode}: ${humanise(rule.value.ruleType)}`))
const state = computed(() => (isNew.value ? 'data' : query.state.value))

async function save(): Promise<void> {
  if (isNew.value) {
    const result = await action.run(() => createRule(draft.value, reason.value), 'The validation rule was added.')
    if (result !== undefined) {
      added = true
      reason.value = ''
      await router.replace(`/admin/validation-rules/${result.value.id}`)
    }
    return
  }
  const current = rule.value
  if (current === null) {
    return
  }
  const result = await action.run(() => updateRule(current, draft.value, current.isActive, reason.value), 'The validation rule was saved.')
  if (result !== undefined) {
    reason.value = ''
    query.data.value = result.value
  }
}

async function confirm(given: string | undefined): Promise<void> {
  const current = rule.value
  const activate = dialog.value === true
  if (current === null) {
    return
  }
  dialogError.value = undefined
  action.busy.value = true
  try {
    query.data.value = await updateRule(current, ruleDraftOf(current), activate, given ?? '')
    action.notice.value = { tone: 'success', text: activate ? 'The validation rule was reactivated.' : 'The validation rule was deactivated. It is no longer checked.', stale: false }
    dialog.value = null
  } catch (caught) {
    dialogError.value = failureText(asApiError(caught), 'validation rule')
  } finally {
    action.busy.value = false
  }
}

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}

function open(activate: boolean): void {
  dialogError.value = undefined
  dialog.value = activate
}
</script>

<template>
  <PageHeader
    :title="title"
    show-back
    back-fallback="/admin/validation-rules"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Validation rules', to: '/admin/validation-rules' }, { label: title }]"
  >
    <template #actions>
      <StatusPill
        v-if="rule !== null"
        :status="rule.isActive ? 'Active' : 'Inactive'"
      />
      <button
        v-if="rule !== null && rule.isActive"
        type="button"
        class="button"
        @click="open(false)"
      >
        Deactivate
      </button>
      <button
        v-else-if="rule !== null"
        type="button"
        class="button"
        @click="open(true)"
      >
        Reactivate
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="state"
      :error-message="query.error.value?.status === 404 ? 'This validation rule does not exist.' : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This validation rule could not be found."
      @retry="query.reload"
    >
      <div class="stack">
        <ActionNotice
          :notice="action.notice.value"
          @dismiss="action.reset"
          @reload="reload"
        />
        <form
          class="card"
          novalidate
          :aria-label="isNew ? 'Add a validation rule' : 'Edit the validation rule'"
          @submit.prevent="save"
        >
          <div class="form-grid">
            <TextInput
              v-model="draft.screenCode"
              label="Screen code"
              hint="The capture screen, for example NB-STD. Upper case is applied."
              required
              :maxlength="50"
              :disabled="!isNew"
              name="screenCode"
              :errors="action.errorsOf('screenCode')"
            />
            <TextInput
              v-model="draft.fieldCode"
              label="Field code"
              hint="Starts with a letter; letters, digits, underscores and full stops. Case matters."
              required
              :maxlength="80"
              :disabled="!isNew"
              name="fieldCode"
              :errors="action.errorsOf('fieldCode')"
            />
            <SelectInput
              v-model="draft.ruleType"
              label="Rule"
              :options="optionsOf(RULE_TYPES)"
              :disabled="!isNew"
              name="ruleType"
              :errors="action.errorsOf('ruleType')"
            />
            <SelectInput
              v-model="draft.severity"
              label="Severity"
              :options="optionsOf(SEVERITIES)"
              hint="A blocking rule stops the save; a warning can be confirmed."
              name="severity"
              :errors="action.errorsOf('severity')"
            />
          </div>
          <TextInput
            v-model="draft.message"
            label="Message"
            hint="Shown to the user. Name the field."
            required
            :maxlength="300"
            name="message"
            :errors="action.errorsOf('message')"
          />
          <CheckboxInput
            v-model="draft.requiresConfirmation"
            label="Requires confirmation"
            hint="The user must confirm the warning before the save goes ahead. Only a warning can require it."
            :disabled="draft.severity !== 'Warning'"
            name="requiresConfirmation"
            :errors="action.errorsOf('requiresConfirmation')"
          />
          <h2>Parameters</h2>
          <ValidationParametersFields
            v-model="draft.parameters"
            :rule-type="draft.ruleType"
            :errors-of="action.errorsOf"
          />
          <ChangeReasonField
            v-model="reason"
            :errors="action.errorsOf('reason')"
          />
          <div class="button-row">
            <RouterLink
              class="button"
              to="/admin/validation-rules"
            >
              Cancel
            </RouterLink>
            <button
              type="submit"
              class="button button--primary"
              :disabled="action.busy.value"
            >
              {{ action.busy.value ? 'Saving' : isNew ? 'Add rule' : 'Save changes' }}
            </button>
          </div>
        </form>
      </div>
    </ViewState>
  </div>

  <ConfirmDialog
    v-if="dialog !== null && rule !== null"
    :title="dialog ? 'Reactivate this rule?' : 'Deactivate this rule?'"
    :message="dialog ? 'The rule is checked again on the capture screen.' : 'The rule is no longer checked on the capture screen, in the browser or by the API.'"
    :confirm-label="dialog ? 'Reactivate' : 'Deactivate'"
    :danger="!dialog"
    require-reason
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="action.busy.value"
    :error-message="dialogError"
    @confirm="confirm"
    @cancel="dialog = null"
  />
</template>

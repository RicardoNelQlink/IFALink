<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../../composables/useApiQuery'
import { useLookupOptions } from '../masterdata/useLookupOptions'
import ActionNotice from './ActionNotice.vue'
import { failureText, humanise, single, useAction } from './common'
import { REASON_MAX_LENGTH } from './history'
import { useSlaChoices } from './slaChoices'
import TaskTemplateSetForm from './TaskTemplateSetForm.vue'
import TaskTemplatesSection from './TaskTemplatesSection.vue'
import { loadSet, setDraftOf, setSetActive, updateSet, type SetDraft, type TaskTemplateSet } from './taskTemplates'

/**
 * One template set: its name and case-level SLA, deactivation and reactivation, and the templates
 * it holds. The case type and provider are fixed; the API refuses to deactivate a set an active
 * provider configuration uses, and the refusal is shown in the dialog. Every change carries the reason
 * for it (BA ruling 2 November 2026).
 */
const route = useRoute()
const id = computed(() => single(route.params['id']))
const query = useApiQuery((signal) => loadSet(id.value, signal), { watch: [id] })
const action = useAction(() => 'template set')
const sla = useSlaChoices()
const lookups = useLookupOptions(() => ['providers', 'servicing-types'])

const set = computed(() => query.data.value)
const draft = ref<SetDraft>(setDraftOf(null))
const reason = ref('')
const dialog = ref<'deactivate' | 'reactivate' | null>(null)
const dialogError = ref<string | undefined>(undefined)

watch(set, (value) => {
  if (value !== null) {
    draft.value = setDraftOf(value)
  }
})

useUnsavedChanges(() => set.value !== null && (JSON.stringify(draft.value) !== JSON.stringify(setDraftOf(set.value)) || reason.value !== ''))

const providerName = computed(() => (set.value?.productProviderId == null ? 'All providers (default set)' : (lookups.nameOf('providers', set.value.productProviderId) ?? 'Provider')))

async function save(): Promise<void> {
  const current = set.value
  if (current === null) {
    return
  }
  const result = await action.run(() => updateSet(current, draft.value, reason.value), 'The template set was saved.')
  if (result !== undefined) {
    query.data.value = result.value
    reason.value = ''
  }
}

async function confirm(given: string | undefined): Promise<void> {
  const current = set.value
  const activate = dialog.value === 'reactivate'
  if (current === null) {
    return
  }
  dialogError.value = undefined
  action.busy.value = true
  try {
    query.data.value = await setSetActive(current.id, activate, given ?? '')
    action.notice.value = { tone: 'success', text: activate ? 'The template set was reactivated.' : 'The template set was deactivated. It is no longer offered for new cases.', stale: false }
    dialog.value = null
  } catch (caught) {
    dialogError.value = failureText(asApiError(caught), 'template set')
  } finally {
    action.busy.value = false
  }
}

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}

function open(next: 'deactivate' | 'reactivate'): void {
  dialogError.value = undefined
  dialog.value = next
}

function summary(value: TaskTemplateSet): string {
  if (value.caseType !== 'Servicing') {
    return `${humanise(value.caseType)} · ${providerName.value}`
  }
  const servicingType = value.servicingTypeId === null ? 'All servicing types' : (lookups.nameOf('servicing-types', value.servicingTypeId) ?? 'Servicing type')
  return `${humanise(value.caseType)} · ${servicingType} · ${providerName.value}`
}
</script>

<template>
  <PageHeader
    :title="set?.name ?? 'Template set'"
    show-back
    back-fallback="/admin/task-templates"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Task template library', to: '/admin/task-templates' }, { label: set?.name ?? 'Template set' }]"
  >
    <template #actions>
      <StatusPill
        v-if="set !== null"
        :status="set.isActive ? 'Active' : 'Inactive'"
      />
      <button
        v-if="set !== null && set.isActive"
        type="button"
        class="button"
        @click="open('deactivate')"
      >
        Deactivate set
      </button>
      <button
        v-else-if="set !== null"
        type="button"
        class="button"
        @click="open('reactivate')"
      >
        Reactivate set
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.status === 404 ? 'This template set does not exist.' : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This template set could not be found."
      @retry="query.reload"
    >
      <div
        v-if="set !== null"
        class="stack"
      >
        <ActionNotice
          :notice="action.notice.value"
          @dismiss="action.reset"
          @reload="reload"
        />
        <p class="summary">
          {{ summary(set) }}
        </p>
        <TaskTemplateSetForm
          v-model="draft"
          v-model:reason="reason"
          :sla-options="sla.caseOptions.value"
          :sla-available="sla.available.value"
          fixed
          :busy="action.busy.value"
          submit-label="Save changes"
          :errors-of="action.errorsOf"
          @submit="save"
          @cancel="undefined"
        />
        <TaskTemplatesSection
          :set="set"
          :sla="sla"
        />
      </div>
    </ViewState>
  </div>

  <ConfirmDialog
    v-if="dialog !== null && set !== null"
    :title="dialog === 'reactivate' ? 'Reactivate this template set?' : 'Deactivate this template set?'"
    :message="dialog === 'reactivate' ? `${set.name} is offered for new cases again.` : `${set.name} is no longer offered for new cases. Cases already made keep their tasks. A set an active provider configuration uses cannot be deactivated.`"
    :confirm-label="dialog === 'reactivate' ? 'Reactivate' : 'Deactivate'"
    :danger="dialog === 'deactivate'"
    require-reason
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="action.busy.value"
    :error-message="dialogError"
    @confirm="confirm"
    @cancel="dialog = null"
  />
</template>

<style scoped>
.summary {
  margin: 0;
  color: var(--text-secondary);
}
</style>

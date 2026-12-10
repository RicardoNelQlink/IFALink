<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import { failureText, single, useAction } from './common'
import { REASON_MAX_LENGTH } from './history'
import { configDraftOf, createConfig, loadConfig, setConfigActive, updateConfig, type ConfigDraft } from './providerConfigs'
import ProviderConfigForm from './ProviderConfigForm.vue'

/**
 * Adds a provider configuration, or maintains one. The API refuses a second active configuration for
 * the same provider, product and case type, and reactivating one whose set is inactive; the refusals
 * are shown as they come. Every change carries the reason for it (BA ruling 2 November 2026).
 */
const route = useRoute()
const router = useRouter()
const id = computed(() => single(route.params['id']))
const isNew = computed(() => id.value === '')
const query = useApiQuery(async (signal) => (isNew.value ? null : await loadConfig(id.value, signal)), { watch: [id] })
const action = useAction(() => 'configuration')

const config = computed(() => query.data.value)
const draft = ref<ConfigDraft>(configDraftOf(null))
const reason = ref('')
const dialog = ref<'deactivate' | 'reactivate' | null>(null)
const dialogError = ref<string | undefined>(undefined)

watch(config, (value) => {
  if (value !== null) {
    draft.value = configDraftOf(value)
    reason.value = ''
  }
})

/** Set once a configuration is added, so that opening it is not held back by the warning. */
let saved = false
useUnsavedChanges(() => {
  if (isNew.value ? saved : config.value === null) {
    return false
  }
  const stored = configDraftOf(isNew.value ? null : config.value)
  return JSON.stringify(draft.value) !== JSON.stringify(stored) || reason.value !== ''
})

const title = computed(() => (isNew.value ? 'Add configuration' : (config.value?.captureScreenCode ?? 'Configuration')))
const state = computed(() => (isNew.value ? 'data' : query.state.value))

async function save(): Promise<void> {
  if (isNew.value) {
    const result = await action.run(() => createConfig(draft.value, reason.value), 'The configuration was added.')
    if (result !== undefined) {
      saved = true
      await router.replace(`/admin/provider-configurations/${result.value.id}`)
    }
    return
  }
  const current = config.value
  if (current === null) {
    return
  }
  const result = await action.run(() => updateConfig(current, draft.value, reason.value), 'The configuration was saved.')
  if (result !== undefined) {
    query.data.value = result.value
  }
}

async function confirm(given: string | undefined): Promise<void> {
  const current = config.value
  const activate = dialog.value === 'reactivate'
  if (current === null) {
    return
  }
  dialogError.value = undefined
  action.busy.value = true
  try {
    query.data.value = await setConfigActive(current.id, activate, given ?? '')
    action.notice.value = { tone: 'success', text: activate ? 'The configuration was reactivated.' : 'The configuration was deactivated. Case creation no longer uses it.', stale: false }
    dialog.value = null
  } catch (caught) {
    dialogError.value = failureText(asApiError(caught), 'configuration')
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
</script>

<template>
  <PageHeader
    :title="title"
    show-back
    back-fallback="/admin/provider-configurations"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Provider configuration', to: '/admin/provider-configurations' }, { label: title }]"
  >
    <template #actions>
      <StatusPill
        v-if="config !== null"
        :status="config.isActive ? 'Active' : 'Inactive'"
      />
      <button
        v-if="config !== null && config.isActive"
        type="button"
        class="button"
        @click="open('deactivate')"
      >
        Deactivate
      </button>
      <button
        v-else-if="config !== null"
        type="button"
        class="button"
        @click="open('reactivate')"
      >
        Reactivate
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="state"
      :error-message="query.error.value?.status === 404 ? 'This configuration does not exist.' : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This configuration could not be found."
      @retry="query.reload"
    >
      <div class="stack">
        <ActionNotice
          :notice="action.notice.value"
          @dismiss="action.reset"
          @reload="reload"
        />
        <ProviderConfigForm
          v-model="draft"
          v-model:reason="reason"
          :fixed="!isNew"
          :busy="action.busy.value"
          :submit-label="isNew ? 'Add configuration' : 'Save changes'"
          :pdf-linked="config?.pdfTemplateId != null"
          :current-set-id="config?.taskTemplateSetId ?? null"
          :errors-of="action.errorsOf"
          @submit="save"
        />
      </div>
    </ViewState>
  </div>

  <ConfirmDialog
    v-if="dialog !== null && config !== null"
    :title="dialog === 'reactivate' ? 'Reactivate this configuration?' : 'Deactivate this configuration?'"
    :message="dialog === 'reactivate' ? 'Case creation follows this configuration again, if no other active one covers the same provider, product and case type.' : 'Case creation no longer follows this configuration. Cases already made are not changed.'"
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

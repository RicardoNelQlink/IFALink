<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { FieldErrors } from '../../../api/client'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import FormErrorSummary from '../../../components/FormErrorSummary.vue'
import FormActions from '../../../components/FormActions.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import ToastMessage from '../../../components/ToastMessage.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../../composables/useApiQuery'
import { useSessionStore } from '../../../stores/session'
import ChangeHistory from '../config/ChangeHistory.vue'
import ChangeReasonField from '../config/ChangeReasonField.vue'
import { REASON_MAX_LENGTH } from '../config/history'
import { getRecord, refusalMessage, setRecordActive, STALE_VERSION, updateRecord } from './api'
import { bodyOf, draftOf, emptyDraft, type Draft } from './form'
import MasterDataForm from './MasterDataForm.vue'
import ProviderCaptureFieldsSection from './ProviderCaptureFieldsSection.vue'
import ProviderProductsSection from './ProviderProductsSection.vue'
import { useKindRoute } from './useKind'
import type { MasterRecord } from './types'

/**
 * One master data record: its code (read-only, E02-R02), its fields, and deactivation or
 * reactivation (E02-R04). A save sends the version read with the record; if someone else changed it
 * first the API refuses with 409 and the page offers to reload. Fields and buttons show only with the
 * permission; the API decides every request again. A kind kept as configuration under `config.masterdata.manage` asks
 * for the reason for every change and shows its change history (BA ruling 2 November 2026, IFALink-k8a).
 */
const props = defineProps<{ kindId: string }>()

const { kind, context, canManage, closedList, id, recordCrumbs } = useKindRoute(() => props.kindId)
const session = useSessionStore()

const query = useApiQuery((signal) => getRecord(kind.value, context.value, id.value, signal), { watch: [id, () => props.kindId] })
const record = computed(() => query.data.value)
const draft = ref<Draft>(emptyDraft(kind.value))
const reason = ref('')
const reasoned = computed(() => kind.value.history !== undefined)

watch(record, (value) => {
  if (value !== null) {
    draft.value = draftOf(kind.value, value)
    reason.value = ''
  }
})

useUnsavedChanges(() => canManage.value && record.value !== null && JSON.stringify([draft.value, reason.value]) !== JSON.stringify([draftOf(kind.value, record.value), '']))

const busy = ref<'save' | 'status' | null>(null)
const notice = ref<{ tone: 'success' | 'danger'; text: string; stale: boolean } | null>(null)
const fieldErrors = ref<FieldErrors>({})
const dialog = ref<'deactivate' | 'reactivate' | null>(null)
const dialogError = ref<string | undefined>(undefined)

const title = computed(() => (record.value === null ? capitalised(kind.value.singular) : kind.value.nameOf(record.value)))
const crumbs = computed(() => recordCrumbs(title.value))
const back = computed(() => (kind.value.parent !== undefined && kind.value.id === 'products' ? kind.value.parent.to(context.value) : kind.value.uiPath(context.value)))
const hasFieldErrors = computed(() => Object.keys(fieldErrors.value).length > 0)
/** Set after a save refused for its fields: the summary at the top of the form lists each, with a link to its field. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

function capitalised(text: string): string {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}

function applyRecord(updated: MasterRecord, text: string): void {
  query.data.value = updated
  notice.value = { tone: 'success', text, stale: false }
}

async function save(): Promise<void> {
  const current = record.value
  if (current === null) {
    return
  }
  busy.value = 'save'
  notice.value = null
  fieldErrors.value = {}
  showSummary.value = false
  try {
    const body = bodyOf(kind.value, draft.value, current.version)
    applyRecord(await updateRecord(kind.value, context.value, current.id, reasoned.value ? { ...body, reason: reason.value.trim() } : body), 'Changes saved.')
  } catch (caught) {
    const error = asApiError(caught)
    fieldErrors.value = error.fieldErrors
    if (error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
      showSummary.value = true
    } else {
      notice.value = { tone: 'danger', text: refusalMessage(kind.value, error), stale: error.status === 409 && error.code === STALE_VERSION }
    }
  } finally {
    busy.value = null
  }
  if (showSummary.value) {
    await nextTick()
    await summary.value?.focus()
  }
}

/** A dialog's action closes it on success; a refusal stays inside it so the reason is read where it was asked. */
async function confirm(active: boolean, given: string | undefined): Promise<void> {
  const current = record.value
  if (current === null) {
    return
  }
  busy.value = 'status'
  dialogError.value = undefined
  try {
    applyRecord(
      await setRecordActive(kind.value, context.value, current.id, active, reasoned.value ? (given ?? '') : undefined),
      active ? `The ${kind.value.singular} was reactivated and is offered for new records again.` : `The ${kind.value.singular} was deactivated. It stays on historical records and is no longer offered for new ones.`,
    )
    dialog.value = null
  } catch (caught) {
    dialogError.value = refusalMessage(kind.value, asApiError(caught))
  } finally {
    busy.value = null
  }
}

function closeDialog(): void {
  dialog.value = null
  dialogError.value = undefined
}

async function reloadLatest(): Promise<void> {
  notice.value = null
  showSummary.value = false
  fieldErrors.value = {}
  await query.reload()
}
</script>

<template>
  <PageHeader
    :title="title"
    show-back
    :back-fallback="back"
    :breadcrumb="crumbs"
  >
    <template #actions>
      <StatusPill
        v-if="record !== null"
        :status="record.isActive ? 'Active' : 'Inactive'"
      />
      <RouterLink
        v-if="record !== null && kind.id === 'brokers' && session.hasAnyPermission('content.view')"
        class="button"
        :to="{ name: 'broker', params: { id: record.id } }"
      >
        Open broker profile
      </RouterLink>
      <!-- A closed list keeps exactly its specified values active (E09-R15): no Deactivate or Reactivate; the API refuses them again. -->
      <template v-if="record !== null && canManage && !closedList">
        <button
          v-if="!record.isActive"
          type="button"
          class="button button--primary"
          :disabled="busy !== null"
          @click="dialog = 'reactivate'"
        >
          Reactivate
        </button>
        <button
          v-else
          type="button"
          class="button"
          :disabled="busy !== null"
          @click="dialog = 'deactivate'"
        >
          Deactivate
        </button>
      </template>
      <FormActions
        v-if="record !== null && canManage"
        form="master-data-form"
        submit-label="Save changes"
        :busy="busy === 'save'"
        :cancel-to="back"
      />
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.status === 404 ? `This ${kind.singular} does not exist or is outside your scope.` : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      :empty-message="`This ${kind.singular} could not be found.`"
      @retry="query.reload"
    >
      <div
        v-if="record !== null"
        class="stack"
      >
        <ToastMessage
          v-if="notice !== null"
          :tone="notice.tone"
          @dismiss="notice = null"
        >
          {{ notice.text }}
          <button
            v-if="notice.stale"
            type="button"
            class="button"
            @click="reloadLatest"
          >
            Reload latest details
          </button>
        </ToastMessage>

        <dl class="facts">
          <div>
            <dt>Code</dt>
            <dd>{{ record.code }}</dd>
          </div>
        </dl>

        <form
          id="master-data-form"
          class="stack"
          novalidate
          :aria-label="`${capitalised(kind.singular)} details`"
          @submit.prevent="save"
        >
          <FormErrorSummary
            v-if="showSummary"
            ref="summary"
            :errors="fieldErrors"
            @dismiss="showSummary = false"
          />
          <MasterDataForm
            v-model:draft="draft"
            :kind="kind"
            :errors="hasFieldErrors ? fieldErrors : {}"
            :disabled="!canManage"
          />
          <ChangeReasonField
            v-if="canManage && reasoned"
            v-model="reason"
            :errors="fieldErrors['reason'] ?? []"
          />
          <FormActions
            v-if="canManage"
            submit-label="Save changes"
            :busy="busy === 'save'"
            :cancel-to="back"
          />
        </form>

        <ProviderProductsSection
          v-if="kind.extra === 'products'"
          :provider-id="record.id"
          :can-manage="canManage"
        />
        <ProviderCaptureFieldsSection
          v-if="kind.extra === 'products'"
          :provider-id="record.id"
          :can-manage="canManage"
        />

        <ChangeHistory
          v-if="canManage && kind.history !== undefined"
          :path="kind.history.path"
          :subject="kind.history.subject"
        />
      </div>
    </ViewState>
  </div>

  <ConfirmDialog
    v-if="dialog === 'deactivate' && record !== null"
    :title="`Deactivate this ${kind.singular}?`"
    :message="`${title} stays on historical records but is no longer offered when you create new ones. You can reactivate it later.`"
    confirm-label="Deactivate"
    danger
    :require-reason="reasoned"
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="busy === 'status'"
    :error-message="dialogError"
    @confirm="confirm(false, $event)"
    @cancel="closeDialog"
  />
  <ConfirmDialog
    v-if="dialog === 'reactivate' && record !== null"
    :title="`Reactivate this ${kind.singular}?`"
    :message="`${title} is offered again when you create new records.`"
    confirm-label="Reactivate"
    :require-reason="reasoned"
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="busy === 'status'"
    :error-message="dialogError"
    @confirm="confirm(true, $event)"
    @cancel="closeDialog"
  />
</template>

<style scoped>
.facts {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  margin: 0;
}

.facts dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}

.facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>

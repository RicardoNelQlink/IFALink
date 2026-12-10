<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import FormField from '../../../components/FormField.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import AutomaticDeletionSection from './AutomaticDeletionSection.vue'
import { NOTHING_DELETED_WHILE_OFF } from './automaticDeletion'
import ChangeHistory from './ChangeHistory.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { useAction } from './common'
import DocumentStorageSection from './DocumentStorageSection.vue'
import RecordRetentionSection from './RecordRetentionSection.vue'
import TenantRetentionSection from './TenantRetentionSection.vue'
import { HISTORY_PATHS } from './history'
import { changedRows, loadRetention, periodProblem, saveRetention, type RetentionDocumentType } from './retention'
import { RETAINED_INDEFINITELY_BY_SETTING, type TenantRetentionSetting } from './tenantRetention'

/**
 * Document retention (E10-R09): how long each document type is kept. A document is kept until its
 * anchoring event (the policy is terminated, or the case is closed without a policy) and then for
 * the period set here. Save sends only the rows that changed, with the versions they were read at,
 * and the API applies them all or none. The range is checked here for immediate feedback and by the API. Every change
 * carries the reason for it, and the change history lists the periods' and the folder pattern's changes (BA ruling
 * 2 November 2026, IFALink-k8a). Automatic deletion at the end of retention is off until the tenant turns it on (FR08.4);
 * while it is off the page says what happens at the end of retention instead, and the periods stay editable. The tenant's
 * retention setting (ADR-0056) sits beside the switch: a period in whole years or Indefinite; while it is Indefinite the page
 * reads "Retained indefinitely" whatever the switch says.
 */
const query = useApiQuery(async (signal) => await loadRetention(signal), { isEmpty: (data) => data.documentTypes.length === 0 })
const action = useAction(() => 'retention setting')

const drafts = ref<Record<string, string>>({})
const reason = ref('')
const showProblems = ref(false)
/** The position of each changed row in the last request, which is how the API keys its field errors. */
const sentIndexes = ref(new Map<string, number>())
const settings = computed(() => query.data.value)
/** The switch's state once its section has read or changed it; until then what the periods' read said. */
const switchState = ref<boolean | null>(null)
const deletionEnabled = computed(() => switchState.value ?? settings.value?.automaticDeletionEnabled === true)
/** The tenant's retention setting once its section has read or changed it; until then what the periods' read said. */
const tenantSetting = ref<TenantRetentionSetting | null>(null)
const indefinite = computed(() => tenantSetting.value?.indefinite ?? settings.value?.retentionIndefinite === true)
/** What happens at the end of a period, where nothing is deleted: Indefinite is said first, as the API does. */
const retainedText = computed(() => {
  if (indefinite.value) {
    return RETAINED_INDEFINITELY_BY_SETTING
  }
  return deletionEnabled.value ? null : NOTHING_DELETED_WHILE_OFF
})

watch(
  settings,
  (value) => {
    drafts.value = Object.fromEntries((value?.documentTypes ?? []).map((item) => [item.documentTypeId, String(item.periodYears)]))
    showProblems.value = false
    reason.value = ''
  },
  { immediate: true },
)

const periodsEdited = computed(() => settings.value !== null && (settings.value.documentTypes.some((item) => draftOf(item) !== String(item.periodYears)) || reason.value !== ''))

useUnsavedChanges(() => periodsEdited.value)

/**
 * A type without a period of its own follows the tenant's setting, so the periods are read again once the setting is saved;
 * not while the user has unsaved periods, which a reload would discard.
 */
async function onSettingSaved(): Promise<void> {
  if (!periodsEdited.value) {
    await query.reload()
  }
}

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Document type' },
  { key: 'period', label: 'Retention period (years)' },
  { key: 'status', label: 'Status' },
]

function draftOf(item: RetentionDocumentType): string {
  return drafts.value[item.documentTypeId] ?? String(item.periodYears)
}

/** The client range message, then whatever the API said for this row's field. */
function errorsOf(item: RetentionDocumentType): string[] {
  const found: string[] = []
  const current = settings.value
  if (showProblems.value && current !== null) {
    const message = periodProblem(draftOf(item), current.minimumPeriodYears, current.maximumPeriodYears)
    if (message !== undefined) {
      found.push(message)
    }
  }
  const sent = sentIndexes.value.get(item.documentTypeId)
  return sent === undefined ? found : [...found, ...action.errorsOf(`documentTypes[${String(sent)}].periodYears`)]
}

const anyInvalid = computed(() => {
  const current = settings.value
  return current !== null && current.documentTypes.some((item) => periodProblem(draftOf(item), current.minimumPeriodYears, current.maximumPeriodYears) !== undefined)
})

async function save(): Promise<void> {
  const current = settings.value
  if (current === null) {
    return
  }
  showProblems.value = true
  if (anyInvalid.value) {
    return
  }
  const changes = changedRows(current.documentTypes, drafts.value)
  if (changes.length === 0) {
    action.notice.value = { tone: 'success', text: 'No retention periods were changed.', stale: false }
    return
  }
  sentIndexes.value = new Map(changes.map((change, index) => [change.documentTypeId, index]))
  const result = await action.run(() => saveRetention(changes, reason.value), 'The retention periods were saved. They apply to documents from now on.')
  if (result !== undefined) {
    query.data.value = result.value
  }
}

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}

function onInput(item: RetentionDocumentType, event: Event): void {
  drafts.value = { ...drafts.value, [item.documentTypeId]: (event.target as HTMLInputElement).value }
}
</script>

<template>
  <PageHeader
    title="Retention configuration"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Retention configuration' }]"
  />
  <div class="page-body stack">
    <div class="retention-settings">
      <TenantRetentionSection
        @changed="tenantSetting = $event"
        @saved="onSettingSaved"
      />
      <AutomaticDeletionSection @changed="switchState = $event" />
    </div>

    <section
      class="stack"
      aria-labelledby="retention-heading"
    >
      <h2 id="retention-heading">
        Retention periods
      </h2>
      <p class="hint">
        A document is kept until its anchoring event, then for the period set for its type. The anchoring event is the termination of the policy,
        or the closure of the case when it has no policy. Documents are never removed before that period has passed.
      </p>
      <ActionNotice
        :notice="action.notice.value"
        @dismiss="action.reset"
        @reload="reload"
      />
      <form
        novalidate
        aria-label="Document retention periods"
        @submit.prevent="save"
      >
        <p
          v-if="settings !== null"
          class="hint"
        >
          The default is {{ settings.defaultPeriodYears }} years. A period can be from {{ settings.minimumPeriodYears }} to {{ settings.maximumPeriodYears }} years.
        </p>
        <p
          v-if="settings !== null && retainedText !== null"
          class="hint"
          data-testid="document-retention-end"
        >
          At the end of the period: {{ retainedText }}.
        </p>
        <DataTable
          label="Retention periods by document type"
          :columns="columns"
          :rows="settings?.documentTypes ?? []"
          :row-key="(row: RetentionDocumentType) => row.documentTypeId"
          :state="query.state.value"
          :error="query.error.value"
          empty-message="There are no document types yet."
          @retry="query.reload"
        >
          <template #cell-name="{ row }">
            <strong>{{ row.name }}</strong>
            <span class="hint"> {{ row.code }}</span>
          </template>
          <template #cell-period="{ row }">
            <FormField
              v-slot="{ id, describedby, invalid }"
              :label="`Retention period in years for ${row.name}`"
              :errors="errorsOf(row)"
            >
              <input
                :id="id"
                class="form-control"
                type="number"
                inputmode="numeric"
                step="1"
                :min="settings?.minimumPeriodYears"
                :max="settings?.maximumPeriodYears"
                :value="draftOf(row)"
                :aria-describedby="describedby"
                :aria-invalid="invalid ? 'true' : undefined"
                @input="onInput(row, $event)"
              >
            </FormField>
          </template>
          <template #cell-status="{ row }">
            <StatusPill
              v-if="row.isDefault"
              status="Default"
              tone="info"
            />
            <StatusPill
              v-if="!row.isActive"
              status="Inactive"
            />
          </template>
        </DataTable>
        <ChangeReasonField
          v-if="settings !== null && settings.documentTypes.length > 0"
          v-model="reason"
          :errors="action.errorsOf('reason')"
        />
        <div
          v-if="settings !== null && settings.documentTypes.length > 0"
          class="button-row"
        >
          <button
            type="submit"
            class="button button--primary"
            :disabled="action.busy.value"
          >
            {{ action.busy.value ? 'Saving' : 'Save retention periods' }}
          </button>
        </div>
      </form>
    </section>

    <RecordRetentionSection
      :automatic-deletion-enabled="switchState"
      :retention-setting="tenantSetting"
    />

    <DocumentStorageSection />

    <ChangeHistory
      :path="HISTORY_PATHS.documents"
      subject="the retention setting, the retention periods, the record end actions, automatic deletion and the folder pattern"
    />
  </div>
</template>

<style scoped>
.retention-settings {
  display: grid;
  gap: 1rem;
  align-items: start;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
}
</style>

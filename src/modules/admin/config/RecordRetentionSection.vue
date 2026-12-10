<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import SelectInput from '../../../components/SelectInput.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { RETAINED_INDEFINITELY } from './automaticDeletion'
import { useAction } from './common'
import { RETAINED_INDEFINITELY_BY_SETTING } from './tenantRetention'
import { anchorLabel, changedEndActions, loadRecordRetention, recordTypeLabel, saveRecordRetention, type RecordTypeRetention } from './recordRetention'

/**
 * Record retention (E10-R12, ADR-0030): what happens to a client, policy, case or broker relationship record when its
 * retention period ends. A case's tasks follow the case, so they have no row. Save sends only the rows that changed, with
 * the versions they were read at; the API applies them all or none, and refuses a combination that could never complete
 * (Policy Delete needs Case Delete, Client Delete needs Policy Delete) against the parent record type. While the tenant has
 * not enabled automatic deletion (FR08.4) no end action is taken, and the section says so.
 */
const props = withDefaults(
  defineProps<{
    automaticDeletionEnabled?: boolean | null
    /** The tenant's retention setting (ADR-0056) once the screen has read or changed it; until then this section's own read. */
    retentionSetting?: { indefinite: boolean; periodYears: number | null } | null
  }>(),
  { automaticDeletionEnabled: null, retentionSetting: null },
)

const query = useApiQuery((signal) => loadRecordRetention(signal), { isEmpty: (data) => data.recordTypes.length === 0 })
const action = useAction(() => 'record retention setting')

const drafts = ref<Record<string, string>>({})
const reason = ref('')
/** The position of each changed row in the last request, which is how the API keys an entry's own errors. */
const sentIndexes = ref(new Map<string, number>())
const settings = computed(() => query.data.value)
/** The switch's state when the page knows it, otherwise what this section's own read said. */
const deletionEnabled = computed(() => props.automaticDeletionEnabled ?? settings.value?.automaticDeletionEnabled === true)
/** The period records are kept for; null while the tenant's retention setting is Indefinite. */
const periodYears = computed(() => {
  if (props.retentionSetting !== null) {
    return props.retentionSetting.indefinite ? null : props.retentionSetting.periodYears
  }
  return settings.value?.periodYears ?? null
})

watch(
  settings,
  (value) => {
    drafts.value = Object.fromEntries((value?.recordTypes ?? []).map((item) => [item.recordType, item.endAction]))
    reason.value = ''
  },
  { immediate: true },
)

useUnsavedChanges(() => settings.value !== null && (settings.value.recordTypes.some((item) => draftOf(item) !== item.endAction) || reason.value !== ''))

const columns: DataTableColumn[] = [
  { key: 'type', label: 'Record type' },
  { key: 'anchor', label: 'Retention counted from' },
  { key: 'action', label: 'End action' },
  { key: 'status', label: 'Status' },
]

const options = computed(() => (settings.value?.endActions ?? []).map((value) => ({ value, label: value })))

function draftOf(item: RecordTypeRetention): string {
  return drafts.value[item.recordType] ?? item.endAction
}

/** The messages keyed by the record type itself (a refused combination), then those keyed by the row's position. */
function errorsOf(item: RecordTypeRetention): string[] {
  const sent = sentIndexes.value.get(item.recordType)
  const own = action.errorsOf(item.recordType)
  return sent === undefined ? own : [...own, ...action.errorsOf(`recordTypes[${String(sent)}].endAction`), ...action.errorsOf(`recordTypes[${String(sent)}].recordType`)]
}

function setDraft(item: RecordTypeRetention, value: string): void {
  drafts.value = { ...drafts.value, [item.recordType]: value }
}

async function save(): Promise<void> {
  const current = settings.value
  if (current === null) {
    return
  }
  const changes = changedEndActions(current.recordTypes, drafts.value)
  if (changes.length === 0) {
    action.notice.value = { tone: 'success', text: 'No end actions were changed.', stale: false }
    return
  }
  sentIndexes.value = new Map(changes.map((change, index) => [change.recordType, index]))
  const result = await action.run(() => saveRecordRetention(changes, reason.value), 'The end actions were saved. The retention job applies them from its next run.')
  if (result !== undefined) {
    query.data.value = result.value
  }
}

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}
</script>

<template>
  <section
    class="stack"
    aria-labelledby="record-retention-heading"
  >
    <h2 id="record-retention-heading">
      Record retention
    </h2>
    <p class="hint">
      When a record passes its retention period and is on no legal hold, it is anonymised or deleted as set here. Deleting is permanent.
      A record is deleted only after the records that refer to it, so Policy can be Delete only when Case is Delete, and Client only when Policy is Delete.
    </p>
    <ActionNotice
      :notice="action.notice.value"
      @dismiss="action.reset"
      @reload="reload"
    />
    <form
      novalidate
      aria-label="Record retention end actions"
      @submit.prevent="save"
    >
      <p
        v-if="settings !== null"
        class="hint"
      >
        <template v-if="periodYears === null">
          {{ RETAINED_INDEFINITELY_BY_SETTING }}: no end action is taken while the retention setting is Indefinite.
        </template>
        <template v-else>
          Records are kept for {{ periodYears }} {{ periodYears === 1 ? 'year' : 'years' }} from the event shown.
        </template>
      </p>
      <p
        v-if="settings !== null && periodYears !== null && !deletionEnabled"
        class="hint"
        data-testid="record-retention-end"
      >
        At the end of retention: {{ RETAINED_INDEFINITELY }}. The end actions below apply only once automatic deletion is turned on.
      </p>
      <DataTable
        label="End actions by record type"
        :columns="columns"
        :rows="settings?.recordTypes ?? []"
        :row-key="(row: RecordTypeRetention) => row.recordType"
        :state="query.state.value"
        :error="query.error.value"
        empty-message="There are no record types to configure."
        @retry="query.reload"
      >
        <template #cell-type="{ row }">
          <strong>{{ recordTypeLabel(row.recordType) }}</strong>
        </template>
        <template #cell-anchor="{ row }">
          {{ anchorLabel(row.anchor) }}
        </template>
        <template #cell-action="{ row }">
          <SelectInput
            :label="`End action for ${recordTypeLabel(row.recordType)}`"
            :options="options"
            :errors="errorsOf(row)"
            :model-value="draftOf(row)"
            @update:model-value="setDraft(row, $event)"
          />
        </template>
        <template #cell-status="{ row }">
          <StatusPill
            v-if="row.isDefault"
            status="Default"
            tone="info"
          />
        </template>
      </DataTable>
      <ChangeReasonField
        v-if="settings !== null && settings.recordTypes.length > 0"
        v-model="reason"
        :errors="action.errorsOf('reason')"
      />
      <div
        v-if="settings !== null && settings.recordTypes.length > 0"
        class="button-row"
      >
        <button
          type="submit"
          class="button button--primary"
          :disabled="action.busy.value"
        >
          {{ action.busy.value ? 'Saving' : 'Save end actions' }}
        </button>
      </div>
    </form>
  </section>
</template>

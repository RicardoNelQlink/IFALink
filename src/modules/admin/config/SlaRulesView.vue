<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import PageHeader from '../../../components/PageHeader.vue'
import SelectInput from '../../../components/SelectInput.vue'
import StatusPill from '../../../components/StatusPill.vue'
import TextInput from '../../../components/TextInput.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeHistory from './ChangeHistory.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { failureText, humanise, useAction } from './common'
import { HISTORY_PATHS, REASON_MAX_LENGTH, type ConfigurationChange } from './history'
import { AD_HOC_DEFAULT, CASE_RULE, createSlaRule, loadSlaRules, parseDays, TASK_TEMPLATE_RULE, updateSlaRule, type SlaRule } from './slaRules'

/**
 * SLA rules (E02-R13): named durations in business days. The ad hoc default stays active; a rule
 * an active task template uses cannot be deactivated. Business days are counted by the API on the
 * tenant calendar; the browser never counts them. Every change carries the reason for it, and the
 * change history lists them (BA ruling 2 November 2026).
 */
const query = useApiQuery(async (signal) => (await loadSlaRules(signal)).items, { isEmpty: (items) => items.length === 0 })
const action = useAction(() => 'SLA rule')

const editing = ref<SlaRule | 'new' | null>(null)
const name = ref('')
const days = ref('')
const reason = ref('')
const appliesTo = ref(TASK_TEMPLATE_RULE)
const dialog = ref<{ rule: SlaRule; activate: boolean } | null>(null)
const dialogError = ref<string | undefined>(undefined)

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Rule' },
  { key: 'businessDays', label: 'Business days' },
  { key: 'appliesTo', label: 'Applies to' },
  { key: 'isActive', label: 'Status' },
  { key: 'actions', label: 'Actions' },
]

const KIND_OPTIONS = [
  { value: TASK_TEMPLATE_RULE, label: 'Task templates' },
  { value: CASE_RULE, label: 'Whole case (Servicing and Quotes sets)' },
]

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
const formText = (): string => JSON.stringify([name.value, days.value, reason.value, appliesTo.value])
useUnsavedChanges(() => editing.value !== null && formText() !== editStart)

const heading = computed(() => (editing.value === 'new' ? 'Add an SLA rule' : 'Edit the SLA rule'))

function startNew(): void {
  action.reset()
  editing.value = 'new'
  appliesTo.value = TASK_TEMPLATE_RULE
  name.value = ''
  days.value = ''
  reason.value = ''
  editStart = formText()
}

function startEdit(rule: SlaRule): void {
  action.reset()
  editing.value = rule
  name.value = rule.name
  days.value = String(rule.businessDays)
  reason.value = ''
  editStart = formText()
}

async function save(): Promise<void> {
  const target = editing.value
  if (target === null) {
    return
  }
  const result = await action.run(
    () =>
      target === 'new'
        ? createSlaRule(name.value, parseDays(days.value), appliesTo.value, reason.value)
        : updateSlaRule(target, { name: name.value, businessDays: parseDays(days.value), isActive: target.isActive, reason: reason.value }),
    target === 'new' ? 'The SLA rule was added.' : 'The SLA rule was saved.',
  )
  if (result !== undefined) {
    editing.value = null
    await query.reload()
  }
}

async function setActive(given: string | undefined): Promise<void> {
  const pending = dialog.value
  if (pending === null) {
    return
  }
  dialogError.value = undefined
  action.busy.value = true
  try {
    await updateSlaRule(pending.rule, { name: pending.rule.name, businessDays: pending.rule.businessDays, isActive: pending.activate, reason: given ?? '' })
    action.notice.value = { tone: 'success', text: pending.activate ? 'The SLA rule was reactivated.' : 'The SLA rule was deactivated. Existing tasks keep the SLA they were made with.', stale: false }
    dialog.value = null
    await query.reload()
  } catch (caught) {
    dialogError.value = failureText(asApiError(caught), 'SLA rule')
  } finally {
    action.busy.value = false
  }
}

function ruleLabel(change: ConfigurationChange): string | undefined {
  return query.data.value?.find((rule) => rule.id === change.entityId)?.name
}
</script>

<template>
  <PageHeader
    title="SLA rules"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'SLA rules' }]"
  >
    <template #actions>
      <button
        type="button"
        class="button button--primary"
        @click="startNew"
      >
        Add SLA rule
      </button>
    </template>
  </PageHeader>
  <div class="page-body stack">
    <ActionNotice
      :notice="action.notice.value"
      @dismiss="action.reset"
      @reload="query.reload"
    />

    <form
      v-if="editing !== null"
      class="card"
      novalidate
      :aria-label="heading"
      @submit.prevent="save"
    >
      <h2>{{ heading }}</h2>
      <div class="form-grid">
        <TextInput
          v-model="name"
          label="Name"
          required
          :maxlength="100"
          name="name"
          :errors="action.errorsOf('name')"
        />
        <TextInput
          v-model="days"
          label="Business days"
          inputmode="numeric"
          required
          name="businessDays"
          :errors="action.errorsOf('businessDays')"
        />
        <SelectInput
          v-if="editing === 'new'"
          v-model="appliesTo"
          label="Applies to"
          :options="KIND_OPTIONS"
          hint="A case rule can be chosen as the case SLA of a Servicing or Quotes set; a task template rule can be chosen for task templates. This cannot be changed afterwards."
          name="appliesTo"
          :errors="action.errorsOf('appliesTo')"
        />
      </div>
      <p
        v-if="editing !== 'new' && editing.appliesTo === AD_HOC_DEFAULT"
        class="sla-note"
      >
        This rule is the ad hoc default (E02-R13): its business days apply to every new "Other" task added to a case. It stays active.
      </p>
      <p class="sla-note">
        SLA days are business days on the tenant calendar and start when a task moves to In Progress. A change applies to new cases only; existing tasks keep the days they were created with.
      </p>
      <ChangeReasonField
        v-model="reason"
        :errors="action.errorsOf('reason')"
      />
      <div class="button-row">
        <button
          type="button"
          class="button"
          @click="editing = null"
        >
          Cancel
        </button>
        <button
          type="submit"
          class="button button--primary"
          :disabled="action.busy.value"
        >
          {{ action.busy.value ? 'Saving' : 'Save rule' }}
        </button>
      </div>
    </form>

    <DataTable
      label="SLA rules"
      :columns="columns"
      :rows="query.data.value ?? []"
      :row-key="(row: SlaRule) => row.id"
      :state="query.state.value"
      :error="query.error.value"
      empty-message="This tenant has no SLA rules yet."
      @retry="query.reload"
    >
      <template #cell-name="{ row }">
        {{ row.name }}
        <StatusPill
          v-if="row.appliesTo === AD_HOC_DEFAULT"
          class="sla-default"
          status="Ad hoc default"
          tone="info"
        />
      </template>
      <template #cell-appliesTo="{ row }">
        {{ row.appliesTo === AD_HOC_DEFAULT ? 'Ad hoc tasks (default)' : humanise(row.appliesTo) }}
      </template>
      <template #cell-isActive="{ row }">
        <StatusPill :status="row.isActive ? 'Active' : 'Inactive'" />
      </template>
      <template #cell-actions="{ row }">
        <div class="button-row">
          <button
            type="button"
            class="button"
            :aria-label="`Edit ${row.name}`"
            @click="startEdit(row)"
          >
            Edit
          </button>
          <button
            v-if="!row.isActive"
            type="button"
            class="button"
            :aria-label="`Reactivate ${row.name}`"
            @click="dialogError = undefined; dialog = { rule: row, activate: true }"
          >
            Reactivate
          </button>
          <button
            v-else-if="row.appliesTo !== AD_HOC_DEFAULT"
            type="button"
            class="button"
            :aria-label="`Deactivate ${row.name}`"
            @click="dialogError = undefined; dialog = { rule: row, activate: false }"
          >
            Deactivate
          </button>
        </div>
      </template>
    </DataTable>

    <ChangeHistory
      :path="HISTORY_PATHS.slaRules"
      subject="the SLA rules"
      :record-label="ruleLabel"
    />
  </div>

  <ConfirmDialog
    v-if="dialog !== null"
    :title="dialog.activate ? 'Reactivate this SLA rule?' : 'Deactivate this SLA rule?'"
    :message="dialog.activate ? `${dialog.rule.name} can be chosen again.` : `${dialog.rule.name} can no longer be chosen. A rule an active task template or set uses cannot be deactivated.`"
    :confirm-label="dialog.activate ? 'Reactivate' : 'Deactivate'"
    :danger="!dialog.activate"
    require-reason
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="action.busy.value"
    :error-message="dialogError"
    @confirm="setActive"
    @cancel="dialog = null"
  />
</template>

<style scoped>
.sla-note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.sla-default {
  margin-left: 0.5rem;
}
</style>

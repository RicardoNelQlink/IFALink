<script setup lang="ts">
import { ref } from 'vue'
import CheckboxInput from '../../../components/CheckboxInput.vue'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import FormField from '../../../components/FormField.vue'
import SelectInput from '../../../components/SelectInput.vue'
import StatusPill from '../../../components/StatusPill.vue'
import TextInput from '../../../components/TextInput.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { asApiError } from '../../../composables/useApiQuery'
import { useKeysetList } from '../../../composables/useKeysetList'
import ActionNotice from './ActionNotice.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { failureText, useAction } from './common'
import { REASON_MAX_LENGTH } from './history'
import type { SlaChoices } from './slaChoices'
import {
  createTemplate,
  hasCaseSla,
  listTemplates,
  nextSequence,
  PRIORITY_OPTIONS,
  setTemplateActive,
  templateDraftOf,
  updateTemplate,
  type TaskTemplate,
  type TaskTemplateSet,
  type TemplateDraft,
} from './taskTemplates'

/**
 * The templates of one set, in sequence order. The position of a template is its sequence number,
 * edited as a field (there is no reorder endpoint); the API refuses a sequence another active
 * template of the set uses. Changing a template raises its revision; tasks already made keep theirs.
 * Every change carries the reason for it (BA ruling 2 November 2026).
 */
const props = defineProps<{ set: TaskTemplateSet; sla: SlaChoices }>()

const list = useKeysetList<TaskTemplate>((cursor, signal) => listTemplates(props.set.id, cursor, signal))
const action = useAction(() => 'task template')

const editing = ref<TaskTemplate | 'new' | null>(null)
const draft = ref<TemplateDraft>(templateDraftOf(null, 1))
const reason = ref('')
/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
const formText = (): string => JSON.stringify([draft.value, reason.value])
useUnsavedChanges(() => editing.value !== null && formText() !== editStart)

const dialog = ref<{ template: TaskTemplate; activate: boolean } | null>(null)
const dialogError = ref<string | undefined>(undefined)

const columns: DataTableColumn[] = [
  { key: 'sequence', label: 'Sequence' },
  { key: 'title', label: 'Task' },
  { key: 'slaRuleId', label: 'SLA' },
  { key: 'defaultPriority', label: 'Priority' },
  { key: 'isMandatory', label: 'Selection' },
  { key: 'isActive', label: 'Status' },
  { key: 'actions', label: 'Actions' },
]

function startNew(): void {
  action.reset()
  draft.value = templateDraftOf(null, nextSequence(list.items.value))
  reason.value = ''
  editing.value = 'new'
  editStart = formText()
}

function startEdit(template: TaskTemplate): void {
  action.reset()
  draft.value = templateDraftOf(template, template.sequence)
  reason.value = ''
  editing.value = template
  editStart = formText()
}

async function save(): Promise<void> {
  const target = editing.value
  if (target === null) {
    return
  }
  const result = await action.run(
    () => (target === 'new' ? createTemplate(props.set, draft.value, reason.value) : updateTemplate(props.set, target, draft.value, reason.value)),
    target === 'new' ? 'The task template was added.' : 'The task template was saved. Tasks already made keep the version they were made from.',
  )
  if (result !== undefined) {
    editing.value = null
    await list.reload()
  }
}

async function confirm(given: string | undefined): Promise<void> {
  const pending = dialog.value
  if (pending === null) {
    return
  }
  dialogError.value = undefined
  action.busy.value = true
  try {
    await setTemplateActive(pending.template.id, pending.activate, given ?? '')
    action.notice.value = { tone: 'success', text: pending.activate ? 'The task template was reactivated.' : 'The task template was deactivated. It is no longer offered for new cases.', stale: false }
    dialog.value = null
    await list.reload()
  } catch (caught) {
    dialogError.value = failureText(asApiError(caught), 'task template')
  } finally {
    action.busy.value = false
  }
}
</script>

<template>
  <section
    class="stack"
    aria-labelledby="templates-heading"
  >
    <div class="section-head">
      <h2 id="templates-heading">
        Task templates
      </h2>
      <button
        v-if="set.isActive"
        type="button"
        class="button button--primary"
        @click="startNew"
      >
        Add task template
      </button>
    </div>
    <p
      v-if="!set.isActive"
      class="hint"
    >
      This set is deactivated. Reactivate it to add templates.
    </p>
    <ActionNotice
      :notice="action.notice.value"
      @dismiss="action.reset"
      @reload="list.reload"
    />

    <form
      v-if="editing !== null"
      class="card"
      novalidate
      :aria-label="editing === 'new' ? 'Add a task template' : 'Edit the task template'"
      @submit.prevent="save"
    >
      <h2>{{ editing === 'new' ? 'Add a task template' : 'Edit the task template' }}</h2>
      <div class="form-grid">
        <TextInput
          v-model="draft.sequence"
          label="Sequence"
          hint="The position in the set. Each active template needs its own number."
          required
          name="sequence"
          :errors="action.errorsOf('sequence')"
        />
        <TextInput
          v-model="draft.title"
          label="Title"
          required
          :maxlength="150"
          name="title"
          :errors="action.errorsOf('title')"
        />
        <SelectInput
          v-model="draft.defaultPriority"
          label="Default priority"
          :options="PRIORITY_OPTIONS"
          name="defaultPriority"
          :errors="action.errorsOf('defaultPriority')"
        />
        <SelectInput
          v-model="draft.slaRuleId"
          label="Task SLA"
          :options="sla.options.value"
          :hint="sla.available.value ? undefined : 'The SLA rules could not be read. You need the SLA rules permission to choose one.'"
          :disabled="!sla.available.value"
          name="slaRuleId"
          :errors="action.errorsOf('slaRuleId')"
        />
      </div>
      <FormField
        v-slot="{ id, describedby, invalid }"
        label="Description"
        name="description"
        :errors="action.errorsOf('description')"
      >
        <textarea
          :id="id"
          v-model="draft.description"
          class="form-control"
          rows="3"
          maxlength="2000"
          :aria-describedby="describedby"
          :aria-invalid="invalid ? 'true' : undefined"
        />
      </FormField>
      <CheckboxInput
        v-model="draft.isMandatory"
        label="Mandatory"
        hint="A mandatory task is made automatically on every case; an optional one is chosen per case."
        name="isMandatory"
        :errors="action.errorsOf('isMandatory')"
      />
      <CheckboxInput
        v-if="hasCaseSla(set.caseType)"
        v-model="draft.pausesCaseSla"
        label="Pauses the case SLA"
        hint="While this task is In Progress the case clock is paused."
        name="pausesCaseSla"
        :errors="action.errorsOf('pausesCaseSla')"
      />
      <CheckboxInput
        v-if="hasCaseSla(set.caseType)"
        v-model="draft.isDocumentsCheck"
        label="Documents check (Yes/No on completion)"
        hint="The task asks whether all required documents are correct and complete. A No answer creates the task to request corrected or missing documents from the broker. One active template per set."
        name="isDocumentsCheck"
        :errors="action.errorsOf('isDocumentsCheck')"
      />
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
          {{ action.busy.value ? 'Saving' : 'Save task template' }}
        </button>
      </div>
    </form>

    <DataTable
      label="Task templates"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: TaskTemplate) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="This set has no task templates yet."
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-title="{ row }">
        {{ row.title }}
        <span
          v-if="row.pausesCaseSla"
          class="note"
        >Pauses the case SLA</span>
        <span
          v-if="row.isDocumentsCheck"
          class="note"
        >Documents check (Yes/No)</span>
      </template>
      <template #cell-slaRuleId="{ row }">
        {{ row.slaRuleId === null ? '–' : (sla.labelOf(row.slaRuleId) ?? 'Set') }}
      </template>
      <template #cell-isMandatory="{ row }">
        {{ row.isMandatory ? 'Mandatory' : 'Optional' }}
      </template>
      <template #cell-isActive="{ row }">
        <StatusPill :status="row.isActive ? 'Active' : 'Inactive'" />
      </template>
      <template #cell-actions="{ row }">
        <div class="button-row">
          <button
            type="button"
            class="button"
            :aria-label="`Edit ${row.title}`"
            @click="startEdit(row)"
          >
            Edit
          </button>
          <button
            v-if="row.isActive"
            type="button"
            class="button"
            :aria-label="`Deactivate ${row.title}`"
            @click="dialogError = undefined; dialog = { template: row, activate: false }"
          >
            Deactivate
          </button>
          <button
            v-else
            type="button"
            class="button"
            :aria-label="`Reactivate ${row.title}`"
            @click="dialogError = undefined; dialog = { template: row, activate: true }"
          >
            Reactivate
          </button>
        </div>
      </template>
    </DataTable>
  </section>

  <ConfirmDialog
    v-if="dialog !== null"
    :title="dialog.activate ? 'Reactivate this task template?' : 'Deactivate this task template?'"
    :message="dialog.activate ? `${dialog.template.title} is offered for new cases again, if its sequence is still free.` : `${dialog.template.title} is no longer made or offered for new cases. Tasks already made keep their details.`"
    :confirm-label="dialog.activate ? 'Reactivate' : 'Deactivate'"
    :danger="!dialog.activate"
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
.section-head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
}

.section-head h2 {
  margin: 0;
  font-size: 1.125rem;
}

.hint {
  margin: 0;
  color: var(--text-secondary);
}

.note {
  display: block;
  font-size: 0.875rem;
  color: var(--text-secondary);
}
</style>

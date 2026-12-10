<script setup lang="ts">
import { ref } from 'vue'
import type { FieldErrors } from '../../../api/client'
import CheckboxInput from '../../../components/CheckboxInput.vue'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import SelectInput from '../../../components/SelectInput.vue'
import StatusPill from '../../../components/StatusPill.vue'
import TextInput from '../../../components/TextInput.vue'
import ToastMessage from '../../../components/ToastMessage.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../../composables/useApiQuery'
import ChangeHistory from '../config/ChangeHistory.vue'
import ChangeReasonField from '../config/ChangeReasonField.vue'
import { HISTORY_PATHS, REASON_MAX_LENGTH } from '../config/history'
import {
  addCaptureField,
  CAPTURE_FIELD_OPTIONS,
  captureFieldLabel,
  listCaptureFields,
  setCaptureFieldActive,
  setCaptureFieldRequired,
  type CaptureField,
} from './captureFieldsApi'

/**
 * The provider-specific sections of the New Business and Increase screen (E02-R17, E03-R19; BA ruling 28 October 2026
 * (16)): which optional fields show for this provider, under which section heading, and whether each is required. The
 * capture screen and its validation read the same configuration; a change applies to captures started afterwards. Every
 * change carries the reason for it (BA ruling 2 November 2026): the add form asks for it, and making a field required or
 * optional, deactivating and reactivating ask for it in a confirmation.
 */
const props = defineProps<{ providerId: string; canManage: boolean }>()

const SECTION_MAX = 50

const fields = useApiQuery((signal) => listCaptureFields(props.providerId, signal), { watch: [() => props.providerId], isEmpty: (items) => items.length === 0 })

const columns: readonly DataTableColumn[] = [
  { key: 'sectionCode', label: 'Section' },
  { key: 'fieldCode', label: 'Field' },
  { key: 'isRequired', label: 'Required' },
  { key: 'isActive', label: 'Status' },
  { key: 'actions', label: 'Actions' },
]

const section = ref('')
const fieldCode = ref(CAPTURE_FIELD_OPTIONS[0]?.value ?? '')
const required = ref(true)
const reason = ref('')

/** The add form as it stood when it was last empty or saved, to tell whether it holds unsaved changes. */
const formText = (): string => JSON.stringify([section.value, fieldCode.value, required.value, reason.value])
let editStart = formText()
useUnsavedChanges(() => props.canManage && formText() !== editStart)

const busy = ref(false)
const errors = ref<FieldErrors>({})
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
/** The change waiting for its reason: making a field required or optional, or deactivating or reactivating it. */
const pending = ref<{ field: CaptureField; change: 'required' | 'active' } | null>(null)
const dialogError = ref<string | undefined>(undefined)

async function run(action: () => Promise<unknown>, success: string): Promise<boolean> {
  busy.value = true
  notice.value = null
  errors.value = {}
  try {
    await action()
    await fields.reload()
    notice.value = { tone: 'success', text: success }
    return true
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    notice.value = { tone: 'danger', text: error.status === 409 && error.code === 'provider-capture-field.exists' ? 'This provider already has that field in that section.' : error.title }
    return false
  } finally {
    busy.value = false
  }
}

async function add(): Promise<void> {
  if (await run(() => addCaptureField(props.providerId, section.value, fieldCode.value, required.value, reason.value), 'The field was added to the provider’s capture screen.')) {
    section.value = ''
    reason.value = ''
    editStart = formText()
  }
}

function ask(field: CaptureField, change: 'required' | 'active'): void {
  dialogError.value = undefined
  pending.value = { field, change }
}

function dialogTitle(item: { field: CaptureField; change: 'required' | 'active' }): string {
  const name = `${captureFieldLabel(item.field.fieldCode)} in ${item.field.sectionCode}`
  if (item.change === 'required') {
    return item.field.isRequired ? `Make ${name} optional?` : `Make ${name} required?`
  }
  return item.field.isActive ? `Deactivate ${name}?` : `Reactivate ${name}?`
}

function dialogMessage(item: { field: CaptureField; change: 'required' | 'active' }): string {
  if (item.change === 'required') {
    return item.field.isRequired ? 'Captures started afterwards may leave the field empty.' : 'Captures started afterwards must complete the field.'
  }
  return item.field.isActive ? 'Captures started afterwards neither show nor check the field for this provider.' : 'Captures started afterwards show the field for this provider again.'
}

async function confirm(given: string | undefined): Promise<void> {
  const item = pending.value
  if (item === null) {
    return
  }
  const { field, change } = item
  const text = given ?? ''
  const success =
    change === 'required'
      ? field.isRequired
        ? 'The field is now optional for this provider.'
        : 'The field is now required for this provider.'
      : field.isActive
        ? 'The field no longer shows for this provider.'
        : 'The field shows for this provider again.'
  if (await run(() => (change === 'required' ? setCaptureFieldRequired(field, !field.isRequired, text) : setCaptureFieldActive(field, !field.isActive, text)), success)) {
    pending.value = null
  } else {
    dialogError.value = errors.value['reason']?.join(' ') ?? notice.value?.text
  }
}
</script>

<template>
  <section
    class="card"
    aria-labelledby="capture-fields-heading"
  >
    <h2 id="capture-fields-heading">
      Capture sections
    </h2>
    <p class="note">
      Optional sections of the New Business and Increase screen shown for this provider only. A required field must be completed before the case can be captured.
    </p>
    <ToastMessage
      v-if="notice !== null"
      :tone="notice.tone"
      @dismiss="notice = null"
    >
      {{ notice.text }}
    </ToastMessage>
    <form
      v-if="canManage"
      class="add-field"
      novalidate
      aria-label="Add a capture field"
      @submit.prevent="add"
    >
      <TextInput
        v-model="section"
        label="Section"
        hint="The heading the field shows under, for example Sanlam and FMI."
        required
        :maxlength="SECTION_MAX"
        :errors="errors['sectionCode'] ?? []"
      />
      <SelectInput
        v-model="fieldCode"
        label="Field"
        :options="CAPTURE_FIELD_OPTIONS"
        :errors="errors['fieldCode'] ?? []"
      />
      <CheckboxInput
        v-model="required"
        label="Required"
        :errors="errors['isRequired'] ?? []"
      />
      <ChangeReasonField
        v-model="reason"
        :errors="errors['reason'] ?? []"
      />
      <button
        type="submit"
        class="button button--primary"
        :disabled="busy"
      >
        Add field
      </button>
    </form>
    <DataTable
      label="Capture fields"
      :columns="columns"
      :rows="fields.data.value ?? []"
      :row-key="(row: CaptureField) => row.id"
      :state="fields.state.value"
      :error="fields.error.value"
      empty-message="This provider shows no provider-specific sections."
      @retry="fields.reload"
    >
      <template #cell-fieldCode="{ row }">
        {{ captureFieldLabel(row.fieldCode) }}
      </template>
      <template #cell-isRequired="{ row }">
        {{ row.isRequired ? 'Required' : 'Optional' }}
      </template>
      <template #cell-isActive="{ row }">
        <StatusPill :status="row.isActive ? 'Active' : 'Inactive'" />
      </template>
      <template #cell-actions="{ row }">
        <div
          v-if="canManage"
          class="row-actions"
        >
          <button
            type="button"
            class="button"
            :disabled="busy"
            :aria-label="`${row.isRequired ? 'Make optional' : 'Make required'}: ${captureFieldLabel(row.fieldCode)} in ${row.sectionCode}`"
            @click="ask(row, 'required')"
          >
            {{ row.isRequired ? 'Make optional' : 'Make required' }}
          </button>
          <button
            type="button"
            class="button"
            :disabled="busy"
            :aria-label="`${row.isActive ? 'Deactivate' : 'Reactivate'}: ${captureFieldLabel(row.fieldCode)} in ${row.sectionCode}`"
            @click="ask(row, 'active')"
          >
            {{ row.isActive ? 'Deactivate' : 'Reactivate' }}
          </button>
        </div>
      </template>
    </DataTable>

    <ChangeHistory
      v-if="canManage"
      :path="HISTORY_PATHS.providerConfiguration"
      subject="the provider configuration"
      heading="Provider configuration change history"
    />

    <ConfirmDialog
      v-if="pending !== null"
      :title="dialogTitle(pending)"
      :message="dialogMessage(pending)"
      :confirm-label="pending.change === 'required' ? (pending.field.isRequired ? 'Make optional' : 'Make required') : pending.field.isActive ? 'Deactivate' : 'Reactivate'"
      :danger="pending.change === 'active' && pending.field.isActive"
      require-reason
      reason-label="Reason for the change"
      :reason-max-length="REASON_MAX_LENGTH"
      :busy="busy"
      :error-message="dialogError"
      @confirm="confirm"
      @cancel="pending = null"
    />
  </section>
</template>

<style scoped>
.add-field {
  display: flex;
  flex-wrap: wrap;
  /* Top-aligned, so the Section field's hint (under its control) does not lower the other controls. */
  align-items: flex-start;
  gap: 0.75rem;
}

/* Level with the controls, below their one-line labels. */
.add-field > .button {
  margin-top: calc(1lh + 0.25rem);
}

.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.note {
  margin: 0;
  color: var(--text-secondary);
}
</style>

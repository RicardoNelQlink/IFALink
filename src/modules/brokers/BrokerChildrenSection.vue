<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { FieldErrors } from '../../api/client'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatDay } from '../admin/format'
import { THIRD_PARTY_STATEMENT, fieldErrors, optional } from './additionalDetails'
import { addBrokerChild, listBrokerChildren, removeBrokerChild, updateBrokerChild, type BrokerChild, type BrokerChildGender } from './brokersApi'

/**
 * The children of the Spouse and Children section of the Additional Details tab (E09-R04, domain model 4.7; W078): repeating,
 * added row by row, edited and removed, with the third-party statement (E09-R09). Every field is optional, but a row needs at
 * least one. Adding, editing and removing need `relationship.manage`.
 */
const props = defineProps<{ brokerId: string; canManage: boolean }>()

const list = useApiQuery((signal) => listBrokerChildren(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId], isEmpty: (page) => page.items.length === 0 })
const rows = computed(() => list.data.value?.items ?? [])

const columns = computed<readonly DataTableColumn[]>(() => [
  { key: 'name', label: 'Name' },
  { key: 'dateOfBirth', label: 'Date of birth' },
  { key: 'gender', label: 'Gender' },
  { key: 'homeAddress', label: 'Home address' },
  ...(props.canManage ? [{ key: 'actions', label: 'Actions' }] : []),
])

const GENDER_OPTIONS: readonly SelectOption[] = [
  { value: '', label: 'Not recorded' },
  { value: 'Male', label: 'Male' },
  { value: 'Female', label: 'Female' },
]

/** The row being edited, `'new'` while adding one, or null when the form is closed. */
const editing = ref<BrokerChild | 'new' | null>(null)
const form = reactive({ name: '', dateOfBirth: '', gender: '', homeAddress: '' })

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
useUnsavedChanges(() => editing.value !== null && JSON.stringify(form) !== editStart)
const errors = ref<FieldErrors>({})
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const removing = ref<BrokerChild | null>(null)
const dialogError = ref<string | undefined>(undefined)

function label(child: BrokerChild): string {
  return child.name ?? 'this child'
}

function open(child: BrokerChild | 'new'): void {
  editing.value = child
  errors.value = {}
  notice.value = null
  form.name = child === 'new' ? '' : (child.name ?? '')
  form.dateOfBirth = child === 'new' ? '' : (child.dateOfBirth ?? '')
  form.gender = child === 'new' ? '' : (child.gender ?? '')
  form.homeAddress = child === 'new' ? '' : (child.homeAddress ?? '')
  editStart = JSON.stringify(form)
}

function genderOf(value: string): BrokerChildGender | null {
  return value === 'Male' || value === 'Female' ? value : null
}

function close(): void {
  editing.value = null
  errors.value = {}
}

async function save(): Promise<void> {
  const target = editing.value
  if (target === null) {
    return
  }
  busy.value = true
  errors.value = {}
  notice.value = null
  const input = {
    name: optional(form.name),
    dateOfBirth: optional(form.dateOfBirth),
    gender: genderOf(form.gender),
    homeAddress: optional(form.homeAddress),
  }
  try {
    if (target === 'new') {
      await addBrokerChild(props.brokerId, input)
    } else {
      await updateBrokerChild(props.brokerId, target.id, { ...input, version: target.version })
    }
    editing.value = null
    await list.reload()
    notice.value = { tone: 'success', text: target === 'new' ? 'The child was added.' : 'The child was saved.' }
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    notice.value = {
      tone: 'danger',
      text: error.code === 'concurrency.stale' || error.code === 'broker-child.not-found' ? 'Someone else changed this child since the list was loaded. The list has been reloaded.' : error.title,
    }
    if (error.code === 'concurrency.stale' || error.code === 'broker-child.not-found') {
      editing.value = null
      await list.reload()
    }
  } finally {
    busy.value = false
  }
}

async function confirmRemove(): Promise<void> {
  const child = removing.value
  if (child === null) {
    return
  }
  busy.value = true
  dialogError.value = undefined
  try {
    await removeBrokerChild(props.brokerId, child.id)
    removing.value = null
    if (editing.value !== null && editing.value !== 'new' && editing.value.id === child.id) {
      editing.value = null
    }
    await list.reload()
    notice.value = { tone: 'success', text: `${child.name ?? 'The child'} was removed.` }
  } catch (caught) {
    dialogError.value = asApiError(caught).title
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section
    class="card"
    aria-labelledby="broker-children-title"
  >
    <h3
      id="broker-children-title"
      class="section-title"
    >
      Children
    </h3>
    <p class="statement">
      {{ THIRD_PARTY_STATEMENT }}
    </p>
    <ToastMessage
      v-if="notice !== null"
      :tone="notice.tone"
      @dismiss="notice = null"
    >
      {{ notice.text }}
    </ToastMessage>
    <DataTable
      label="Children of the broker"
      :columns="columns"
      :rows="rows"
      :row-key="(row: BrokerChild) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No children have been recorded for this broker."
      @retry="list.reload"
    >
      <template #cell-name="{ row }">
        {{ row.name ?? '–' }}
      </template>
      <template #cell-dateOfBirth="{ row }">
        {{ row.dateOfBirth === null ? '–' : formatDay(row.dateOfBirth) }}
      </template>
      <template #cell-gender="{ row }">
        {{ row.gender ?? '–' }}
      </template>
      <template #cell-homeAddress="{ row }">
        {{ row.homeAddress ?? '–' }}
      </template>
      <template #cell-actions="{ row }">
        <div class="button-row">
          <button
            type="button"
            class="button"
            :aria-label="`Edit ${label(row)}`"
            :disabled="busy"
            @click="open(row)"
          >
            Edit
          </button>
          <button
            type="button"
            class="button"
            :aria-label="`Remove ${label(row)}`"
            :disabled="busy"
            @click="removing = row"
          >
            Remove
          </button>
        </div>
      </template>
    </DataTable>
    <div
      v-if="canManage && editing === null && list.state.value !== 'loading' && list.state.value !== 'error'"
      class="button-row"
    >
      <button
        type="button"
        class="button button--primary"
        @click="open('new')"
      >
        Add child
      </button>
    </div>
    <form
      v-if="canManage && editing !== null"
      class="stack"
      novalidate
      :aria-label="editing === 'new' ? 'Add a child' : 'Edit the child'"
      @submit.prevent="save"
    >
      <div class="form-grid">
        <TextInput
          v-model="form.name"
          label="Name"
          :maxlength="150"
          :errors="fieldErrors(errors, 'name')"
        />
        <TextInput
          v-model="form.dateOfBirth"
          label="Date of birth"
          type="date"
          :errors="fieldErrors(errors, 'dateOfBirth')"
        />
        <SelectInput
          v-model="form.gender"
          label="Gender"
          :options="GENDER_OPTIONS"
          :errors="fieldErrors(errors, 'gender')"
        />
        <TextInput
          v-model="form.homeAddress"
          label="Home address"
          :maxlength="500"
          :errors="fieldErrors(errors, 'homeAddress')"
        />
      </div>
      <div class="button-row">
        <button
          type="button"
          class="button"
          :disabled="busy"
          @click="close"
        >
          Cancel
        </button>
        <button
          type="submit"
          class="button button--primary"
          :disabled="busy"
        >
          {{ editing === 'new' ? 'Add child' : 'Save child' }}
        </button>
      </div>
    </form>
  </section>
  <ConfirmDialog
    v-if="removing !== null"
    title="Remove this child?"
    :message="`${removing.name ?? 'The child'} will be removed from the broker's Additional Details. The change is recorded in the audit trail.`"
    confirm-label="Remove"
    danger
    :busy="busy"
    :error-message="dialogError"
    @confirm="confirmRemove"
    @cancel="removing = null; dialogError = undefined"
  />
</template>

<style scoped>
.section-title {
  margin: 0;
  font-size: 1.0625rem;
}

.statement {
  margin: 0;
  padding: 0.5rem 0.75rem;
  border-left: 3px solid var(--status-info);
  background: var(--status-info-soft);
  font-size: 0.875rem;
}
</style>

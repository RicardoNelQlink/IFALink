<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { FieldErrors } from '../../api/client'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatDay } from '../admin/format'
import { THIRD_PARTY_STATEMENT, fieldErrors, optional } from './additionalDetails'
import {
  addBrokerPersonalAssistant,
  listBrokerPersonalAssistants,
  removeBrokerPersonalAssistant,
  updateBrokerPersonalAssistant,
  type BrokerPersonalAssistant,
} from './brokersApi'

/**
 * The Personal Assistants section of the Additional Details tab (E09-R04, domain model 4.7; W078): repeating, added, edited
 * and removed, with the third-party statement (E09-R09). Not the assistant named on Broker Details. Every field is optional,
 * but a row needs at least one. Adding, editing and removing need `relationship.manage`.
 */
const props = defineProps<{ brokerId: string; canManage: boolean }>()

const list = useApiQuery((signal) => listBrokerPersonalAssistants(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId], isEmpty: (page) => page.items.length === 0 })
const rows = computed(() => list.data.value?.items ?? [])

const columns = computed<readonly DataTableColumn[]>(() => [
  { key: 'name', label: 'Name' },
  { key: 'contactNumber', label: 'Contact number' },
  { key: 'email', label: 'Email' },
  { key: 'dateOfBirth', label: 'Date of birth' },
  { key: 'role', label: 'Role' },
  ...(props.canManage ? [{ key: 'actions', label: 'Actions' }] : []),
])

/** The row being edited, `'new'` while adding one, or null when the form is closed. */
const editing = ref<BrokerPersonalAssistant | 'new' | null>(null)
const form = reactive({ name: '', contactNumber: '', email: '', dateOfBirth: '', role: '' })

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
useUnsavedChanges(() => editing.value !== null && JSON.stringify(form) !== editStart)
const errors = ref<FieldErrors>({})
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)
const removing = ref<BrokerPersonalAssistant | null>(null)
const dialogError = ref<string | undefined>(undefined)

function label(assistant: BrokerPersonalAssistant): string {
  return assistant.name ?? 'this personal assistant'
}

function open(assistant: BrokerPersonalAssistant | 'new'): void {
  editing.value = assistant
  errors.value = {}
  notice.value = null
  form.name = assistant === 'new' ? '' : (assistant.name ?? '')
  form.contactNumber = assistant === 'new' ? '' : (assistant.contactNumber ?? '')
  form.email = assistant === 'new' ? '' : (assistant.email ?? '')
  form.dateOfBirth = assistant === 'new' ? '' : (assistant.dateOfBirth ?? '')
  form.role = assistant === 'new' ? '' : (assistant.role ?? '')
  editStart = JSON.stringify(form)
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
    contactNumber: optional(form.contactNumber),
    email: optional(form.email),
    dateOfBirth: optional(form.dateOfBirth),
    role: optional(form.role),
  }
  try {
    if (target === 'new') {
      await addBrokerPersonalAssistant(props.brokerId, input)
    } else {
      await updateBrokerPersonalAssistant(props.brokerId, target.id, { ...input, version: target.version })
    }
    editing.value = null
    await list.reload()
    notice.value = { tone: 'success', text: target === 'new' ? 'The personal assistant was added.' : 'The personal assistant was saved.' }
  } catch (caught) {
    const error = asApiError(caught)
    const changed = error.code === 'concurrency.stale' || error.code === 'broker-personal-assistant.not-found'
    errors.value = error.fieldErrors
    notice.value = { tone: 'danger', text: changed ? 'Someone else changed this personal assistant since the list was loaded. The list has been reloaded.' : error.title }
    if (changed) {
      editing.value = null
      await list.reload()
    }
  } finally {
    busy.value = false
  }
}

async function confirmRemove(): Promise<void> {
  const assistant = removing.value
  if (assistant === null) {
    return
  }
  busy.value = true
  dialogError.value = undefined
  try {
    await removeBrokerPersonalAssistant(props.brokerId, assistant.id)
    removing.value = null
    if (editing.value !== null && editing.value !== 'new' && editing.value.id === assistant.id) {
      editing.value = null
    }
    await list.reload()
    notice.value = { tone: 'success', text: `${assistant.name ?? 'The personal assistant'} was removed.` }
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
    aria-labelledby="broker-assistants-title"
  >
    <h3
      id="broker-assistants-title"
      class="section-title"
    >
      Personal Assistants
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
      label="Personal assistants of the broker"
      :columns="columns"
      :rows="rows"
      :row-key="(row: BrokerPersonalAssistant) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No personal assistants have been recorded for this broker."
      @retry="list.reload"
    >
      <template #cell-name="{ row }">
        {{ row.name ?? '–' }}
      </template>
      <template #cell-contactNumber="{ row }">
        {{ row.contactNumber ?? '–' }}
      </template>
      <template #cell-email="{ row }">
        {{ row.email ?? '–' }}
      </template>
      <template #cell-dateOfBirth="{ row }">
        {{ row.dateOfBirth === null ? '–' : formatDay(row.dateOfBirth) }}
      </template>
      <template #cell-role="{ row }">
        {{ row.role ?? '–' }}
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
        Add personal assistant
      </button>
    </div>
    <form
      v-if="canManage && editing !== null"
      class="stack"
      novalidate
      :aria-label="editing === 'new' ? 'Add a personal assistant' : 'Edit the personal assistant'"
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
          v-model="form.contactNumber"
          label="Contact number"
          type="tel"
          :maxlength="20"
          :errors="fieldErrors(errors, 'contactNumber')"
        />
        <TextInput
          v-model="form.email"
          label="Email"
          type="email"
          :maxlength="254"
          :errors="fieldErrors(errors, 'email')"
        />
        <TextInput
          v-model="form.dateOfBirth"
          label="Date of birth"
          type="date"
          :errors="fieldErrors(errors, 'dateOfBirth')"
        />
        <TextInput
          v-model="form.role"
          label="Role"
          :maxlength="100"
          :errors="fieldErrors(errors, 'role')"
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
          {{ editing === 'new' ? 'Add personal assistant' : 'Save personal assistant' }}
        </button>
      </div>
    </form>
  </section>
  <ConfirmDialog
    v-if="removing !== null"
    title="Remove this personal assistant?"
    :message="`${removing.name ?? 'The personal assistant'} will be removed from the broker's Additional Details. The change is recorded in the audit trail.`"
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

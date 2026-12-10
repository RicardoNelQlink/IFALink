<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { FieldErrors } from '../../api/client'
import DataTable, { type DataTableColumn } from '../../components/DataTable.vue'
import FormField from '../../components/FormField.vue'
import TextInput from '../../components/TextInput.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { formatDateTime, formatDay } from '../admin/format'
import { fieldErrors, optional } from './additionalDetails'
import { addBrokerMeetingNote, listBrokerMeetingNotes, updateBrokerMeetingNote, type BrokerMeetingNote } from './brokersApi'

/**
 * The Meeting Notes tab of the broker profile (E09-R06, FR10.3; W079): the broker's meeting notes newest first, each with its
 * date, attendees, notes and author (IFALink-w9c), and a form to add one. Every field is required. The author may edit their own note within 24
 * hours of saving it (OI-48): Edit shows only on a note the API marks editable, and the API decides again when it is saved.
 * The tab is shown only to a user holding `relationship.manage` (E09 section 7).
 */
const props = defineProps<{ brokerId: string }>()

const ATTENDEES_MAX = 500
const NOTES_MAX = 4000
/** The refusals of an edit that leave the note as it is: the list is reloaded so that it shows what the API holds. */
const REFUSED = new Map<string, string>([
  ['broker-meeting-note.not-author', 'Only the author of a meeting note can edit it.'],
  ['broker-meeting-note.edit-window-closed', 'This meeting note can no longer be edited: notes can be edited only within 24 hours of saving them.'],
  ['broker-meeting-note.not-found', 'This meeting note is no longer available.'],
  ['concurrency.stale', 'This meeting note was changed since the list was loaded.'],
])

const list = useApiQuery((signal) => listBrokerMeetingNotes(props.brokerId, signal), { refusal: 'inline', watch: [() => props.brokerId], isEmpty: (page) => page.items.length === 0 })
const rows = computed(() => list.data.value?.items ?? [])

const columns: readonly DataTableColumn[] = [
  { key: 'meetingDate', label: 'Meeting date' },
  { key: 'attendees', label: 'Attendees' },
  { key: 'notes', label: 'Notes' },
  { key: 'createdByName', label: 'Added by' },
  { key: 'actions', label: 'Actions' },
]

/** The note being edited, `'new'` while adding one, or null when the form is closed. */
const editing = ref<BrokerMeetingNote | 'new' | null>(null)
const form = reactive({ meetingDate: '', attendees: '', notes: '' })

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
useUnsavedChanges(() => editing.value !== null && JSON.stringify(form) !== editStart)
const errors = ref<FieldErrors>({})
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)

function open(note: BrokerMeetingNote | 'new'): void {
  editing.value = note
  errors.value = {}
  notice.value = null
  form.meetingDate = note === 'new' ? '' : note.meetingDate
  form.attendees = note === 'new' ? '' : note.attendees
  form.notes = note === 'new' ? '' : note.notes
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
  const input = { meetingDate: optional(form.meetingDate), attendees: form.attendees.trim(), notes: form.notes.trim() }
  try {
    if (target === 'new') {
      await addBrokerMeetingNote(props.brokerId, input)
    } else {
      await updateBrokerMeetingNote(props.brokerId, target.id, { ...input, version: target.version })
    }
    editing.value = null
    await list.reload()
    notice.value = { tone: 'success', text: target === 'new' ? 'The meeting note was added.' : 'The meeting note was saved.' }
  } catch (caught) {
    const error = asApiError(caught)
    errors.value = error.fieldErrors
    const refused = REFUSED.get(error.code)
    notice.value = { tone: 'danger', text: refused === undefined ? error.title : `${refused} The list has been reloaded.` }
    if (refused !== undefined) {
      editing.value = null
      await list.reload()
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section
    class="card stack"
    aria-labelledby="broker-meeting-notes-title"
  >
    <h2
      id="broker-meeting-notes-title"
      class="panel-title"
    >
      Meeting Notes
    </h2>
    <ToastMessage
      v-if="notice !== null"
      :tone="notice.tone"
      @dismiss="notice = null"
    >
      {{ notice.text }}
    </ToastMessage>
    <DataTable
      label="Meeting notes of the broker, newest first"
      :columns="columns"
      :rows="rows"
      :row-key="(row: BrokerMeetingNote) => row.id"
      :state="list.state.value"
      :error="list.error.value"
      empty-message="No meeting notes have been recorded for this broker."
      @retry="list.reload"
    >
      <template #cell-meetingDate="{ row }">
        {{ formatDay(row.meetingDate) }}
      </template>
      <template #cell-notes="{ row }">
        <span class="notes">{{ row.notes }}</span>
      </template>
      <template #cell-createdByName="{ row }">
        {{ row.createdByName ?? '' }}
      </template>
      <template #cell-actions="{ row }">
        <button
          v-if="row.canEdit"
          type="button"
          class="button"
          :aria-label="`Edit the note of ${formatDay(row.meetingDate)}`"
          :title="`You can edit this note until ${formatDateTime(row.editableUntil)}`"
          :disabled="busy"
          @click="open(row)"
        >
          Edit
        </button>
        <span
          v-else
          class="read-only"
        >Read-only</span>
      </template>
    </DataTable>
    <div
      v-if="editing === null && list.state.value !== 'loading' && list.state.value !== 'error'"
      class="button-row"
    >
      <button
        type="button"
        class="button button--primary"
        @click="open('new')"
      >
        Add meeting note
      </button>
    </div>
    <form
      v-if="editing !== null"
      class="stack"
      novalidate
      :aria-label="editing === 'new' ? 'Add a meeting note' : 'Edit the meeting note'"
      @submit.prevent="save"
    >
      <p
        v-if="editing !== 'new'"
        class="hint"
      >
        You can edit this note until {{ formatDateTime(editing.editableUntil) }}. After that it is read-only.
      </p>
      <div class="form-grid">
        <TextInput
          v-model="form.meetingDate"
          label="Meeting date"
          type="date"
          required
          :errors="fieldErrors(errors, 'meetingDate')"
        />
        <TextInput
          v-model="form.attendees"
          label="Attendees"
          required
          :maxlength="ATTENDEES_MAX"
          :errors="fieldErrors(errors, 'attendees')"
        />
      </div>
      <FormField
        v-slot="{ id, describedby, invalid }"
        label="Notes"
        required
        :errors="fieldErrors(errors, 'notes')"
      >
        <textarea
          :id="id"
          v-model="form.notes"
          class="form-control"
          rows="5"
          required
          :maxlength="NOTES_MAX"
          :aria-describedby="describedby"
          :aria-invalid="invalid ? 'true' : undefined"
        />
      </FormField>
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
          {{ editing === 'new' ? 'Add meeting note' : 'Save meeting note' }}
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.panel-title {
  margin: 0;
  font-size: 1.125rem;
}

.notes {
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.read-only,
.hint {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.hint {
  margin: 0;
}
</style>

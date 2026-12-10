<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import FormField from '../../components/FormField.vue'
import LookupSelect from '../../components/LookupSelect.vue'
import SelectInput, { type SelectOption } from '../../components/SelectInput.vue'
import { asApiError } from '../../composables/useApiQuery'
import { listCaseTasks, type TaskView } from '../cases/caseDetailApi'
import { ACCEPT_ATTRIBUTE, fileProblem, MAX_DESCRIPTION_LENGTH, uploadDocument, uploadFailure, type DocumentView } from './documentsApi'

/**
 * Uploads a document against a case, or against one of its tasks (`document.upload`, E10-R04): one file of at
 * most 25 MB of an accepted type, its document type and an optional description. The checks here give
 * immediate feedback; the API checks everything again. The file is sent once and never kept or logged.
 */
const props = defineProps<{
  caseId: string
  /** The document type chosen when the dialog opens, for a screen that knows the type it needs next; the user may change it. */
  preselectedTypeId?: string
}>()
const emit = defineEmits<{ uploaded: [document: DocumentView]; cancel: [] }>()

const file = ref<File | null>(null)
const documentTypeId = ref(props.preselectedTypeId ?? '')
const description = ref('')
const taskId = ref('')
const tasks = ref<TaskView[]>([])
const busy = ref(false)
const failure = ref<string | undefined>(undefined)
const fileErrors = ref<string[]>([])
const typeErrors = ref<string[]>([])
const descriptionErrors = ref<string[]>([])

const taskOptions = computed<SelectOption[]>(() => [{ value: '', label: 'The whole case' }, ...tasks.value.map((task) => ({ value: task.id, label: task.title }))])
const incomplete = computed(() => file.value === null || documentTypeId.value === '' || fileErrors.value.length > 0)

onMounted(async () => {
  try {
    tasks.value = await listCaseTasks(props.caseId)
  } catch {
    tasks.value = []
  }
})

function onFile(event: Event): void {
  const chosen = (event.target as HTMLInputElement).files?.[0] ?? null
  file.value = chosen
  const problem = chosen === null ? null : fileProblem(chosen)
  fileErrors.value = problem === null ? [] : [problem]
}

async function confirm(): Promise<void> {
  const chosen = file.value
  if (chosen === null || busy.value) {
    return
  }
  typeErrors.value = []
  descriptionErrors.value = []
  failure.value = undefined
  if (description.value.length > MAX_DESCRIPTION_LENGTH) {
    descriptionErrors.value = [`The description can be at most ${String(MAX_DESCRIPTION_LENGTH)} characters.`]
    return
  }
  busy.value = true
  try {
    const created = await uploadDocument(props.caseId, taskId.value === '' ? null : taskId.value, { file: chosen, documentTypeId: documentTypeId.value, description: description.value })
    emit('uploaded', created)
  } catch (caught) {
    const result = uploadFailure(asApiError(caught))
    fileErrors.value = result.fields.file
    typeErrors.value = result.fields.documentTypeId
    descriptionErrors.value = result.fields.description
    failure.value = result.message ?? undefined
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    title="Upload document"
    message="Choose a file of up to 25 MB. The document is scanned for malware before it can be opened."
    confirm-label="Upload"
    :busy="busy"
    :confirm-disabled="incomplete"
    :error-message="failure"
    @confirm="confirm"
    @cancel="emit('cancel')"
  >
    <div class="upload">
      <FormField
        v-slot="{ id, describedby, invalid }"
        label="File"
        hint="PDF, PNG, JPG, DOC, DOCX, XLS, XLSX, MSG or TXT."
        :errors="fileErrors"
        required
      >
        <input
          :id="id"
          type="file"
          class="form-control"
          :accept="ACCEPT_ATTRIBUTE"
          :disabled="busy"
          :aria-describedby="describedby"
          :aria-invalid="invalid ? 'true' : undefined"
          @change="onFile"
        >
      </FormField>
      <LookupSelect
        v-model="documentTypeId"
        list="document-types"
        label="Document type"
        :errors="typeErrors"
        :disabled="busy"
      />
      <SelectInput
        v-model="taskId"
        label="Attach to"
        :options="taskOptions"
        :disabled="busy"
      />
      <FormField
        v-slot="{ id, describedby, invalid }"
        label="Description"
        :errors="descriptionErrors"
      >
        <textarea
          :id="id"
          v-model="description"
          class="form-control"
          rows="2"
          :maxlength="MAX_DESCRIPTION_LENGTH"
          :disabled="busy"
          :aria-describedby="describedby"
          :aria-invalid="invalid ? 'true' : undefined"
        />
      </FormField>
      <p
        v-if="busy"
        role="status"
      >
        Uploading…
      </p>
    </div>
  </ConfirmDialog>
</template>

<style scoped>
.upload {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 0.75rem;
}

.upload p {
  margin: 0;
}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import FormField from '../../components/FormField.vue'
import { asApiError } from '../../composables/useApiQuery'
import { ACCEPT_ATTRIBUTE, fileProblem, newVersionFailure, uploadNewVersion, type DocumentView } from './documentsApi'

/**
 * Uploads a new version of a document (`document.upload`, E10-R07): one file of at most 25 MB of an accepted
 * type, with no type or description. The document's concurrency token goes with it, so a change made by
 * someone else is refused rather than overwritten. The API checks everything again.
 */
const props = defineProps<{ document: DocumentView }>()
const emit = defineEmits<{ uploaded: [document: DocumentView]; cancel: []; refused: [message: string] }>()

const file = ref<File | null>(null)
const busy = ref(false)
const failure = ref<string | undefined>(undefined)
const fileErrors = ref<string[]>([])

const incomplete = computed(() => file.value === null || fileErrors.value.length > 0)

function onFile(event: Event): void {
  const chosen = (event.target as HTMLInputElement).files?.[0] ?? null
  file.value = chosen
  failure.value = undefined
  const problem = chosen === null ? null : fileProblem(chosen)
  fileErrors.value = problem === null ? [] : [problem]
}

async function confirm(): Promise<void> {
  const chosen = file.value
  if (chosen === null || busy.value) {
    return
  }
  failure.value = undefined
  busy.value = true
  try {
    emit('uploaded', await uploadNewVersion(props.document, chosen))
  } catch (caught) {
    const result = newVersionFailure(asApiError(caught))
    if (result.reload) {
      emit('refused', result.message)
    } else {
      failure.value = result.message
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    :title="`Upload new version of ${document.fileName}`"
    message="Choose a file of up to 25 MB. Earlier versions are kept. The new version is scanned for malware before it can be opened."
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

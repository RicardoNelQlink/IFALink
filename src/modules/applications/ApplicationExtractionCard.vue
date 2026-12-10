<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import StatusPill, { type StatusTone } from '../../components/StatusPill.vue'
import { formatDateTime } from '../admin/format'
import { formFileProblem, type ExtractionView } from './applicationApi'

/**
 * The application form and what was read from it (E06-R05 to E06-R07): upload the PDF, see whether it is being read,
 * was read, matched no template or failed, and confirm the extracted values, which records who and when. A form that
 * could not be read leaves the application to be captured manually (E06-R02).
 */
const props = defineProps<{
  extraction: ExtractionView | null
  canUpload: boolean
  canConfirm: boolean
  busy: boolean
  /** The read has been polled for as long as the screen will; the user is told it is still pending. */
  gaveUp: boolean
}>()

const emit = defineEmits<{ upload: [file: File]; confirm: [] }>()

const inputId = useId()
const chosen = ref<File | null>(null)
const problem = ref<string | null>(null)

const TONES: Readonly<Record<string, StatusTone>> = { Pending: 'info', Extracted: 'success', TemplateNotMatched: 'warning', Failed: 'danger' }
const LABELS: Readonly<Record<string, string>> = { Pending: 'Being read', Extracted: 'Extracted', TemplateNotMatched: 'Template not matched', Failed: 'Read failed' }

const status = computed(() => props.extraction?.status ?? null)
const unconfirmed = computed(() => props.extraction !== null && props.extraction.status === 'Extracted' && !props.extraction.isConfirmed)

function onChoose(event: Event): void {
  const file = (event.target as HTMLInputElement).files?.[0] ?? null
  problem.value = file === null ? null : formFileProblem(file)
  chosen.value = problem.value === null ? file : null
}

function upload(): void {
  if (chosen.value !== null) {
    emit('upload', chosen.value)
    chosen.value = null
    const input = document.getElementById(inputId)
    if (input instanceof HTMLInputElement) {
      input.value = ''
    }
  }
}
</script>

<template>
  <section
    class="card extraction"
    aria-labelledby="application-form-heading"
  >
    <h2 id="application-form-heading">
      Application form
    </h2>
    <p
      v-if="extraction === null"
      class="extraction__note"
    >
      No application form has been uploaded. Upload the PDF to read its values, or capture the application manually below.
    </p>
    <template v-else>
      <p class="extraction__line">
        <StatusPill
          :status="extraction.status"
          :label="LABELS[extraction.status] ?? extraction.status"
          :tone="TONES[extraction.status]"
        />
        <span>
          Uploaded {{ formatDateTime(extraction.uploadedAt) }}<template v-if="extraction.uploadedByName !== null"> by {{ extraction.uploadedByName }}</template>
        </span>
      </p>
      <p
        v-if="status === 'Pending'"
        class="extraction__note"
        role="status"
      >
        The form is being read. The values appear here when the read has finished, and you are notified.
      </p>
      <p
        v-if="status === 'Pending' && gaveUp"
        class="extraction__note extraction__note--warning"
      >
        The read is taking longer than expected. This screen has stopped checking; reload the page later to see the result.
      </p>
      <p
        v-if="status === 'TemplateNotMatched' || status === 'Failed'"
        class="extraction__note extraction__note--warning"
      >
        {{ extraction.message ?? (status === 'Failed' ? 'The form could not be read.' : 'The form did not match a template for this provider.') }}
        Capture the application manually below.
      </p>
      <template v-if="status === 'Extracted'">
        <p
          v-if="extraction.isConfirmed"
          class="extraction__note"
        >
          Extracted values confirmed by {{ extraction.confirmedByName ?? 'a user' }} on {{ formatDateTime(extraction.confirmedAt) }}.
        </p>
        <template v-else>
          <p class="extraction__note extraction__note--warning">
            Review the values read from the form, correct any that are flagged, then confirm them. The application cannot be submitted until you do.
          </p>
          <div
            v-if="canConfirm"
            class="button-row"
          >
            <button
              type="button"
              class="button button--primary"
              :disabled="busy || !unconfirmed"
              @click="emit('confirm')"
            >
              Confirm extracted values
            </button>
          </div>
        </template>
      </template>
    </template>

    <div
      v-if="canUpload"
      class="extraction__upload"
    >
      <div class="form-field">
        <label
          :for="inputId"
          class="form-field__label"
        >{{ extraction === null ? 'Application form (PDF)' : 'Upload a new application form (PDF)' }}</label>
        <input
          :id="inputId"
          type="file"
          accept=".pdf,application/pdf"
          class="form-control"
          :disabled="busy"
          @change="onChoose"
        >
        <p
          v-if="problem !== null"
          class="form-field__error"
          role="alert"
        >
          {{ problem }}
        </p>
      </div>
      <button
        type="button"
        class="button"
        :disabled="busy || chosen === null"
        @click="upload"
      >
        Upload form
      </button>
    </div>
  </section>
</template>

<style scoped>
.extraction__line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  margin: 0;
}

.extraction__note {
  margin: 0;
  color: var(--text-secondary);
}

.extraction__note--warning {
  color: var(--status-warning);
}

.extraction__upload {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.75rem;
}
</style>

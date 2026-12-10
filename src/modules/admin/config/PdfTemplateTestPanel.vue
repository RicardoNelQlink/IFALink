<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import ViewState, { type ViewStateName } from '../../../components/ViewState.vue'
import { asApiError } from '../../../composables/useApiQuery'
import { failureText } from './common'
import { loadTestExtraction, pdfFileProblem, startTestExtraction, type PdfTemplate, type TestExtraction } from './pdfTemplates'

/**
 * Test with a sample (E06-R05): one PDF is uploaded and read against this template only; nothing is saved to any
 * application. The result is read back until it is no longer Pending, then each capture field shows what was extracted.
 */
const props = defineProps<{ template: PdfTemplate }>()

/** How often the result is read back, and how long to wait before asking the user to come back later. */
const POLL_MS = 2000
const GIVE_UP_MS = 3 * 60 * 1000

const file = ref<File | null>(null)
const problems = ref<string[]>([])
const result = ref<TestExtraction | null>(null)
const failure = ref<string | undefined>(undefined)
const correlationId = ref<string | undefined>(undefined)
const uploading = ref(false)
const timedOut = ref(false)
let timer: ReturnType<typeof setInterval> | null = null
let started = 0
let reading = false

const state = computed<ViewStateName>(() => {
  if (uploading.value || result.value?.status === 'Pending') {
    return 'loading'
  }
  if (failure.value !== undefined) {
    return 'error'
  }
  return result.value === null ? 'empty' : 'data'
})

function stop(): void {
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

async function poll(testId: string): Promise<void> {
  if (reading) {
    return
  }
  reading = true
  try {
    const next = await loadTestExtraction(props.template.id, testId)
    if (timer !== null || next.status !== 'Pending') {
      result.value = next
    }
    if (next.status !== 'Pending') {
      stop()
    }
  } catch (caught) {
    const error = asApiError(caught)
    if (error.status === 404 || error.status === 403) {
      failure.value = failureText(error, 'test result')
      correlationId.value = error.correlationId ?? undefined
      stop()
    }
  } finally {
    reading = false
  }
  if (timer !== null && Date.now() - started > GIVE_UP_MS) {
    stop()
    timedOut.value = true
  }
}

function pick(event: Event): void {
  const chosen = (event.target as HTMLInputElement).files?.[0] ?? null
  file.value = chosen
  const problem = chosen === null ? null : pdfFileProblem(chosen)
  problems.value = problem === null ? [] : [problem]
}

async function run(): Promise<void> {
  if (file.value === null) {
    problems.value = ['Choose a sample PDF.']
    return
  }
  stop()
  failure.value = undefined
  timedOut.value = false
  result.value = null
  uploading.value = true
  try {
    const started202 = await startTestExtraction(props.template.id, file.value)
    result.value = started202
    if (started202.status === 'Pending') {
      started = Date.now()
      timer = setInterval(() => void poll(started202.id), POLL_MS)
    }
  } catch (caught) {
    const error = asApiError(caught)
    const fileErrors = error.fieldErrors['file']
    failure.value = fileErrors !== undefined && fileErrors.length > 0 ? fileErrors.join(' ') : failureText(error, 'PDF template')
    correlationId.value = error.correlationId ?? undefined
  } finally {
    uploading.value = false
  }
}

const OVERALL: Record<string, string> = {
  Extracted: 'The sample was read.',
  TemplateNotMatched: 'The sample does not match this template.',
  Failed: 'The sample could not be read.',
}

const FIELD_STATUS: Record<string, string> = { Extracted: 'Extracted', NotFound: 'Not found', Invalid: 'Invalid' }

onBeforeUnmount(stop)
</script>

<template>
  <section
    class="card stack"
    aria-label="Test with a sample"
  >
    <h2>Test with a sample</h2>
    <p class="note">
      Upload a filled-in PDF to see what would be extracted with the current mappings. The sample is only read; it is not attached to any application.
    </p>
    <form
      class="row"
      novalidate
      @submit.prevent="run"
    >
      <label>
        Sample PDF
        <input
          type="file"
          accept="application/pdf,.pdf"
          :disabled="uploading"
          @change="pick"
        >
      </label>
      <button
        type="submit"
        class="button button--primary"
        :disabled="uploading || problems.length > 0"
      >
        Test extraction
      </button>
    </form>
    <p
      v-for="message in problems"
      :key="message"
      class="outcome outcome--danger"
      role="alert"
    >
      {{ message }}
    </p>
    <ViewState
      :state="state"
      :error-message="failure"
      :correlation-id="correlationId"
      empty-message="No sample has been tested yet."
      @retry="run"
    >
      <div
        v-if="result !== null"
        class="stack"
        aria-live="polite"
      >
        <p>
          <strong>{{ result.fileName }}</strong>:
          {{ OVERALL[result.status] ?? result.status }}
          <span v-if="result.message !== null"> {{ result.message }}</span>
        </p>
        <table
          v-if="result.fields.length > 0"
          class="results"
        >
          <caption class="sr-only">
            Extraction result for each capture field
          </caption>
          <thead>
            <tr>
              <th scope="col">
                Capture field
              </th>
              <th scope="col">
                PDF field
              </th>
              <th scope="col">
                Value
              </th>
              <th scope="col">
                Result
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in result.fields"
              :key="item.captureFieldCode"
            >
              <th scope="row">
                {{ item.captureFieldCode }}
              </th>
              <td>{{ item.pdfFieldName }}</td>
              <td>{{ item.value ?? '–' }}</td>
              <td>
                {{ FIELD_STATUS[item.status] ?? item.status }}<span v-if="item.message !== null">: {{ item.message }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </ViewState>
    <p
      v-if="state === 'loading' && !uploading"
      class="note"
      role="status"
    >
      Reading the sample.
    </p>
    <p
      v-if="timedOut"
      class="note"
      role="status"
    >
      The sample is still being read. Try the test again later.
    </p>
  </section>
</template>

<style scoped>
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: flex-end;
}

.results {
  width: 100%;
  border-collapse: collapse;
}

.results th,
.results td {
  padding: 0.5rem;
  text-align: left;
  border-bottom: 1px solid var(--border-default);
}
</style>

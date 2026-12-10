<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { asApiError } from '../../composables/useApiQuery'
import ApplicationExtractionCard from '../applications/ApplicationExtractionCard.vue'
import { confirmExtraction, getExtraction, refusalMessage, uploadApplicationForm, type ExtractionView } from '../applications/applicationApi'
import type { MembershipExtractionSummary } from './membershipApi'

/**
 * The membership application form and what was read from it (E08-R03, E08-R04): upload, the read in the background
 * (polled until it has finished), and the confirmation of the extracted values. It tells its screen when the form was
 * uploaded, read or confirmed so that the screen fills the fields the user has not captured; it never changes a field.
 */
const props = defineProps<{
  caseId: string
  /** The extraction as the screen read it; null when no form has been uploaded. */
  summary: MembershipExtractionSummary | null
  canChange: boolean
}>()

const emit = defineEmits<{ changed: []; notice: [tone: 'success' | 'danger', text: string] }>()

const POLL_MS = 3000
/** About five minutes of polling; after that the card says the read is still pending. */
const MAX_POLLS = 100

const extraction = ref<ExtractionView | null>(null)
const busy = ref(false)
const gaveUp = ref(false)

let timer: ReturnType<typeof setTimeout> | null = null
let polls = 0
let gone = false

function stopPolling(): void {
  if (timer !== null) {
    clearTimeout(timer)
    timer = null
  }
}

function schedule(): void {
  stopPolling()
  timer = setTimeout(() => void poll(), POLL_MS)
}

function failed(caught: unknown): void {
  const error = asApiError(caught)
  if (!error.handled) {
    emit('notice', 'danger', refusalMessage(error))
  }
}

async function poll(): Promise<void> {
  timer = null
  polls += 1
  try {
    const latest = (await getExtraction(props.caseId)).extraction
    if (gone) {
      return
    }
    if (latest !== null && latest.status !== 'Pending') {
      extraction.value = latest
      emit('changed')
      return
    }
  } catch {
    // A failed check is tried again at the next interval.
  }
  if (gone) {
    return
  }
  if (polls >= MAX_POLLS) {
    gaveUp.value = true
    return
  }
  schedule()
}

async function load(): Promise<void> {
  try {
    extraction.value = (await getExtraction(props.caseId)).extraction
  } catch (caught) {
    failed(caught)
  }
}

watch(
  () => props.summary?.id ?? null,
  (id) => {
    if (id === null) {
      extraction.value = null
    } else if (extraction.value?.id !== id) {
      void load()
    }
  },
  { immediate: true },
)

watch(
  () => extraction.value?.status,
  (status) => {
    if (status === 'Pending' && !gaveUp.value) {
      polls = 0
      schedule()
    } else {
      stopPolling()
    }
  },
  { immediate: true },
)

async function onUpload(file: File): Promise<void> {
  busy.value = true
  try {
    extraction.value = await uploadApplicationForm(props.caseId, file)
    gaveUp.value = false
    emit('notice', 'success', `${file.name} is uploaded and is being read.`)
    emit('changed')
  } catch (caught) {
    const error = asApiError(caught)
    if (error.status === 400 && error.fieldErrors['file'] !== undefined) {
      emit('notice', 'danger', error.fieldErrors['file'].join(' '))
    } else {
      failed(caught)
    }
  } finally {
    busy.value = false
  }
}

async function onConfirm(): Promise<void> {
  const current = extraction.value
  if (current === null) {
    return
  }
  busy.value = true
  try {
    extraction.value = await confirmExtraction(props.caseId, current.id, current.version)
    emit('notice', 'success', 'The extracted values are confirmed.')
    emit('changed')
  } catch (caught) {
    failed(caught)
  } finally {
    busy.value = false
  }
}

onBeforeUnmount(() => {
  gone = true
  stopPolling()
})
</script>

<template>
  <ApplicationExtractionCard
    :extraction="extraction"
    :can-upload="canChange"
    :can-confirm="canChange"
    :busy="busy"
    :gave-up="gaveUp"
    @upload="onUpload"
    @confirm="onConfirm"
  />
</template>

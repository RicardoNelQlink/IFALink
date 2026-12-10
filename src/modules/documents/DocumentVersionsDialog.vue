<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import StatusPill from '../../components/StatusPill.vue'
import ViewState from '../../components/ViewState.vue'
import { asApiError } from '../../composables/useApiQuery'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatDateTime } from '../admin/format'
import { formatSize, listDocumentVersions, openFailure, readDocumentVersionContent, scanLabel, type DocumentVersionView } from './documentsApi'
import { openInNewTab } from './openFile'

/**
 * The version history of one document (E10-R07): every version, newest first, with who uploaded it and when.
 * A version whose malware scan is clean can be opened; the read link is used once, in a new window, and never kept.
 */
const props = defineProps<{
  documentId: string
  fileName: string
  /** Names an uploader the API gave no name for. */
  userName: (id: string | null) => string
}>()

const emit = defineEmits<{ close: [] }>()

const id = useId()
const dialog = ref<HTMLDialogElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
const openingNumber = ref<number | null>(null)
const failure = ref<string | null>(null)

const list = useKeysetList<DocumentVersionView>((cursor, signal) => listDocumentVersions(props.documentId, cursor, signal), [], { refusal: 'inline' })

async function open(version: DocumentVersionView): Promise<void> {
  if (openingNumber.value !== null) {
    return
  }
  openingNumber.value = version.versionNumber
  failure.value = null
  try {
    await openInNewTab(() => readDocumentVersionContent(props.documentId, version.versionNumber), version.fileName)
  } catch (caught) {
    failure.value = openFailure(asApiError(caught))
    void list.reload()
  } finally {
    openingNumber.value = null
  }
}

/** Escape: the dialog stays open until the parent removes it. */
function onCancel(event: Event): void {
  event.preventDefault()
  emit('close')
}

onMounted(() => {
  dialog.value?.showModal()
  void nextTick(() => closeButton.value?.focus())
})

onBeforeUnmount(() => {
  dialog.value?.close()
})
</script>

<template>
  <dialog
    ref="dialog"
    class="dialog"
    :aria-labelledby="`${id}-title`"
    @cancel="onCancel"
  >
    <h2
      :id="`${id}-title`"
      class="dialog__title"
    >
      Versions of {{ fileName }}
    </h2>
    <p
      v-if="failure !== null"
      class="dialog__error"
      role="alert"
    >
      {{ failure }}
    </p>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.status === 404 ? 'This document no longer exists or is outside your scope.' : list.error.value?.title"
      :error-status="list.error.value?.status"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      empty-message="This document has no versions."
      @retry="list.reload"
    >
      <ol class="history">
        <li
          v-for="version in list.items.value"
          :key="version.id"
          class="history__entry"
        >
          <p class="history__title">
            <strong>Version {{ version.versionNumber }}</strong>
            <span>by {{ version.uploadedByName ?? userName(version.uploadedByUserId) }}</span>
            <time :datetime="version.uploadedAt">{{ formatDateTime(version.uploadedAt) }}</time>
          </p>
          <p>{{ version.fileName }} ({{ formatSize(version.sizeBytes) }})</p>
          <p class="history__scan">
            <StatusPill
              :status="version.scanStatus"
              :label="scanLabel(version.scanStatus)"
              :tone="version.scanStatus === 'Infected' ? 'danger' : version.scanStatus === 'Pending' ? 'info' : 'success'"
            />
            <button
              v-if="version.scanStatus === 'Clean'"
              type="button"
              class="button"
              :disabled="openingNumber !== null"
              :aria-label="`Open version ${String(version.versionNumber)}`"
              @click="open(version)"
            >
              Open
            </button>
            <span v-else-if="version.scanStatus === 'Pending'">Still being scanned</span>
          </p>
        </li>
      </ol>
      <p
        v-if="list.moreError.value !== null"
        role="alert"
      >
        {{ list.moreError.value.title }}
      </p>
      <button
        v-if="list.hasMore.value"
        type="button"
        class="button"
        :disabled="list.loadingMore.value"
        @click="list.loadMore"
      >
        Load more
      </button>
    </ViewState>
    <div class="button-row dialog__actions">
      <button
        ref="closeButton"
        type="button"
        class="button"
        @click="emit('close')"
      >
        Close
      </button>
    </div>
  </dialog>
</template>

<style scoped>
dialog:modal {
  overscroll-behavior: contain;
}

dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background: color-mix(in srgb, var(--bg-app) 70%, transparent);
}

.dialog[open] {
  display: flex;
  flex-direction: column;
}

.dialog {
  width: min(100% - 2rem, 40rem);
  max-height: 90vh;
  padding: 1.5rem;
  overflow-y: auto;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  color: var(--text-primary);
}

.dialog__title {
  margin: 0 0 1rem;
  font-size: 1.125rem;
  overflow-wrap: anywhere;
}

.dialog__error {
  margin: 0 0 0.75rem;
  color: var(--status-danger);
}

.dialog__actions {
  margin-top: 1rem;
}

.history {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.history__entry {
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.history__entry p {
  margin: 0;
  overflow-wrap: anywhere;
}

.history__title {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.history__title strong {
  color: var(--text-primary);
}

.history__scan {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.375rem;
}

.history__scan .button {
  padding: 0.375rem 0.75rem;
}
</style>

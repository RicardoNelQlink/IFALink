<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { asApiError } from '../../composables/useApiQuery'
import type { ApiError } from '../../api/client'
import { downloadExport, saveFile } from './dashboardsApi'

/**
 * The dashboard's one Export button (frame 55, E11-R05): it opens a small menu of the two formats, "Export to CSV" and
 * "Export to Excel", under the caption "The dashboard as filtered". The chosen file is read with the user's token and
 * saved through the browser under the name the server gives it, else `fileName` with the format's extension; a refusal
 * is shown beside the button. A disclosure (button with aria-expanded): Tab moves through the two choices, Escape
 * closes it and returns focus to the button, a click outside closes it.
 */
const props = defineProps<{ csvPath: string; excelPath: string; fileName: string; id: string }>()

const open = ref(false)
const busy = ref(false)
const failure = ref<ApiError | null>(null)
const root = ref<HTMLElement | null>(null)
const button = ref<HTMLButtonElement | null>(null)

function close(returnFocus: boolean): void {
  open.value = false
  if (returnFocus) {
    void nextTick(() => button.value?.focus())
  }
}

function onDocumentPointer(event: PointerEvent): void {
  if (event.target instanceof Node && root.value !== null && !root.value.contains(event.target)) {
    close(false)
  }
}

watch(open, (isOpen) => {
  if (isOpen) {
    document.addEventListener('pointerdown', onDocumentPointer)
  } else {
    document.removeEventListener('pointerdown', onDocumentPointer)
  }
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer)
})

async function run(format: 'csv' | 'xlsx'): Promise<void> {
  if (busy.value) {
    return
  }
  close(true)
  busy.value = true
  failure.value = null
  try {
    saveFile(await downloadExport(format === 'csv' ? props.csvPath : props.excelPath), `${props.fileName}.${format}`)
  } catch (caught) {
    failure.value = asApiError(caught)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div
    ref="root"
    class="export"
    @keydown.esc.stop="open && close(true)"
  >
    <button
      ref="button"
      type="button"
      class="button"
      :disabled="busy"
      :aria-busy="busy ? 'true' : undefined"
      :aria-controls="props.id"
      :aria-expanded="open"
      @click="open = !open"
    >
      {{ busy ? 'Exporting' : 'Export' }}
    </button>
    <div
      v-show="open"
      :id="props.id"
      class="export__panel"
    >
      <ul class="export__list">
        <li>
          <button
            type="button"
            class="export__item"
            @click="run('csv')"
          >
            Export to CSV
          </button>
        </li>
        <li>
          <button
            type="button"
            class="export__item"
            @click="run('xlsx')"
          >
            Export to Excel
          </button>
        </li>
      </ul>
      <p class="export__caption">
        The dashboard as filtered
      </p>
    </div>
    <p
      v-if="failure !== null"
      role="alert"
      class="export__error"
    >
      {{ failure.title }}
    </p>
  </div>
</template>

<style scoped>
.export {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.export__panel {
  position: absolute;
  top: calc(100% + 0.25rem);
  right: 0;
  z-index: 110;
  min-width: 13rem;
  padding: 0.25rem 0;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.export__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.export__item {
  display: block;
  width: 100%;
  padding: 0.5rem 1rem;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.export__item:hover,
.export__item:focus-visible {
  background: var(--bg-subtle);
}

.export__caption {
  margin: 0;
  padding: 0.5rem 1rem 0.25rem;
  border-top: 1px solid var(--border-default);
  color: var(--text-secondary);
  font-size: 0.75rem;
}

.export__error {
  margin: 0;
  color: var(--status-danger);
}
</style>

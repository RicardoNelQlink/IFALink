<script setup lang="ts">
import { ref } from 'vue'
import { asApiError } from '../../composables/useApiQuery'
import type { ApiError } from '../../api/client'
import { downloadExport, saveFile } from './dashboardsApi'

/**
 * Exports what the dashboard shows to CSV or Excel (E11-R05; the path names the format), under the dashboard's own view permission. The file is read with the
 * user's token and saved through the browser, under the name the server gives it, else `fileName`; a refusal is shown beside the button.
 * `accessibleName`, where several buttons share one visible label (one per table row), names each one for assistive technology; it
 * starts with the visible label (WCAG 2.5.3).
 */
const props = defineProps<{ path: string; fileName: string; label?: string; accessibleName?: string }>()

const busy = ref(false)
const failure = ref<ApiError | null>(null)

async function run(): Promise<void> {
  if (busy.value) {
    return
  }
  busy.value = true
  failure.value = null
  try {
    saveFile(await downloadExport(props.path), props.fileName)
  } catch (caught) {
    failure.value = asApiError(caught)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="export">
    <button
      type="button"
      class="button"
      :disabled="busy"
      :aria-busy="busy ? 'true' : undefined"
      :aria-label="props.accessibleName"
      @click="run"
    >
      {{ busy ? 'Exporting' : (props.label ?? 'Export to CSV') }}
    </button>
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
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.export__error {
  margin: 0;
  color: var(--status-danger);
}
</style>

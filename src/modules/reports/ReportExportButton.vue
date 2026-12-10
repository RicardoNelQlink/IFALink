<script setup lang="ts">
import { ref } from 'vue'
import type { ApiError } from '../../api/client'
import { asApiError } from '../../composables/useApiQuery'
import { downloadExport, saveFile } from '../dashboards/dashboardsApi'

/**
 * "Export to Excel" of a report (E12-R08, ADR-0057 decision 9). A small export comes back as the file and is saved. A
 * large one is not produced in the request: the API answers with the export it recorded, and the button says that the
 * file is being prepared, that a notification follows, and where to find it. A refusal is shown beside the button.
 */
const props = defineProps<{ path: string; fileName: string }>()

const busy = ref(false)
const queued = ref(false)
const failure = ref<ApiError | null>(null)

async function run(): Promise<void> {
  if (busy.value) {
    return
  }
  busy.value = true
  queued.value = false
  failure.value = null
  try {
    const file = await downloadExport(props.path)
    // The recorded export is answered as JSON with no file name; a workbook never is.
    if (file.fileName === null && file.blob.type.includes('json')) {
      queued.value = true
    } else {
      saveFile(file, props.fileName)
    }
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
      class="button button--primary"
      :disabled="busy"
      :aria-busy="busy ? 'true' : undefined"
      @click="run"
    >
      {{ busy ? 'Exporting' : 'Export to Excel' }}
    </button>
    <p
      v-if="queued"
      role="status"
      class="export__queued"
    >
      This export is large, so it is being prepared in the background. You will be notified when it is ready; it will be listed under
      <RouterLink to="/reports">
        Reports
      </RouterLink>.
    </p>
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
  justify-content: flex-end;
}

.export__queued,
.export__error {
  flex-basis: 100%;
  margin: 0;
  font-size: 0.875rem;
  text-align: right;
}

.export__queued {
  color: var(--text-secondary);
}

.export__error {
  color: var(--status-danger);
}
</style>

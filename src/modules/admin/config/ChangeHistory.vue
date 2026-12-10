<script setup lang="ts">
import { ref, useId } from 'vue'
import ChangeHistoryList from './ChangeHistoryList.vue'
import type { ConfigurationChange } from './history'

/**
 * The change history of a configuration area from the audit trail (BA ruling 2 November 2026): who changed what, when, the
 * values before and after and the reason. Read only when the user opens it, under the permission that manages the area.
 */
withDefaults(
  defineProps<{
    path: string
    /** What the history is of, for the heading and the table's name: "SLA rules", "the task library". */
    subject: string
    recordLabel?: (change: ConfigurationChange) => string | undefined
    /** The section's heading; a screen with two histories names each. */
    heading?: string
  }>(),
  { recordLabel: undefined, heading: 'Change history' },
)

const id = useId()
const open = ref(false)
</script>

<template>
  <section
    class="stack"
    :aria-labelledby="`${id}-heading`"
  >
    <div class="history-head">
      <h2 :id="`${id}-heading`">
        {{ heading }}
      </h2>
      <button
        type="button"
        class="button"
        :aria-expanded="open ? 'true' : 'false'"
        :aria-controls="open ? `${id}-body` : undefined"
        @click="open = !open"
      >
        {{ open ? 'Hide change history' : 'Show change history' }}
      </button>
    </div>
    <div
      v-if="open"
      :id="`${id}-body`"
      class="stack"
    >
      <p class="hint">
        Every change to {{ subject }}, newest first, with the reason given for it.
      </p>
      <ChangeHistoryList
        :path="path"
        :label="`Change history of ${subject}`"
        :record-label="recordLabel"
      />
    </div>
  </section>
</template>

<style scoped>
.history-head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
}

.history-head h2 {
  margin: 0;
  font-size: 1.125rem;
}

.hint {
  margin: 0;
  color: var(--text-secondary);
}
</style>

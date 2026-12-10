<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

/**
 * Copies a value to the clipboard (the generated membership number, E08-R10). The result is announced politely from a
 * status region that stays in the page, so that a screen reader says "Copied" without the focus moving.
 */
const props = defineProps<{
  value: string
  /** What the button copies, for its accessible name: "Copy membership number". */
  label: string
}>()

const RESET_MS = 4000
const result = ref<'idle' | 'copied' | 'failed'>('idle')
let timer: ReturnType<typeof setTimeout> | undefined

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(props.value)
    result.value = 'copied'
  } catch {
    result.value = 'failed'
  }
  clearTimeout(timer)
  timer = setTimeout(() => {
    result.value = 'idle'
  }, RESET_MS)
}

onBeforeUnmount(() => { clearTimeout(timer); })
</script>

<template>
  <span class="copy-value">
    <button
      type="button"
      class="button"
      @click="copy"
    >
      {{ label }}
    </button>
    <span
      class="copy-value__result"
      role="status"
    >{{ result === 'copied' ? 'Copied' : result === 'failed' ? 'Could not copy. Select the text and copy it.' : '' }}</span>
  </span>
</template>

<style scoped>
.copy-value {
  display: inline-flex;
  gap: 0.5rem;
  align-items: center;
}

.copy-value__result {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}
</style>

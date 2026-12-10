<script setup lang="ts">
import { useRouter } from 'vue-router'
import AppIcon from './AppIcon.vue'

/**
 * Returns to the previous route. Going back through the browser history restores that route's full
 * address (filters, sort and cursor in the query string) and, through the router's scrollBehavior,
 * its scroll position. With no previous route in this session it goes to `fallback`, the parent route.
 */
const props = defineProps<{
  /** The parent route to open when there is nothing to go back to. */
  fallback: string
}>()

const router = useRouter()

function hasPreviousRoute(): boolean {
  return typeof router.options.history.state['back'] === 'string'
}

async function goBack(): Promise<void> {
  if (hasPreviousRoute()) {
    router.back()
  } else {
    await router.push(props.fallback)
  }
}
</script>

<template>
  <button
    type="button"
    class="back-button"
    @click="goBack"
  >
    <AppIcon
      name="arrow-left"
      :size="16"
    />
    Back
  </button>
</template>

<style scoped>
.back-button {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  padding: 0.375rem 0.5rem;
  border: 0;
  border-radius: var(--radius-control);
  background: transparent;
  color: var(--accent-text);
  font-weight: 600;
  cursor: pointer;
}

.back-button:hover {
  background: var(--accent-soft);
}
</style>

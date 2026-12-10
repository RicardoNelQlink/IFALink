<script setup lang="ts">
import { computed } from 'vue'
import { formatCount } from '../../format/count'

/** The pages of a report's detail list: where the reader is, and the page before and after. */
const props = defineProps<{ page: number; pageSize: number; total: number; noun: string }>()
defineEmits<{ go: [page: number] }>()

const pages = computed(() => Math.max(1, Math.ceil(props.total / props.pageSize)))
</script>

<template>
  <nav
    class="report-pager"
    :aria-label="`Pages of ${noun}`"
  >
    <button
      type="button"
      class="button"
      :disabled="page <= 1"
      @click="$emit('go', page - 1)"
    >
      Previous page
    </button>
    <span aria-live="polite">Page {{ formatCount(page) }} of {{ formatCount(pages) }}</span>
    <button
      type="button"
      class="button"
      :disabled="page >= pages"
      @click="$emit('go', page + 1)"
    >
      Next page
    </button>
  </nav>
</template>

<style scoped>
.report-pager {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: flex-end;
  margin-top: 0.75rem;
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>

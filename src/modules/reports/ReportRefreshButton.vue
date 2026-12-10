<script setup lang="ts">
import type { ReportFreshnessState } from './useReportFreshness'

/**
 * "Refresh report" in a report's header (frames 59n to 59q; ADR-0060 decision 3), offered only to a holder of the refresh
 * permission. It reads "Refreshing..." while a refresh is under way and is disabled until the organisation may refresh again.
 */
defineProps<{ freshness: ReportFreshnessState }>()
</script>

<template>
  <button
    v-if="freshness.mayRefresh.value"
    type="button"
    class="button"
    :disabled="freshness.phase.value !== 'idle'"
    @click="freshness.refresh()"
  >
    {{ freshness.phase.value === 'refreshing' ? 'Refreshing…' : 'Refresh report' }}
  </button>
</template>

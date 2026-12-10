<script setup lang="ts">
import { formatDateTime } from '../admin/format'

/**
 * When a report's figures are from (FR12, ADR-0054): the reporting tables' last refresh, or that they have not been refreshed.
 * Shown with the data, and also when a report has no rows in the user's scope, so the user can tell an empty result from
 * figures that are not yet up to date (end-to-end defect D4).
 */
defineProps<{ figuresAsAt: string | null }>()
</script>

<template>
  <template v-if="figuresAsAt !== null">
    Figures as at {{ formatDateTime(figuresAsAt) }} (last refresh)
  </template>
  <template v-else>
    The figures have not been refreshed yet
  </template>
</template>

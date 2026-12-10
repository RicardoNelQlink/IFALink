<script setup lang="ts">
import { formatDateTime } from '../admin/format'
import type { ReportFreshnessState } from './useReportFreshness'

/**
 * "Data as at" under a report's title (frame 59n; ADR-0060 decision 2): the time of the organisation's last completed refresh.
 * Nothing is shown while it loads; a failed read says so beside the report's notices.
 */
defineProps<{ freshness: ReportFreshnessState }>()
</script>

<template>
  <template v-if="freshness.query.data.value !== null">
    <template v-if="freshness.query.data.value.figuresAsAt !== null">
      Data as at {{ formatDateTime(freshness.query.data.value.figuresAsAt) }}
    </template>
    <template v-else>
      The figures have not been refreshed yet
    </template>
  </template>
</template>

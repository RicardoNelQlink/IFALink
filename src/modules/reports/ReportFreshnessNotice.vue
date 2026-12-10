<script setup lang="ts">
import { computed } from 'vue'
import { formatClockTime } from '../admin/format'
import type { ReportFreshnessState } from './useReportFreshness'

/**
 * The notice above a report (ADR-0060 decisions 2 and 3): a refresh under way (frame 59p), the organisation's refresh limit
 * reached (59q), or the figures may be out of date (59o), with "Refresh report" for a holder of the refresh permission. A
 * failed read of the freshness, or a refused refresh, is shown here with what to do.
 */
const props = defineProps<{ freshness: ReportFreshnessState }>()

const data = computed(() => props.freshness.query.data.value)
const lastRefresh = computed(() => formatClockTime(data.value?.figuresAsAt ?? null))
const limitText = computed(() => {
  const count = props.freshness.refreshesPerHour.value
  const limit = `Your organisation can refresh the reports ${count === null ? 'a limited number of' : String(count)} times an hour.`
  const at = props.freshness.retryAt.value
  return at === null ? limit : `${limit} You can refresh again at ${formatClockTime(at)}.`
})
</script>

<template>
  <div
    v-if="freshness.phase.value === 'refreshing'"
    class="report-notice"
    role="status"
  >
    <p class="report-notice__title">
      Refreshing the report
    </p>
    <p class="report-notice__text">
      Started at {{ formatClockTime(freshness.startedAt.value) }}. The figures update when the refresh finishes, usually within two minutes.
    </p>
  </div>
  <div
    v-else-if="freshness.phase.value === 'limited'"
    class="report-notice"
    role="status"
  >
    <p class="report-notice__title">
      Refresh limit reached
    </p>
    <p class="report-notice__text">
      {{ limitText }}
    </p>
  </div>
  <div
    v-else-if="freshness.refreshError.value !== null"
    class="report-notice report-notice--danger"
    role="alert"
  >
    <p class="report-notice__title">
      The refresh could not be requested
    </p>
    <p class="report-notice__text">
      {{ freshness.refreshError.value.title }}
    </p>
  </div>
  <div
    v-else-if="data?.mayBeOutOfDate === true"
    class="report-notice report-notice--warning"
    role="status"
  >
    <div>
      <p class="report-notice__title">
        Figures may be out of date
      </p>
      <p class="report-notice__text">
        The last refresh was at {{ lastRefresh }}, more than two refresh intervals ago. The figures may not include the latest changes.
      </p>
    </div>
    <button
      v-if="freshness.mayRefresh.value"
      type="button"
      class="report-notice__action"
      @click="freshness.refresh()"
    >
      Refresh report
    </button>
  </div>
  <div
    v-else-if="freshness.query.state.value === 'error'"
    class="report-notice report-notice--danger"
    role="alert"
  >
    <div>
      <p class="report-notice__title">
        When the figures are from could not be loaded
      </p>
      <p class="report-notice__text">
        {{ freshness.query.error.value?.title }}
      </p>
    </div>
    <button
      type="button"
      class="report-notice__action"
      @click="freshness.query.reload()"
    >
      Try again
    </button>
  </div>
</template>

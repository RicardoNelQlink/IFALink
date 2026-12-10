<script setup lang="ts">
/**
 * A report's section bar: its heading and, at the right, a note. The report says when its figures are from once, as "Data
 * as at" under its title (frames 59n to 59q, ReportDataAsAt), not again in each section.
 */
defineProps<{ heading: string; note?: string }>()
</script>

<template>
  <div class="report-section">
    <h2 class="report-section__heading">
      {{ heading }}
    </h2>
    <p
      v-if="note !== undefined"
      class="report-section__note"
    >
      {{ note }}
    </p>
  </div>
</template>

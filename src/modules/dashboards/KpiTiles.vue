<script setup lang="ts">
/** One headline figure of a dashboard: its label, the count, and a line under it (a warning in the danger colour). */
export interface KpiTile {
  label: string
  /** A count, shown with its thousands grouped (en-ZA), or a text the caller formatted. */
  value: number | string
  note?: string
  /** The note names a problem, such as breaches; shown in the danger colour, with the text saying what it is. */
  alert?: boolean
}

/**
 * The row of headline figures at the top of a dashboard (frames 51, 55 and 55b). The figures are counts the API returned,
 * added up; nothing here is money or a business-day calculation.
 */
defineProps<{ tiles: readonly KpiTile[]; label: string }>()

const count = new Intl.NumberFormat('en-ZA')

function shown(value: number | string): string {
  return typeof value === 'number' ? count.format(value) : value
}
</script>

<template>
  <ul
    class="kpis"
    :aria-label="label"
  >
    <li
      v-for="tile in tiles"
      :key="tile.label"
      class="card kpi"
    >
      <span class="kpi__label">{{ tile.label }}</span>
      <strong class="kpi__value">{{ shown(tile.value) }}</strong>
      <span
        v-if="tile.note !== undefined"
        :class="['kpi__note', { 'kpi__note--alert': tile.alert === true }]"
      >{{ tile.note }}</span>
    </li>
  </ul>
</template>

<style scoped>
.kpis {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.kpi {
  gap: 0.25rem;
}

.kpi__label {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.kpi__value {
  font-size: 1.75rem;
  line-height: 1.2;
}

.kpi__note {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.kpi__note--alert {
  color: var(--status-danger);
}
</style>

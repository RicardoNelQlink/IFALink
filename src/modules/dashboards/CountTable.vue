<script setup lang="ts">
import { cssPercent } from '../../format/percent'
import { computed } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import WideTableContainer from '../../components/WideTableContainer.vue'

/**
 * An accessible table of counts with a bar beside each: the number is always written out, the bar is
 * decoration (`aria-hidden`), so nothing depends on colour. A row with a link drills down to the list
 * it counts (E11-R02).
 */
export interface CountRow {
  key: string
  label: string
  count: number
  to?: RouteLocationRaw
}

const props = defineProps<{
  caption: string
  firstColumn: string
  rows: readonly CountRow[]
}>()

const widest = computed(() => Math.max(1, ...props.rows.map((row) => row.count)))

function width(count: number): string {
  return cssPercent(count / widest.value)
}
</script>

<template>
  <WideTableContainer
    :label="caption"
    plain
  >
    <table class="count-table">
      <caption>{{ caption }}</caption>
      <thead>
        <tr>
          <th scope="col">
            {{ firstColumn }}
          </th>
          <th
            scope="col"
            class="count-table__number"
          >
            Count
          </th>
          <th
            scope="col"
            class="count-table__barcell"
          >
            <span class="count-table__sr">Share of the largest count</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.key"
        >
          <th scope="row">
            {{ row.label }}
          </th>
          <td class="count-table__number">
            <RouterLink
              v-if="row.to !== undefined && row.count > 0"
              :to="row.to"
              :aria-label="`${row.count} ${row.label}: open the list`"
            >
              {{ row.count }}
            </RouterLink>
            <template v-else>
              {{ row.count }}
            </template>
          </td>
          <td
            class="count-table__barcell"
            aria-hidden="true"
          >
            <span class="count-table__bar"><span
              class="count-table__fill"
              :style="{ width: width(row.count) }"
            /></span>
          </td>
        </tr>
      </tbody>
    </table>
  </WideTableContainer>
</template>

<style scoped>
.count-table {
  width: 100%;
  border-collapse: collapse;
}

.count-table caption {
  padding-bottom: 0.5rem;
  color: var(--text-primary);
  font-weight: 600;
  text-align: left;
}

.count-table th,
.count-table td {
  padding: 0.5rem 0.5rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
}

.count-table tbody th {
  font-weight: 400;
}

.count-table__number {
  width: 5rem;
  text-align: right !important;
  font-variant-numeric: tabular-nums;
}

.count-table__barcell {
  width: 40%;
}

.count-table__bar {
  display: block;
  height: 0.625rem;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  overflow: hidden;
}

.count-table__fill {
  display: block;
  height: 100%;
  background: var(--accent-primary);
}

.count-table__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>

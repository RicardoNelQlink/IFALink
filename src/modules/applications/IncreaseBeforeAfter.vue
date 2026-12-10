<script setup lang="ts">
import { percentFromFraction } from '../../format/percent'
import { formatDay } from '../admin/format'
import { formatRand } from '../policies/policiesApi'
import { INCREASE_FIGURES, type IncreaseFigures } from './applicationApi'

/**
 * The before and after of an increase (E06-R12, E03-R12): each increase field, with the changed ones marked, and the date the
 * increase commences. Shown on the Application tab once an Increase case is submitted, and on the policy's Increase history.
 */
const props = withDefaults(
  defineProps<{
    before: IncreaseFigures
    after: IncreaseFigures
    increaseCommencementDate: string | null
    caption?: string
  }>(),
  { caption: 'The increase, before and after' },
)

function text(value: number | null, percentage: boolean): string {
  if (value === null) {
    return '–'
  }
  return percentage ? (percentFromFraction(value, { maxDecimals: 4 }) ?? '–') : formatRand(value)
}

function changed(key: keyof IncreaseFigures): boolean {
  return props.before[key] !== props.after[key]
}
</script>

<template>
  <div class="increase">
    <table class="increase__table">
      <caption class="increase__caption">
        {{ caption }}
      </caption>
      <thead>
        <tr>
          <th scope="col">
            Field
          </th>
          <th scope="col">
            Before
          </th>
          <th scope="col">
            After
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="figure in INCREASE_FIGURES"
          :key="figure.key"
          :class="{ 'increase__row--changed': changed(figure.key) }"
          :data-figure="figure.key"
        >
          <th scope="row">
            {{ figure.label }}
            <span
              v-if="changed(figure.key)"
              class="increase__changed"
            >(changed)</span>
          </th>
          <td>{{ text(before[figure.key], figure.percentage) }}</td>
          <td>{{ text(after[figure.key], figure.percentage) }}</td>
        </tr>
      </tbody>
    </table>
    <p class="increase__commences">
      Increase commences: {{ increaseCommencementDate === null ? '–' : formatDay(increaseCommencementDate) }}
    </p>
  </div>
</template>

<style scoped>
.increase {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.increase__table {
  width: 100%;
  border-collapse: collapse;
}

.increase__caption {
  text-align: left;
  font-weight: 600;
  padding-bottom: 0.5rem;
}

.increase__table th,
.increase__table td {
  padding: 0.375rem 0.5rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
}

.increase__row--changed td {
  font-weight: 600;
}

.increase__changed {
  margin-left: 0.25rem;
  color: var(--text-secondary);
  font-weight: 400;
}

.increase__commences {
  margin: 0;
  color: var(--text-secondary);
}
</style>

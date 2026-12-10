<script setup lang="ts">
import { computed } from 'vue'
import { formatAuditTime } from '../format'
import { actorLabel, diffValues, recordLabel, type AuditEvent } from './audit'
import { humanise } from './common'

/**
 * The audit viewer's event detail beside the list (frame 31): the record, action, user and time, then the changed
 * values before and after the event side by side, the unchanged values on request, and the note that events are
 * immutable and archived after 12 months (E01-R24, E01-R25).
 */
const props = defineProps<{ event: AuditEvent }>()

const rows = computed(() => diffValues(props.event.beforeValues, props.event.afterValues))
const changed = computed(() => (rows.value ?? []).filter((row) => row.kind !== 'same'))
const same = computed(() => (rows.value ?? []).filter((row) => row.kind === 'same'))

function shown(value: string): string {
  return value === '' ? '(none)' : value
}
</script>

<template>
  <section
    class="card panel"
    aria-labelledby="audit-event-heading"
  >
    <h2 id="audit-event-heading">
      Event detail
    </h2>
    <dl class="facts">
      <div>
        <dt>Record</dt>
        <dd>
          {{ recordLabel(event) }}
          <span
            v-if="event.entityId !== null"
            class="facts__id"
          >{{ event.entityId }}</span>
        </dd>
      </div>
      <div>
        <dt>Action</dt>
        <dd>{{ humanise(event.action) }}</dd>
      </div>
      <div>
        <dt>By</dt>
        <dd>{{ actorLabel(event) }}</dd>
      </div>
      <div>
        <dt>When</dt>
        <dd>{{ formatAuditTime(event.occurredAt) }}</dd>
      </div>
      <div v-if="event.reason !== null">
        <dt>Reason</dt>
        <dd>{{ event.reason }}</dd>
      </div>
      <div v-if="event.isCrossTenant">
        <dt>Cross-tenant</dt>
        <dd>Taken by a platform user inside this tenant</dd>
      </div>
      <div>
        <dt>Correlation identifier</dt>
        <dd class="facts__id">
          {{ event.correlationId ?? '–' }}
        </dd>
      </div>
    </dl>

    <div
      class="values"
      role="region"
      aria-label="Before and after values"
    >
      <p
        v-if="rows !== null && changed.length === 0"
        class="muted"
      >
        This event records no changed values.
      </p>
      <template v-else>
        <div class="values__box values__box--before">
          <h3>Before</h3>
          <p
            v-for="row in changed"
            :key="row.field"
            class="values__line"
          >
            {{ row.field }}: {{ shown(row.before) }}
          </p>
          <pre v-if="rows === null">{{ event.beforeValues ?? '(none)' }}</pre>
        </div>
        <div class="values__box values__box--after">
          <h3>After</h3>
          <p
            v-for="row in changed"
            :key="row.field"
            class="values__line"
          >
            {{ row.field }}: {{ shown(row.after) }}
          </p>
          <pre v-if="rows === null">{{ event.afterValues ?? '(none)' }}</pre>
        </div>
      </template>
    </div>

    <details
      v-if="same.length > 0"
      class="same"
    >
      <summary>Unchanged values ({{ same.length }})</summary>
      <p
        v-for="row in same"
        :key="row.field"
        class="values__line"
      >
        {{ row.field }}: {{ shown(row.after) }}
      </p>
    </details>

    <p class="note">
      Audit events cannot be changed or deleted. Events older than 12 months move to the archive and are kept for seven years.
    </p>
  </section>
</template>

<style scoped>
.panel {
  display: grid;
  gap: 1rem;
}

h2,
h3 {
  margin: 0;
}

h2 {
  font-size: 1.0625rem;
}

.facts {
  display: grid;
  gap: 0.625rem;
  margin: 0;
}

.facts div {
  display: grid;
  grid-template-columns: 7rem minmax(0, 1fr);
  gap: 0.75rem;
}

.facts dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.facts dd {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.facts__id {
  display: block;
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 400;
}

.values {
  display: grid;
  gap: 0.75rem;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
}

.values__box {
  display: grid;
  gap: 0.25rem;
  align-content: start;
  padding: 0.75rem;
  border-radius: var(--radius-control);
  color: var(--text-primary);
}

.values__box h3 {
  font-size: 0.6875rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.values__box--before {
  background: var(--status-danger-soft);
}

.values__box--before h3 {
  color: var(--status-danger);
}

.values__box--after {
  background: var(--status-success-soft);
}

.values__box--after h3 {
  color: var(--status-success);
}

.values__line {
  margin: 0;
  font-size: 0.8125rem;
  overflow-wrap: anywhere;
}

.same {
  display: grid;
  gap: 0.25rem;
  font-size: 0.8125rem;
}

.same summary {
  cursor: pointer;
}

.muted,
.note {
  margin: 0;
  color: var(--text-secondary);
}

.note {
  font-size: 0.75rem;
}

pre {
  margin: 0;
  font-size: 0.8125rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

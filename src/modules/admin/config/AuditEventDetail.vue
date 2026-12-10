<script setup lang="ts">
import { computed } from 'vue'
import { formatAuditTime } from '../format'
import { diffValues, shortId, type AuditEvent } from './audit'

/** One audit event: who did what to which record, and the before and after values field by field. */
const props = defineProps<{ event: AuditEvent }>()
const emit = defineEmits<{ close: [] }>()

const rows = computed(() => diffValues(props.event.beforeValues, props.event.afterValues))
const KIND_LABELS = { added: 'Added', removed: 'Removed', changed: 'Changed', same: 'Unchanged' } as const
</script>

<template>
  <section
    class="card detail"
    aria-labelledby="audit-detail-heading"
  >
    <div class="detail__head">
      <h2 id="audit-detail-heading">
        {{ event.action }} {{ event.entityType }}
      </h2>
      <button
        type="button"
        class="button"
        @click="emit('close')"
      >
        Close
      </button>
    </div>
    <dl class="facts">
      <div>
        <dt>When</dt>
        <dd>{{ formatAuditTime(event.occurredAt) }}</dd>
      </div>
      <div>
        <dt>Record</dt>
        <dd>{{ event.entityId ?? '–' }}</dd>
      </div>
      <div>
        <dt>{{ event.actorPlatformUserId === null ? 'User' : 'Platform user' }}</dt>
        <dd>{{ event.actorPlatformUserId ?? event.actorUserId ?? 'System' }}</dd>
      </div>
      <div>
        <dt>Reason</dt>
        <dd>{{ event.reason ?? '–' }}</dd>
      </div>
      <div>
        <dt>Correlation identifier</dt>
        <dd>{{ event.correlationId ?? '–' }}</dd>
      </div>
      <div v-if="event.isCrossTenant">
        <dt>Cross-tenant</dt>
        <dd>Taken by a platform user inside this tenant ({{ shortId(event.actorPlatformUserId) }})</dd>
      </div>
    </dl>
    <h3>Before and after</h3>
    <p
      v-if="rows !== null && rows.length === 0"
      class="muted"
    >
      This event records no values.
    </p>
    <div
      v-else-if="rows !== null"
      class="table-scroll"
      tabindex="0"
      role="region"
      aria-label="Before and after values"
    >
      <table>
        <caption class="sr-only">
          Before and after values of the changed record
        </caption>
        <thead>
          <tr>
            <th scope="col">
              Field
            </th>
            <th scope="col">
              Change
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
            v-for="row in rows"
            :key="row.field"
            :class="`diff diff--${row.kind}`"
          >
            <th scope="row">
              {{ row.field }}
            </th>
            <td>{{ KIND_LABELS[row.kind] }}</td>
            <td class="value">
              {{ row.before === '' ? '–' : row.before }}
            </td>
            <td class="value">
              {{ row.after === '' ? '–' : row.after }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div
      v-else
      class="raw"
    >
      <h4>Before</h4>
      <pre>{{ event.beforeValues ?? '–' }}</pre>
      <h4>After</h4>
      <pre>{{ event.afterValues ?? '–' }}</pre>
    </div>
  </section>
</template>

<style scoped>
.detail__head {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}

h2,
h3,
h4 {
  margin: 0;
}

h3 {
  font-size: 1rem;
}

.facts {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  margin: 0;
}

.facts dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}

.facts dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.muted {
  margin: 0;
  color: var(--text-secondary);
}

.table-scroll {
  overflow-x: auto;
}

th,
td {
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  vertical-align: top;
}

.value {
  font-family: ui-monospace, monospace;
  overflow-wrap: anywhere;
}

.diff--changed,
.diff--added,
.diff--removed {
  background: var(--status-warning-soft);
}

.diff--same {
  color: var(--text-secondary);
}

pre {
  margin: 0;
  overflow-x: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

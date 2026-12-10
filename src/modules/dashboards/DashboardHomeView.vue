<script setup lang="ts">
import { computed } from 'vue'
import PageHeader from '../../components/PageHeader.vue'
import ViewState from '../../components/ViewState.vue'
import { useSessionStore } from '../../stores/session'

/** The dashboard home: a card for each dashboard the user may open. Presentation only; the API enforces the permission. */
interface DashboardEntry {
  to: string
  title: string
  description: string
  permission: string
}

const dashboards: readonly DashboardEntry[] = [
  {
    to: '/dashboards/case-task',
    title: 'Case/Task dashboard',
    description: 'Cases and tasks: your team\'s new cases, task activity and SLA breaches, or your own open work and the cases you initiated.',
    permission: 'dashboard.progress.view',
  },
  {
    to: '/dashboards/executive',
    title: 'Business Activity and Servicing dashboard',
    description: 'Business submitted and issued, servicing, cases, tasks and SLA performance, month by month.',
    permission: 'dashboard.executive.view',
  },
]

const session = useSessionStore()
const available = computed(() => dashboards.filter((entry) => session.hasAnyPermission(entry.permission)))
</script>

<template>
  <PageHeader title="Dashboard" />
  <div class="page-body">
    <ViewState
      :state="available.length === 0 ? 'empty' : 'data'"
      empty-message="No dashboards are available to you yet."
    >
      <ul class="hub">
        <li
          v-for="entry in available"
          :key="entry.to"
          class="card hub__card"
        >
          <h2>
            <RouterLink :to="entry.to">
              {{ entry.title }}
            </RouterLink>
          </h2>
          <p>{{ entry.description }}</p>
        </li>
      </ul>
    </ViewState>
  </div>
</template>

<style scoped>
.hub {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.hub__card p {
  margin: 0;
  color: var(--text-secondary);
}
</style>

<script setup lang="ts">
import PageHeader from '../../../components/PageHeader.vue'
import { useSessionStore } from '../../../stores/session'
import ChangeHistory from '../config/ChangeHistory.vue'
import { HISTORY_PATHS } from '../config/history'
import { REFERENCE_LISTS } from './kinds'

/** The editable reference lists, and the change history of their values (BA ruling 2 November 2026, IFALink-k8a). */
const session = useSessionStore()
</script>

<template>
  <PageHeader
    title="Reference lists"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Reference lists' }]"
  />
  <div class="page-body">
    <p class="intro">
      Choose a list to edit its values. A deactivated value stays on historical records and is no longer offered for new ones.
    </p>
    <ul class="lists">
      <li
        v-for="list in REFERENCE_LISTS"
        :key="list.name"
        class="card"
      >
        <h2>
          <RouterLink :to="`/admin/reference-lists/${list.name}`">
            {{ list.label }}
          </RouterLink>
        </h2>
        <p>{{ list.description }}</p>
      </li>
    </ul>

    <ChangeHistory
      v-if="session.hasAnyPermission('config.masterdata.manage')"
      class="history"
      :path="HISTORY_PATHS.referenceLists"
      subject="the reference lists"
    />
  </div>
</template>

<style scoped>
.intro {
  margin: 0 0 1rem;
  color: var(--text-secondary);
}

.lists {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
  margin: 0;
  padding: 0;
  list-style: none;
}

.history {
  margin-top: 1.5rem;
}

.lists p {
  margin: 0;
  color: var(--text-secondary);
}
</style>

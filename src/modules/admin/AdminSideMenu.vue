<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useSessionStore } from '../../stores/session'
import { isUnder, menuGroupFor } from './adminMenu'

/**
 * The side menu of the master data and configuration screens (frames 14, 33 to 38 and 42): every screen of the group the
 * user may open, the current one marked. It sits beside the page under its header; on a narrow screen it runs above
 * the page as a row of links.
 */
const route = useRoute()
const session = useSessionStore()

const group = computed(() => menuGroupFor(route.path))
const items = computed(() => (group.value?.items ?? []).filter((item) => session.hasAnyPermission(item.permissions)))
</script>

<template>
  <nav
    v-if="group !== undefined && items.length > 0"
    class="admin-menu card"
    :aria-label="group.label"
  >
    <p
      class="admin-menu__heading"
      aria-hidden="true"
    >
      {{ group.label }}
    </p>
    <ul class="admin-menu__list">
      <li
        v-for="item in items"
        :key="item.to"
      >
        <RouterLink
          class="admin-menu__link"
          :to="item.to"
          :aria-current="isUnder(route.path, item.to) ? 'page' : undefined"
        >
          {{ item.label }}
        </RouterLink>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.admin-menu {
  gap: 0.25rem;
  padding: 0.75rem;
}

.admin-menu__heading {
  margin: 0 0 0.25rem;
  padding: 0 0.75rem;
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.admin-menu__list {
  display: grid;
  gap: 0.125rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.admin-menu__link {
  display: block;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-control);
  color: var(--text-primary);
  text-decoration: none;
}

.admin-menu__link:hover {
  background: var(--bg-subtle);
}

.admin-menu__link[aria-current='page'] {
  background: var(--accent-soft);
  color: var(--accent-text);
  font-weight: 600;
}

@media (width < 64rem) {
  .admin-menu__list {
    display: flex;
    flex-wrap: wrap;
  }
}
</style>

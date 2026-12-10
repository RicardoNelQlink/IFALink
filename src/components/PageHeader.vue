<script setup lang="ts">
import BackButton from './BackButton.vue'

export interface BreadcrumbItem {
  label: string
  /** Omit for the current page. */
  to?: string
}

withDefaults(
  defineProps<{
    title: string
    breadcrumb?: BreadcrumbItem[]
    /** Shows the Back button; detail and capture screens set it. */
    showBack?: boolean
    /** The parent route Back opens when there is no history. */
    backFallback?: string
  }>(),
  { breadcrumb: () => [], showBack: false, backFallback: '/' },
)
</script>

<template>
  <div class="page-header">
    <div class="page-header__inner">
      <BackButton
        v-if="showBack"
        class="page-header__back"
        :fallback="backFallback"
      />
      <div class="page-header__titles">
        <nav
          v-if="breadcrumb.length > 0"
          aria-label="Breadcrumb"
        >
          <ol class="page-header__crumbs">
            <li
              v-for="(item, index) in breadcrumb"
              :key="item.label"
            >
              <span
                v-if="index > 0"
                class="page-header__separator"
                aria-hidden="true"
              >/</span>
              <RouterLink
                v-if="item.to !== undefined"
                :to="item.to"
              >
                {{ item.label }}
              </RouterLink>
              <span
                v-else
                aria-current="page"
              >{{ item.label }}</span>
            </li>
          </ol>
        </nav>
        <h1 class="page-header__title">
          {{ title }}
        </h1>
        <p
          v-if="$slots.subtitle"
          class="page-header__subtitle"
        >
          <slot name="subtitle" />
        </p>
      </div>
      <div class="page-header__actions">
        <slot name="actions" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.page-header {
  border-bottom: 1px solid var(--border-default);
  background: var(--bg-surface);
}

.page-header__inner {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1rem;
  align-items: center;
  max-width: var(--page-max-width);
  margin: 0 auto;
  padding: 1rem var(--page-gutter);
}

.page-header__titles {
  flex: 1 1 12rem;
  min-width: 0;
}

.page-header__subtitle {
  margin: 0.25rem 0 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.page-header__crumbs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  margin: 0;
  padding: 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  list-style: none;
}

.page-header__crumbs a {
  color: var(--text-secondary);
}

.page-header__separator {
  margin-right: 0.25rem;
}

.page-header__title {
  margin: 0;
  overflow-wrap: anywhere;
  font-size: 1.5rem;
  line-height: 1.25;
}

.page-header__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
</style>

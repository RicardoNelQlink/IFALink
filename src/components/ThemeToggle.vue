<script setup lang="ts">
import { computed } from 'vue'
import { useThemeStore } from '../stores/theme'

/** The banner pill: its label names the mode the click switches to. */
const theme = useThemeStore()
const target = computed(() => (theme.effective === 'dark' ? 'Light' : 'Dark'))
</script>

<template>
  <button
    type="button"
    class="theme-toggle"
    :aria-label="`Switch to ${target.toLowerCase()} mode`"
    @click="theme.toggle()"
  >
    <span
      class="theme-toggle__dot"
      aria-hidden="true"
    />
    <span class="theme-toggle__label">{{ target }} mode</span>
  </button>
</template>

<style scoped>
.theme-toggle {
  display: inline-flex;
  gap: 0.375rem;
  align-items: center;
  padding: 0.25rem 0.75rem;
  border: 1px solid var(--text-on-nav-muted);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--text-on-nav);
  font-size: 0.8125rem;
  white-space: nowrap;
  cursor: pointer;
}

.theme-toggle:hover {
  background: var(--nav-active);
}

.theme-toggle:focus-visible {
  outline-color: var(--text-on-nav);
}

.theme-toggle__dot {
  width: 0.75rem;
  height: 0.75rem;
  border: 2px solid var(--text-on-nav);
  border-radius: 50%;
}

@media (max-width: 30rem) {
  .theme-toggle__label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
</style>

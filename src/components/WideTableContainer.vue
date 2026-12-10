<script setup lang="ts">
/**
 * Wraps a wide table so that its horizontal overflow scrolls inside this container and never the
 * page. The region is focusable so keyboard users can scroll it, and is named for screen readers.
 * The scroll bars are drawn in the theme's colours and stay visible while there is something to scroll.
 *
 * With `fitViewport` (the lists) the container is also no taller than the window below the banner: a
 * long list scrolls vertically inside it with its header row kept in view, so the horizontal scroll bar
 * is always on screen rather than at the foot of the list. With `plain` (a table inside a card) the
 * container draws no border or background of its own.
 */
withDefaults(
  defineProps<{
    /** What the table lists, for example "Cases". */
    label: string
    /** Bound the height to the window and scroll vertically inside, keeping the header row in view. */
    fitViewport?: boolean
    /** No border or background, for a table that already sits in a card. */
    plain?: boolean
  }>(),
  { fitViewport: false, plain: false },
)
</script>

<template>
  <div
    class="wide-table"
    :class="{ 'wide-table--fit': fitViewport, 'wide-table--plain': plain }"
    role="region"
    tabindex="0"
    :aria-label="label"
  >
    <slot />
  </div>
</template>

<style scoped>
.wide-table {
  max-width: 100%;
  min-width: 0;
  /* The table's width never widens the container's parent (a grid track sized to its content): it scrolls in here. */
  contain: inline-size;
  overflow-x: auto;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
  scrollbar-color: var(--border-strong) var(--bg-subtle);
  scrollbar-width: thin;
}

.wide-table::-webkit-scrollbar {
  width: 0.625rem;
  height: 0.625rem;
}

.wide-table::-webkit-scrollbar-track {
  background: var(--bg-subtle);
}

.wide-table::-webkit-scrollbar-thumb {
  border: 2px solid var(--bg-subtle);
  border-radius: 999px;
  background: var(--border-strong);
}

.wide-table--plain {
  border: 0;
  border-radius: 0;
  background: transparent;
}

.wide-table--fit {
  max-height: max(20rem, calc(100dvh - var(--banner-height) - 12rem));
  overflow-y: auto;
}

.wide-table--fit :slotted(thead th) {
  position: sticky;
  top: 0;
  z-index: 1;
}

.wide-table :slotted(table) {
  width: 100%;
  min-width: max-content;
  border-collapse: collapse;
}

/* A table in a card wraps its text first and scrolls only when its columns cannot fit. */
.wide-table--plain :slotted(table) {
  min-width: 0;
}
</style>

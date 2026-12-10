<script setup lang="ts">
import { computed } from 'vue'
import { availableShortcuts, keyLabel, setShortcutsOff, shortcutsHelpOpen, shortcutsOff } from '../composables/useShortcuts'
import ConfirmDialog from './ConfirmDialog.vue'

/**
 * IFALink-qe07: "Keyboard shortcuts", the help panel. It lists the shortcuts the user may use on this screen and everywhere,
 * and holds the switch that turns them off (WCAG 2.1.4). Built on the confirmation dialog, which keeps focus inside, makes
 * the page behind it inert and gives focus back; "Close" is the safe first button and the switch is the second.
 */
const rows = computed(() =>
  availableShortcuts.value
    .filter((item, index, all) => all.findIndex((other) => other.keys === item.keys) === index)
    .map((item) => ({ keys: keyLabel(item.keys), description: item.description })),
)

const message = computed(() =>
  shortcutsOff.value
    ? 'Shortcuts are off. Turn them on to use the keys below.'
    : 'Every shortcut uses Alt and Shift, or Ctrl (Cmd on a Mac), with a letter, so nothing happens while you type.',
)
</script>

<template>
  <ConfirmDialog
    v-if="shortcutsHelpOpen"
    class="shortcuts-help"
    title="Keyboard shortcuts"
    :message="message"
    :confirm-label="shortcutsOff ? 'Turn shortcuts on' : 'Turn shortcuts off'"
    cancel-label="Close"
    @confirm="setShortcutsOff(!shortcutsOff)"
    @cancel="shortcutsHelpOpen = false"
  >
    <ul class="shortcuts-help__list">
      <li
        v-for="row in rows"
        :key="row.keys"
        class="shortcuts-help__row"
      >
        <kbd class="shortcuts-help__keys">{{ row.keys }}</kbd>
        <span>{{ row.description }}</span>
      </li>
    </ul>
  </ConfirmDialog>
</template>

<style scoped>
.shortcuts-help__list {
  display: grid;
  gap: 0.5rem;
  margin: 0 0 0.75rem;
  padding: 0;
  list-style: none;
}

.shortcuts-help__row {
  display: flex;
  gap: 0.75rem;
  align-items: baseline;
}

.shortcuts-help__keys {
  flex: none;
  min-width: 8rem;
  padding: 0.125rem 0.5rem;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-family: inherit;
  font-size: 0.875rem;
}
</style>

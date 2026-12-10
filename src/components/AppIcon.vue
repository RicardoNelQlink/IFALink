<script setup lang="ts">
import { computed } from 'vue'

/** Small inline icon set (24 by 24, stroked with the current text colour); decorative unless labelled by its parent. */
export type IconName =
  | 'dashboard'
  | 'cases'
  | 'tasks'
  | 'policies'
  | 'brokers'
  | 'commissions'
  | 'reports'
  | 'administration'
  | 'bell'
  | 'arrow-left'
  | 'menu'
  | 'close'
  | 'user'
  | 'check'
  | 'warning'
  | 'search'

function circle(cx: number, cy: number, r: number): string {
  return `M${String(cx - r)} ${String(cy)}a${String(r)} ${String(r)} 0 1 0 ${String(2 * r)} 0a${String(r)} ${String(r)} 0 1 0 ${String(-2 * r)} 0`
}

const PATHS: Record<IconName, string[]> = {
  dashboard: ['M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'],
  cases: ['M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z', 'M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2', 'M3 13h18'],
  tasks: ['M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z', 'M8.5 12.5l2.5 2.5 4.5-5'],
  policies: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z', 'M14 3v5h5', 'M9 13h6M9 17h6'],
  brokers: [circle(9, 8, 3), 'M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6', circle(17, 9, 2.5), 'M17 14.5c2.4 0 4 1.8 4 4.5'],
  commissions: ['M19 5L5 19', circle(7, 7, 2), circle(17, 17, 2)],
  reports: ['M4 20h16', 'M6.5 20v-6M12 20V8M17.5 20v-10'],
  administration: ['M4 7h8M18 7h2M4 17h2M12 17h8', circle(15, 7, 2), circle(9, 17, 2)],
  bell: ['M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z', 'M10 21h4'],
  'arrow-left': ['M19 12H5M11 6l-6 6 6 6'],
  menu: ['M4 6h16M4 12h16M4 18h16'],
  close: ['M6 6l12 12M18 6L6 18'],
  user: [circle(12, 8, 4), 'M4 21c0-4 3.6-7 8-7s8 3 8 7'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  warning: ['M12 3.5L2.5 20h19z', 'M12 10v4.5', 'M12 17.5v.01'],
  search: [circle(11, 11, 6.5), 'M16 16l4.5 4.5'],
}

const props = withDefaults(defineProps<{ name: IconName; size?: number }>(), { size: 20 })

const paths = computed(() => PATHS[props.name])
</script>

<template>
  <svg
    class="app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path
      v-for="path in paths"
      :key="path"
      :d="path"
    />
  </svg>
</template>

<style scoped>
.app-icon {
  flex: none;
}
</style>

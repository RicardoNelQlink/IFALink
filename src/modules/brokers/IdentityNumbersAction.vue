<script setup lang="ts">
/** The Show and Hide button for the identity numbers (E09-R11): it only asks; the parent holds the clear values. */
defineProps<{ shown: boolean; busy: boolean }>()
const emit = defineEmits<{ show: []; hide: [] }>()
</script>

<template>
  <button
    v-if="!shown"
    type="button"
    class="button"
    :disabled="busy"
    aria-label="Show identity numbers"
    @click="emit('show')"
  >
    {{ busy ? 'Showing…' : 'Show' }}
  </button>
  <button
    v-else
    type="button"
    class="button"
    aria-label="Hide identity numbers"
    @click="emit('hide')"
  >
    Hide
  </button>
</template>

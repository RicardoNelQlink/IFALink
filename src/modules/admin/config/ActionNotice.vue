<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import FormErrorSummary from '../../../components/FormErrorSummary.vue'
import ToastMessage from '../../../components/ToastMessage.vue'
import type { Notice } from './common'

/**
 * The outcome of a save or an action. A refusal that names fields is the error summary, which lists each problem with a
 * link to its field and takes focus, so that the user is taken to what needs correcting rather than told to look for it;
 * any other outcome is a message. A stale-version refusal offers to reload the latest details.
 */
const props = defineProps<{ notice: Notice | null }>()
const emit = defineEmits<{ dismiss: []; reload: [] }>()

const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

watch(
  () => props.notice,
  async (notice) => {
    if (notice?.fieldErrors !== undefined) {
      await nextTick()
      await summary.value?.focus()
    }
  },
)
</script>

<template>
  <FormErrorSummary
    v-if="notice !== null && notice.fieldErrors !== undefined"
    ref="summary"
    :errors="notice.fieldErrors"
    @dismiss="emit('dismiss')"
  />
  <ToastMessage
    v-else-if="notice !== null"
    :tone="notice.tone"
    @dismiss="emit('dismiss')"
  >
    {{ notice.text }}
    <button
      v-if="notice.stale"
      type="button"
      class="button"
      @click="emit('reload')"
    >
      Reload latest details
    </button>
  </ToastMessage>
</template>

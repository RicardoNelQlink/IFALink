<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import StatusPill from '../../../components/StatusPill.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { isEnabled, loadAutomaticDeletion, saveAutomaticDeletion, SWITCH_OFF_TEXT } from './automaticDeletion'
import { useAction } from './common'

/**
 * Automatic deletion at the end of retention (FR08.4, BRS v1.6): off for every tenant until its System Administrator turns it
 * on. While it is off nothing is deleted or anonymised, whatever the retention dates; the periods below stay editable. Turning
 * it on needs a reason and a confirmation, because the nightly run then deletes or anonymises every record and document past
 * its retention period. Every change carries the version it was read at and a reason, and is in the change history.
 */
const emit = defineEmits<{ changed: [enabled: boolean] }>()

// A response without the setting shows the empty state rather than a guess at its value.
const query = useApiQuery((signal) => loadAutomaticDeletion(signal), { isEmpty: (data) => typeof (data as { enabled?: unknown }).enabled !== 'boolean' })
const action = useAction(() => 'automatic deletion setting')
const switchId = useId()

const draft = ref(false)
const reason = ref('')
const reasonProblem = ref<string[]>([])
const confirming = ref(false)
const stored = computed(() => isEnabled(query.data.value))

watch(
  () => query.data.value,
  (value) => {
    if (value !== null) {
      draft.value = isEnabled(value)
      reason.value = ''
      emit('changed', isEnabled(value))
    }
  },
  { immediate: true },
)

useUnsavedChanges(() => query.data.value !== null && (draft.value !== stored.value || reason.value !== ''))

function toggle(): void {
  draft.value = !draft.value
}

function reasonErrors(): string[] {
  return [...reasonProblem.value, ...action.errorsOf('reason')]
}

async function save(): Promise<void> {
  const current = query.data.value
  if (current === null) {
    return
  }
  reasonProblem.value = []
  if (draft.value === stored.value) {
    action.notice.value = { tone: 'success', text: 'Automatic deletion was not changed.', stale: false }
    return
  }
  if (reason.value.trim() === '') {
    reasonProblem.value = ['A reason for the change is required.']
    return
  }
  if (draft.value) {
    confirming.value = true
    return
  }
  await send()
}

async function send(): Promise<void> {
  const current = query.data.value
  if (current === null) {
    return
  }
  const enabling = draft.value
  const result = await action.run(
    () => saveAutomaticDeletion(enabling, current.version, reason.value),
    enabling
      ? 'Automatic deletion is on. The nightly run deletes or anonymises the records and documents past their retention period.'
      : 'Automatic deletion is off. Records and documents are retained indefinitely.',
  )
  confirming.value = false
  if (result !== undefined) {
    query.data.value = result.value
  }
}

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}
</script>

<template>
  <section
    class="card"
    aria-labelledby="automatic-deletion-heading"
  >
    <h2 id="automatic-deletion-heading">
      Automatic deletion
    </h2>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="The automatic deletion setting is not available."
      @retry="query.reload"
    >
      <div
        v-if="query.data.value !== null"
        class="stack"
      >
        <ActionNotice
          :notice="action.notice.value"
          @dismiss="action.reset"
          @reload="reload"
        />
        <form
          class="stack"
          novalidate
          aria-label="Automatic deletion at the end of retention"
          @submit.prevent="save"
        >
          <div class="automatic-deletion__switch-row">
            <button
              :id="switchId"
              type="button"
              role="switch"
              class="automatic-deletion__switch"
              :aria-checked="draft ? 'true' : 'false'"
              :aria-describedby="`${switchId}-state`"
              @click="toggle"
            >
              <span
                class="automatic-deletion__thumb"
                aria-hidden="true"
              />
            </button>
            <label
              :for="switchId"
              class="automatic-deletion__label"
            >Automatic deletion at the end of retention</label>
            <StatusPill
              :status="stored ? 'On' : 'Off'"
              :tone="stored ? 'warning' : 'info'"
            />
          </div>
          <p
            :id="`${switchId}-state`"
            class="hint"
          >
            <template v-if="stored">
              On: the nightly run deletes or anonymises each record and document whose retention period has ended and that is on no legal hold.
            </template>
            <template v-else>
              {{ SWITCH_OFF_TEXT }}
            </template>
          </p>
          <p
            v-if="draft !== stored"
            class="hint"
          >
            {{ draft ? 'Saving turns automatic deletion on.' : 'Saving turns automatic deletion off.' }}
          </p>
          <ChangeReasonField
            v-model="reason"
            :errors="reasonErrors()"
          />
          <div>
            <button
              type="submit"
              class="button button--primary"
              :disabled="action.busy.value"
            >
              {{ action.busy.value ? 'Saving' : 'Save automatic deletion' }}
            </button>
          </div>
        </form>
      </div>
    </ViewState>
    <ConfirmDialog
      v-if="confirming"
      title="Turn on automatic deletion?"
      message="Every record and document already past its retention period will be deleted or anonymised by the next nightly run, as the end actions on this page set. This includes migrated history. It cannot be undone. Items under a legal hold are kept."
      confirm-label="Turn on automatic deletion"
      danger
      :busy="action.busy.value"
      @confirm="send"
      @cancel="confirming = false"
    />
  </section>
</template>

<style scoped>
.automatic-deletion__switch-row {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  flex-wrap: wrap;
}

.automatic-deletion__label {
  font-weight: 600;
}

.automatic-deletion__switch {
  position: relative;
  width: 2.75rem;
  height: 1.5rem;
  padding: 0;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  cursor: pointer;
}

.automatic-deletion__switch[aria-checked='true'] {
  border-color: var(--accent-primary);
  background: var(--accent-primary);
}

.automatic-deletion__switch:focus-visible {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

.automatic-deletion__thumb {
  position: absolute;
  top: 0.125rem;
  left: 0.125rem;
  width: 1.125rem;
  height: 1.125rem;
  border-radius: 50%;
  background: var(--bg-surface);
  box-shadow: 0 0 0 1px var(--border-default);
  transition: transform 0.15s ease;
}

.automatic-deletion__switch[aria-checked='true'] .automatic-deletion__thumb {
  transform: translateX(1.25rem);
}

@media (prefers-reduced-motion: reduce) {
  .automatic-deletion__thumb {
    transition: none;
  }
}
</style>

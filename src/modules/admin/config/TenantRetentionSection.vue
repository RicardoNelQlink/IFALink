<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import FormField from '../../../components/FormField.vue'
import StatusPill from '../../../components/StatusPill.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { useAction } from './common'
import { isIndefinite, loadTenantRetention, periodOf, saveTenantRetention, settingLabel, type TenantRetentionSetting } from './tenantRetention'

/**
 * The tenant's retention setting (ADR-0056): how long the organisation keeps its records, its documents of every type without
 * a period of their own, and its archived audit events. A period in whole years, seven by default, or Indefinite. Every change
 * carries the version it was read at and a reason, and is in the change history. The bounds come from the API, which checks
 * everything again. Whether anything is deleted at the end of a period stays the automatic deletion switch (FR08.4).
 */
const emit = defineEmits<{
  /** The setting as read, and again after each save. */
  changed: [setting: TenantRetentionSetting]
  /** A change was saved: what depends on the setting is worth reading again. */
  saved: []
}>()

type Mode = 'period' | 'indefinite'

// A response without the setting shows the empty state rather than a guess at its value.
const query = useApiQuery((signal) => loadTenantRetention(signal), { isEmpty: (data) => typeof (data as { indefinite?: unknown }).indefinite !== 'boolean' })
const action = useAction(() => 'retention setting')

const mode = ref<Mode>('period')
const periodText = ref('')
const reason = ref('')
const periodProblem = ref<string[]>([])
const reasonProblem = ref<string[]>([])
const setting = computed(() => query.data.value)
const storedMode = computed<Mode>(() => (isIndefinite(setting.value) ? 'indefinite' : 'period'))
const storedPeriod = computed(() => (setting.value?.periodYears == null ? '' : String(setting.value.periodYears)))

watch(
  setting,
  (value) => {
    if (value !== null) {
      mode.value = storedMode.value
      periodText.value = storedPeriod.value
      reason.value = ''
      periodProblem.value = []
      reasonProblem.value = []
      emit('changed', value)
    }
  },
  { immediate: true },
)

const changed = computed(() => mode.value !== storedMode.value || (mode.value === 'period' && periodText.value.trim() !== storedPeriod.value))

useUnsavedChanges(() => setting.value !== null && (changed.value || reason.value !== ''))

const pill = computed(() => {
  const current = setting.value
  if (current === null) {
    return ''
  }
  return current.isDefault && !current.indefinite ? `Default: ${settingLabel(current)}` : settingLabel(current)
})

function choose(next: Mode): void {
  mode.value = next
  periodProblem.value = []
  const current = setting.value
  if (next === 'period' && periodText.value.trim() === '' && current !== null) {
    periodText.value = String(current.defaultPeriodYears)
  }
}

function periodErrors(): string[] {
  return [...periodProblem.value, ...action.errorsOf('periodYears'), ...action.errorsOf('indefinite')]
}

function reasonErrors(): string[] {
  return [...reasonProblem.value, ...action.errorsOf('reason')]
}

async function save(): Promise<void> {
  const current = setting.value
  if (current === null) {
    return
  }
  action.reset()
  periodProblem.value = []
  reasonProblem.value = []
  if (!changed.value) {
    action.notice.value = { tone: 'success', text: 'The retention setting was not changed.', stale: false }
    return
  }
  const years = mode.value === 'indefinite' ? null : periodOf(periodText.value, current.minimumPeriodYears, current.maximumPeriodYears)
  if (mode.value === 'period' && years === null) {
    periodProblem.value = [`Enter a whole number of years from ${String(current.minimumPeriodYears)} to ${String(current.maximumPeriodYears)}.`]
  }
  if (reason.value.trim() === '') {
    reasonProblem.value = ['A reason for the change is required.']
  }
  if (periodProblem.value.length > 0 || reasonProblem.value.length > 0) {
    action.notice.value = { tone: 'danger', text: 'Not saved. Check the period and the reason.', stale: false }
    return
  }
  const result = await action.run(
    () => saveTenantRetention(years, current.version, reason.value),
    years === null
      ? 'The retention setting is Indefinite. Records and documents are retained indefinitely.'
      : `The retention setting is ${settingLabel({ indefinite: false, periodYears: years })}.`,
  )
  if (result !== undefined) {
    query.data.value = result.value
    emit('saved')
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
    aria-labelledby="tenant-retention-heading"
  >
    <div class="tenant-retention__head">
      <h2 id="tenant-retention-heading">
        Retention period
      </h2>
      <StatusPill
        v-if="setting !== null && query.state.value === 'data'"
        :status="pill"
        tone="info"
      />
    </div>
    <p class="hint">
      How long this organisation keeps its records, its documents of every type without a period of their own, and its archived audit events.
    </p>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="The retention setting is not available."
      @retry="query.reload"
    >
      <div
        v-if="setting !== null"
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
          aria-label="Retention period of the organisation"
          @submit.prevent="save"
        >
          <fieldset
            class="tenant-retention__choices"
            aria-labelledby="tenant-retention-heading"
          >
            <label
              class="tenant-retention__choice"
              :class="{ 'tenant-retention__choice--chosen': mode === 'period' }"
            >
              <input
                type="radio"
                name="tenant-retention-mode"
                class="tenant-retention__radio"
                value="period"
                :checked="mode === 'period'"
                @change="choose('period')"
              >
              <span class="tenant-retention__text">
                <span class="tenant-retention__label">A period of years</span>
                <span class="hint">
                  {{ settingLabel({ indefinite: false, periodYears: setting.defaultPeriodYears }) }} by default; a whole number from
                  {{ setting.minimumPeriodYears }} to {{ setting.maximumPeriodYears }}.
                </span>
              </span>
            </label>
            <FormField
              v-slot="{ id, describedby, invalid }"
              label="Period (years)"
              :hint="mode === 'indefinite' ? 'Not used while the setting is Indefinite.' : undefined"
              name="periodYears"
              :errors="periodErrors()"
            >
              <input
                :id="id"
                class="form-control"
                type="number"
                inputmode="numeric"
                step="1"
                :min="setting.minimumPeriodYears"
                :max="setting.maximumPeriodYears"
                :value="periodText"
                :disabled="mode === 'indefinite'"
                :aria-describedby="describedby"
                :aria-invalid="invalid ? 'true' : undefined"
                @input="periodText = ($event.target as HTMLInputElement).value"
              >
            </FormField>
            <label
              class="tenant-retention__choice"
              :class="{ 'tenant-retention__choice--chosen': mode === 'indefinite' }"
            >
              <input
                type="radio"
                name="tenant-retention-mode"
                class="tenant-retention__radio"
                value="indefinite"
                :checked="mode === 'indefinite'"
                @change="choose('indefinite')"
              >
              <span class="tenant-retention__text">
                <span class="tenant-retention__label">Indefinite</span>
                <span class="hint">Retained indefinitely: nothing reaches the end of its retention, whatever its date.</span>
              </span>
            </label>
          </fieldset>
          <ChangeReasonField
            v-model="reason"
            :errors="reasonErrors()"
          />
          <p
            class="hint"
            data-testid="tenant-retention-effect"
          >
            <template v-if="mode === 'indefinite'">
              Retained indefinitely. Changing back to a period computes each retention date from its stored start date. Automatic deletion still decides
              whether anything is deleted at the end of a period.
            </template>
            <template v-else>
              A change between periods moves no retention date already computed. Recorded with the values before and after in the change history.
            </template>
          </p>
          <div>
            <button
              type="submit"
              class="button button--primary"
              :disabled="action.busy.value"
            >
              {{ action.busy.value ? 'Saving' : 'Save retention setting' }}
            </button>
          </div>
        </form>
      </div>
    </ViewState>
  </section>
</template>

<style scoped>
.tenant-retention__head {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
}

.tenant-retention__head h2 {
  margin: 0;
  font-size: 1.125rem;
}

.tenant-retention__choices {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  border: 0;
  min-inline-size: 0;
}

.tenant-retention__choice {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  cursor: pointer;
}

.tenant-retention__choice--chosen {
  border-color: var(--accent-primary);
  background: var(--accent-soft);
}

.tenant-retention__choice:focus-within {
  outline: 2px solid var(--accent-primary);
  outline-offset: 2px;
}

.tenant-retention__radio {
  margin-top: 0.25rem;
}

.tenant-retention__text {
  display: grid;
  gap: 0.125rem;
}

.tenant-retention__label {
  font-weight: 600;
}

.hint {
  margin: 0;
  color: var(--text-secondary);
}
</style>

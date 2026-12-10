<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { asApiError } from '../../../composables/useApiQuery'
import AppIcon from '../../../components/AppIcon.vue'
import CheckboxInput from '../../../components/CheckboxInput.vue'
import ConfirmDialog from '../../../components/ConfirmDialog.vue'
import FormField from '../../../components/FormField.vue'
import PageHeader from '../../../components/PageHeader.vue'
import SelectInput from '../../../components/SelectInput.vue'
import TextInput from '../../../components/TextInput.vue'
import ViewState from '../../../components/ViewState.vue'
import WideTableContainer from '../../../components/WideTableContainer.vue'
import { useApiQuery } from '../../../composables/useApiQuery'
import { formatDay, todayInTenantZone } from '../format'
import ActionNotice from './ActionNotice.vue'
import { addHoliday, loadCalendar, loadHolidays, removeHoliday, saveCalendar, WEEK_DAYS, type Holiday } from './calendars'
import ChangeReasonField from './ChangeReasonField.vue'
import { failureText, single, useAction } from './common'
import { REASON_MAX_LENGTH } from './history'

/**
 * One business calendar: its name, working days and whether it is the default, and its public
 * holidays by year. Adding and removing a holiday each ask for confirmation. Due dates are computed
 * by the API from this calendar; the browser never counts business days. Every change carries the
 * reason for it; the change history is on the calendars screen (BA ruling 2 November 2026, IFALink-k7b).
 */
const route = useRoute()
const id = computed(() => single(route.params['id']))
const currentYear = Number(todayInTenantZone().slice(0, 4))
const year = ref(currentYear)
const yearText = ref(String(year.value))

const query = useApiQuery((signal) => loadCalendar(id.value, signal), { watch: [id] })
const holidays = useApiQuery(async (signal) => (await loadHolidays(id.value, year.value, signal)).items, { watch: [id, year], isEmpty: (items) => items.length === 0 })
/**
 * Next year's holidays (frame 35): until they are added, due dates that fall in that year count its holidays as working
 * days, so the screen warns. Read again whenever the list shown changes, as after an add or a removal.
 */
const nextYear = currentYear + 1
const nextYearHolidays = useApiQuery(async (signal) => (await loadHolidays(id.value, nextYear, signal)).items, { watch: [id, () => holidays.data.value] })
const nextYearMissing = computed(() => nextYearHolidays.state.value === 'data' && (nextYearHolidays.data.value ?? []).length === 0)
const calendarAction = useAction(() => 'calendar')
const holidayAction = useAction(() => 'public holiday')

const calendar = computed(() => query.data.value)
const name = ref('')
const days = ref<string[]>([])
const isDefault = ref(false)
const reason = ref('')

watch(
  calendar,
  (value) => {
    if (value !== null) {
      name.value = value.name
      days.value = [...value.workingDays]
      isDefault.value = value.isDefault
    }
  },
  { immediate: true },
)

/** The details and the holiday being typed are unsaved while they differ from the stored calendar. */
const detailsDirty = computed(
  () =>
    calendar.value !== null &&
    (name.value !== calendar.value.name ||
      isDefault.value !== calendar.value.isDefault ||
      [...days.value].sort().join() !== [...calendar.value.workingDays].sort().join() ||
      reason.value !== ''),
)

function toggleDay(day: string, checked: boolean): void {
  days.value = checked ? [...days.value, day] : days.value.filter((item) => item !== day)
}

async function save(): Promise<void> {
  const current = calendar.value
  if (current === null) {
    return
  }
  const result = await calendarAction.run(() => saveCalendar(current, name.value, days.value, isDefault.value, reason.value), 'The calendar was saved.')
  if (result !== undefined) {
    reason.value = ''
    query.data.value = result.value
  }
}

async function reload(): Promise<void> {
  calendarAction.reset()
  await query.reload()
}

/** The years offered (audit step 4): ten back from this year and two ahead, and the year shown if it is outside them. */
const YEARS_BACK = 10
const YEARS_AHEAD = 2
const yearOptions = computed(() => {
  const years = new Set<number>()
  for (let value = currentYear + YEARS_AHEAD; value >= currentYear - YEARS_BACK; value -= 1) {
    years.add(value)
  }
  years.add(year.value)
  return [...years].sort((a, b) => b - a).map((value) => ({ value: String(value), label: String(value) }))
})

watch(yearText, (value) => {
  const parsed = Number(value)
  if (Number.isInteger(parsed) && parsed !== year.value) {
    year.value = parsed
  }
})

// Adding and removing a holiday.
const newDate = ref('')
const newName = ref('')
useUnsavedChanges(() => detailsDirty.value || newDate.value !== '' || newName.value !== '')
const confirm = ref<{ kind: 'add' } | { kind: 'remove'; holiday: Holiday } | null>(null)
const dialogError = ref<string | undefined>(undefined)

function askToAdd(): void {
  holidayAction.reset()
  if (newDate.value === '' || newName.value.trim() === '') {
    holidayAction.notice.value = { tone: 'danger', text: 'Enter the date and the name of the holiday.', stale: false }
    return
  }
  dialogError.value = undefined
  confirm.value = { kind: 'add' }
}

async function confirmed(given: string | undefined): Promise<void> {
  const pending = confirm.value
  if (pending === null) {
    return
  }
  const reasonGiven = given ?? ''
  dialogError.value = undefined
  holidayAction.busy.value = true
  try {
    if (pending.kind === 'add') {
      await addHoliday(id.value, newDate.value, newName.value, reasonGiven)
      holidayAction.notice.value = { tone: 'success', text: `${newName.value.trim()} was added on ${formatDay(newDate.value)}.`, stale: false }
      if (Number(newDate.value.slice(0, 4)) === year.value) {
        await holidays.reload()
      } else {
        yearText.value = newDate.value.slice(0, 4)
        year.value = Number(yearText.value)
      }
      newDate.value = ''
      newName.value = ''
    } else {
      await removeHoliday(id.value, pending.holiday.id, reasonGiven)
      holidayAction.notice.value = { tone: 'success', text: `${pending.holiday.name} was removed.`, stale: false }
      await holidays.reload()
    }
    confirm.value = null
  } catch (caught) {
    dialogError.value = failureText(asApiError(caught), 'public holiday')
  } finally {
    holidayAction.busy.value = false
  }
}
</script>

<template>
  <PageHeader
    :title="calendar?.name ?? 'Business calendar'"
    show-back
    back-fallback="/admin/calendars"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Business calendars', to: '/admin/calendars' }, { label: calendar?.name ?? 'Calendar' }]"
  />
  <div class="page-body stack">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.status === 404 ? 'This calendar does not exist.' : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This calendar could not be found."
      @retry="query.reload"
    >
      <div
        v-if="calendar !== null"
        class="stack"
      >
        <ActionNotice
          :notice="calendarAction.notice.value"
          @dismiss="calendarAction.reset"
          @reload="reload"
        />
        <form
          class="stack"
          novalidate
          aria-label="Calendar details"
          @submit.prevent="save"
        >
          <TextInput
            v-model="name"
            label="Name"
            required
            :maxlength="100"
            :errors="calendarAction.errorsOf('name')"
          />
          <fieldset class="days">
            <legend>Working days</legend>
            <CheckboxInput
              v-for="day in WEEK_DAYS"
              :key="day"
              :model-value="days.includes(day)"
              :label="day"
              @update:model-value="toggleDay(day, $event)"
            />
            <p
              v-for="message in calendarAction.errorsOf('workingDays')"
              :key="message"
              class="error"
            >
              {{ message }}
            </p>
          </fieldset>
          <CheckboxInput
            v-model="isDefault"
            label="This is the default calendar"
            hint="The tenant must always keep a default calendar: make another calendar the default instead of clearing this."
            name="isDefault"
            :errors="calendarAction.errorsOf('isDefault')"
            :disabled="calendar.isDefault"
          />
          <ChangeReasonField
            v-model="reason"
            :errors="calendarAction.errorsOf('reason')"
          />
          <div>
            <button
              type="submit"
              class="button button--primary"
              :disabled="calendarAction.busy.value"
            >
              {{ calendarAction.busy.value ? 'Saving' : 'Save changes' }}
            </button>
          </div>
        </form>

        <section
          class="stack"
          aria-labelledby="holidays-heading"
        >
          <h2 id="holidays-heading">
            Public holidays
          </h2>
          <p
            v-if="nextYearMissing"
            class="year-warning"
          >
            <AppIcon
              name="warning"
              :size="18"
            />
            <span>No public holidays are loaded for {{ nextYear }} yet. Due dates that fall in {{ nextYear }} will count 1 January and the other holidays as working days until you add them.</span>
          </p>
          <ActionNotice
            :notice="holidayAction.notice.value"
            @dismiss="holidayAction.reset"
            @reload="holidays.reload"
          />
          <div class="year">
            <SelectInput
              v-model="yearText"
              name="year"
              label="Year"
              :options="yearOptions"
            />
          </div>
          <ViewState
            :state="holidays.state.value"
            :error-message="holidays.error.value?.title"
            :correlation-id="holidays.error.value?.correlationId ?? undefined"
            :empty-message="`There are no public holidays in ${year}.`"
            @retry="holidays.reload"
          >
            <WideTableContainer :label="`Public holidays ${year}`">
              <table>
                <caption class="sr-only">
                  Public holidays {{ year }}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">
                      Date
                    </th>
                    <th scope="col">
                      Holiday
                    </th>
                    <th scope="col">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="holiday in holidays.data.value ?? []"
                    :key="holiday.id"
                  >
                    <td>{{ formatDay(holiday.date) }}</td>
                    <td>{{ holiday.name }}</td>
                    <td>
                      <button
                        type="button"
                        class="button"
                        :aria-label="`Remove ${holiday.name}`"
                        @click="dialogError = undefined; confirm = { kind: 'remove', holiday }"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </WideTableContainer>
          </ViewState>

          <form
            class="form-grid"
            novalidate
            aria-label="Add a public holiday"
            @submit.prevent="askToAdd"
          >
            <FormField
              v-slot="{ id: fieldId, describedby, invalid }"
              label="Date"
              required
              name="date"
              :errors="holidayAction.errorsOf('date')"
            >
              <input
                :id="fieldId"
                v-model="newDate"
                class="form-control"
                type="date"
                :aria-describedby="describedby"
                :aria-invalid="invalid ? 'true' : undefined"
              >
            </FormField>
            <TextInput
              v-model="newName"
              label="Holiday name"
              required
              :maxlength="100"
              :errors="holidayAction.errorsOf('name')"
            />
            <div class="add">
              <button
                type="submit"
                class="button button--primary"
                :disabled="holidayAction.busy.value"
              >
                Add holiday
              </button>
            </div>
          </form>
        </section>
      </div>
    </ViewState>
  </div>

  <ConfirmDialog
    v-if="confirm !== null"
    :title="confirm.kind === 'add' ? 'Add this public holiday?' : 'Remove this public holiday?'"
    :message="confirm.kind === 'add' ? `${newName.trim()} on ${formatDay(newDate)} stops counting as a business day for every due date calculated from now on.` : `${confirm.holiday.name} on ${formatDay(confirm.holiday.date)} counts as a business day again for due dates calculated from now on.`"
    :confirm-label="confirm.kind === 'add' ? 'Add holiday' : 'Remove holiday'"
    :danger="confirm.kind === 'remove'"
    require-reason
    reason-label="Reason for the change"
    :reason-max-length="REASON_MAX_LENGTH"
    :busy="holidayAction.busy.value"
    :error-message="dialogError"
    @confirm="confirmed"
    @cancel="confirm = null"
  />
</template>

<style scoped>
.year-warning {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  margin: 0;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-control);
  background: var(--status-warning-soft);
  color: var(--text-primary);
}

h2 {
  margin: 0;
  font-size: 1.125rem;
}

.days {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.5rem;
  margin: 0;
  padding: 0;
  border: 0;
}

.days legend {
  margin-bottom: 0.5rem;
  font-weight: 600;
}

.error {
  flex-basis: 100%;
  margin: 0;
  color: var(--status-danger);
}

.year {
  display: flex;
  gap: 0.75rem;
  align-items: flex-end;
}

.add {
  align-self: end;
}

th,
td {
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
}

thead th {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.75rem;
  text-transform: uppercase;
}
</style>

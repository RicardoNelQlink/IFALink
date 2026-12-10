<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import FormErrorSummary from '../../../components/FormErrorSummary.vue'
import PageHeader from '../../../components/PageHeader.vue'
import SelectInput from '../../../components/SelectInput.vue'
import TextInput from '../../../components/TextInput.vue'
import ToastMessage from '../../../components/ToastMessage.vue'
import type { ApiError } from '../../../api/client'
import { asApiError } from '../../../composables/useApiQuery'
import { searchBrokers, type BrokerSearchItem } from '../../brokers/brokersApi'
import { saveFile } from '../../dashboards/dashboardsApi'
import { exportFileName, requestDataSubjectExport, SUBJECT_OPTIONS, type DataSubjectRequest, type SubjectType } from './dataSubjectExport'

/**
 * Data-subject export (E10-R13, E09-R12): all the personal information held for one broker or one client, as a JSON file,
 * within the user's data scope. A broker is found by searching and chosen; a client is named by surname and initials and,
 * optionally, date of birth. The API audits every export, shows identity numbers in clear in the file, and decides the scope.
 */
const subjectType = ref<SubjectType>('Broker')
const brokerSearch = ref('')
const brokers = ref<BrokerSearchItem[] | null>(null)
const brokerId = ref('')
const searching = ref(false)
const searchFailure = ref<ApiError | null>(null)
const surname = ref('')
const initials = ref('')
const dateOfBirth = ref('')

const busy = ref(false)
const fieldErrors = ref<Record<string, string[]>>({})
const failure = ref<string | null>(null)
const done = ref(false)
/** Set after an export refused for its fields: the summary lists each, with a link to its field. */
const showSummary = ref(false)
const summary = ref<InstanceType<typeof FormErrorSummary> | null>(null)

/** Shows the error summary and moves focus to it, once it is on the page. */
async function showProblems(): Promise<void> {
  showSummary.value = true
  await nextTick()
  await summary.value?.focus()
}

const isBroker = computed(() => subjectType.value === 'Broker')
const brokerOptions = computed(() => [
  { value: '', label: 'Choose a broker' },
  ...(brokers.value ?? []).map((item) => ({ value: item.id, label: `${item.displayName} (${item.code})` })),
])

function errorsOf(field: string): string[] {
  return fieldErrors.value[field] ?? []
}

function clearOutcome(): void {
  showSummary.value = false
  fieldErrors.value = {}
  failure.value = null
  done.value = false
}

function onSubjectChange(value: string): void {
  subjectType.value = value === 'Client' ? 'Client' : 'Broker'
  clearOutcome()
}

async function findBrokers(): Promise<void> {
  searching.value = true
  searchFailure.value = null
  brokerId.value = ''
  try {
    brokers.value = (await searchBrokers(brokerSearch.value.trim(), null)).items
  } catch (caught) {
    brokers.value = null
    searchFailure.value = asApiError(caught)
  } finally {
    searching.value = false
  }
}

function requestBody(): DataSubjectRequest {
  if (isBroker.value) {
    return { subjectType: 'Broker', brokerId: brokerId.value }
  }
  return {
    subjectType: 'Client',
    surname: surname.value.trim(),
    initials: initials.value.trim(),
    ...(dateOfBirth.value === '' ? {} : { dateOfBirth: dateOfBirth.value }),
  }
}

async function runExport(): Promise<void> {
  if (busy.value) {
    return
  }
  clearOutcome()
  if (isBroker.value && brokerId.value === '') {
    fieldErrors.value = { brokerId: ['Choose the broker to export.'] }
    await showProblems()
    return
  }
  busy.value = true
  try {
    saveFile(await requestDataSubjectExport(requestBody()), exportFileName(new Date()))
    done.value = true
  } catch (caught) {
    const error = asApiError(caught)
    fieldErrors.value = error.fieldErrors
    if (error.status === 404) {
      failure.value = isBroker.value ? 'That broker was not found in your data scope.' : 'No client with a policy in your data scope matches those details.'
    } else if (error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
      await showProblems()
    } else if (error.status === 403) {
      failure.value = `You are not permitted to do this. ${error.title}`
    } else {
      failure.value = error.title
    }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <PageHeader
    title="Data-subject export"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Data-subject export' }]"
  />
  <div class="page-body stack">
    <section
      class="stack"
      aria-labelledby="export-heading"
    >
      <h2 id="export-heading">
        Export a person's information
      </h2>
      <p class="hint">
        The file holds every record kept for the broker or client, with the documents' records and the audit events of those records, within your data scope.
        Identity numbers are shown in full. Every export is recorded in the audit trail.
      </p>
      <FormErrorSummary
        v-if="showSummary"
        ref="summary"
        :errors="fieldErrors"
        @dismiss="showSummary = false"
      />
      <ToastMessage
        v-if="failure !== null"
        tone="danger"
        @dismiss="failure = null"
      >
        {{ failure }}
      </ToastMessage>
      <ToastMessage
        v-if="done"
        tone="success"
        @dismiss="done = false"
      >
        The export was downloaded.
      </ToastMessage>
      <form
        novalidate
        class="stack"
        aria-label="Data-subject export"
        @submit.prevent="runExport"
      >
        <SelectInput
          label="Data subject"
          :options="SUBJECT_OPTIONS"
          :model-value="subjectType"
          name="subjectType"
          :errors="errorsOf('subjectType')"
          @update:model-value="onSubjectChange"
        />
        <template v-if="isBroker">
          <div class="button-row">
            <TextInput
              v-model="brokerSearch"
              label="Find a broker"
              hint="Search by name, code or membership number."
              type="search"
            />
            <button
              type="button"
              class="button"
              :disabled="searching"
              :aria-busy="searching ? 'true' : undefined"
              @click="findBrokers"
            >
              {{ searching ? 'Searching' : 'Search brokers' }}
            </button>
          </div>
          <p
            v-if="searchFailure !== null"
            role="alert"
            class="hint"
          >
            {{ searchFailure.title }}
            <button
              type="button"
              class="button"
              @click="findBrokers"
            >
              Try again
            </button>
          </p>
          <p
            v-else-if="brokers !== null && brokers.length === 0"
            class="hint"
          >
            No brokers match that search.
          </p>
          <SelectInput
            v-else-if="brokers !== null"
            v-model="brokerId"
            label="Broker"
            required
            :options="brokerOptions"
            name="brokerId"
            :errors="errorsOf('brokerId')"
          />
          <p
            v-else
            class="hint"
          >
            Search, then choose the broker.
          </p>
          <p
            v-if="brokers === null && errorsOf('brokerId').length > 0"
            class="hint"
          >
            {{ errorsOf('brokerId').join(' ') }}
          </p>
        </template>
        <template v-else>
          <TextInput
            v-model="surname"
            label="Surname"
            required
            :maxlength="100"
            name="surname"
            :errors="errorsOf('surname')"
          />
          <TextInput
            v-model="initials"
            label="Initials"
            required
            :maxlength="20"
            name="initials"
            :errors="errorsOf('initials')"
          />
          <TextInput
            v-model="dateOfBirth"
            label="Date of birth"
            type="date"
            hint="Optional. Narrows the match when several clients share a name."
            name="dateOfBirth"
            :errors="errorsOf('dateOfBirth')"
          />
        </template>
        <div class="button-row">
          <button
            type="submit"
            class="button button--primary"
            :disabled="busy"
            :aria-busy="busy ? 'true' : undefined"
          >
            {{ busy ? 'Exporting' : 'Download export' }}
          </button>
        </div>
      </form>
    </section>
  </div>
</template>

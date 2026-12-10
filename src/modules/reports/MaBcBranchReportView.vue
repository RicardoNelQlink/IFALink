<script setup lang="ts">
import { formatCount } from '../../format/count'
import { computed, reactive, watch } from 'vue'
import SelectInput from '../../components/SelectInput.vue'
import TextInput from '../../components/TextInput.vue'
import ViewState from '../../components/ViewState.vue'
import FiguresAsAt from './FiguresAsAt.vue'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { useApiQuery } from '../../composables/useApiQuery'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import ReportSection from './ReportSection.vue'
import ReportShell from './ReportShell.vue'
import { fetchReport, MA_BC_BRANCH_PATH, reportExportPath, type MaBcBranchReport } from './reportsApi'
import { useReportFilters } from './useReportFilters'

/**
 * Report 3, MA vs BC vs Branch (frame 59c; E12 section 2.3): each Marketing Assistant, the Broker Consultants linked to
 * them, each Broker Consultant's branch and the number of active brokers with both. A Marketing Assistant's name is
 * written once, on the first of their rows; assistive technology reads it on every row.
 */
interface Filters extends Record<string, string> {
  asAt: string
  branchId: string
  maStaffId: string
}

const { filters, apply } = useReportFilters<Filters>(['asAt', 'branchId', 'maStaffId'])
const draft = reactive<Filters>({ ...filters.value })
watch(filters, (applied) => Object.assign(draft, applied))

const lookups = useLookupOptions(() => ['branches', 'staff:MarketingAssistant'])

const report = useApiQuery<MaBcBranchReport>((signal) => fetchReport<MaBcBranchReport>(MA_BC_BRANCH_PATH, filters.value, signal), {
  watch: [filters],
  isEmpty: (data) => data.rows.length === 0,
})

const data = computed(() => report.data.value)
const exportPath = computed(() => (report.state.value === 'data' ? reportExportPath(MA_BC_BRANCH_PATH, filters.value) : null))
const rows = computed(() => (data.value?.rows ?? []).map((row, index, all) => ({ ...row, first: index === 0 || all[index - 1]?.maStaffId !== row.maStaffId })))
</script>

<template>
  <ReportShell
    code="ma-bc-branch"
    :export-path="exportPath"
    @apply="apply({ ...draft })"
    @refreshed="report.reload"
  >
    <template #filters>
      <TextInput
        v-model="draft.asAt"
        label="As at"
        type="date"
      />
      <SelectInput
        v-model="draft.branchId"
        label="Branch"
        :options="lookups.optionsFor('branches', 'All in your scope')"
      />
      <SelectInput
        v-model="draft.maStaffId"
        label="Marketing Assistant"
        :options="lookups.optionsFor('staff:MarketingAssistant', 'All')"
      />
    </template>
    <ViewState
      :state="report.state.value"
      :error-message="report.error.value?.title"
      :error-status="report.error.value?.status"
      :correlation-id="report.error.value?.correlationId ?? undefined"
      empty-message="No Marketing Assistant is linked to a Broker Consultant through an active broker for these filters within your scope."
      @retry="report.reload"
    >
      <template #empty-note>
        <p class="view-state__message">
          <FiguresAsAt :figures-as-at="data?.figuresAsAt ?? null" />
        </p>
      </template>
      <template v-if="data !== null">
        <ReportSection
          heading="Marketing Assistants, their Broker Consultants and each BC's branch"
        />
        <WideTableContainer label="Marketing Assistants, their Broker Consultants and each BC's branch">
          <table class="report-table">
            <thead>
              <tr>
                <th scope="col">
                  Marketing Assistant
                </th>
                <th scope="col">
                  Broker Consultant
                </th>
                <th scope="col">
                  Branch of the BC
                </th>
                <th
                  scope="col"
                  class="report-table__number"
                >
                  Active brokers with both
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in rows"
                :key="`${row.maStaffId}:${row.bcStaffId}`"
              >
                <th scope="row">
                  <span :class="{ 'sr-only': !row.first }">{{ row.maName }}</span>
                </th>
                <td>{{ row.bcName }}</td>
                <td>{{ row.branchName ?? 'No branch' }}</td>
                <td class="report-table__number">
                  {{ formatCount(row.brokers) }}
                </td>
              </tr>
            </tbody>
          </table>
        </WideTableContainer>
        <p class="report-note">
          A Broker Consultant is linked to a Marketing Assistant when at least one active broker has that MA and that BC. The branch is the BC's branch on their staff record.
        </p>
      </template>
    </ViewState>
  </ReportShell>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DataTable, { type DataTableColumn } from '../../../components/DataTable.vue'
import FilterBar, { type FilterDefinition } from '../../../components/FilterBar.vue'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useKeysetList } from '../../../composables/useKeysetList'
import type { FieldErrors } from '../../../api/client'
import { asApiError } from '../../../composables/useApiQuery'
import { useLookupOptions } from '../masterdata/useLookupOptions'
import ActionNotice from './ActionNotice.vue'
import ChangeHistory from './ChangeHistory.vue'
import { failureText, humanise, single, useAction } from './common'
import { HISTORY_PATHS } from './history'
import PdfTemplateRegisterForm from './PdfTemplateRegisterForm.vue'
import { emptyRegisterDraft, listPdfTemplates, PDF_CASE_TYPE_OPTIONS, registerPdfTemplate, TOO_LARGE_MESSAGE, type PdfTemplate, type RegisterDraft } from './pdfTemplates'

/**
 * The PDF templates (E06-R01 to R04): the pre-fillable application forms registered per provider and product, and the
 * Membership form. Search and filters live in the route query so Back from a template restores them. A template is opened
 * to map its fields. The change history lists every registration, mapping change and deactivation with the reason given.
 */
const route = useRoute()
const router = useRouter()
const search = computed(() => single(route.query['q']))
const caseType = computed(() => single(route.query['caseType']))
const status = computed(() => single(route.query['status']))
const provider = computed(() => single(route.query['provider']))

const list = useKeysetList<PdfTemplate>(
  (cursor, signal) => listPdfTemplates({ search: search.value, caseType: caseType.value, status: status.value, productProviderId: provider.value }, cursor, signal),
  [search, caseType, status, provider], { keepOnWatch: true }
)
const lookups = useLookupOptions(() => ['providers'])
const action = useAction(() => 'PDF template')

const registering = ref(false)
const draft = ref<RegisterDraft>(emptyRegisterDraft())
const reason = ref('')
const failure = ref<string | undefined>(undefined)
/** The field errors of a refused registration, for the error summary at the top of the form. */
const refused = ref<FieldErrors | null>(null)
const registerForm = ref<InstanceType<typeof PdfTemplateRegisterForm> | null>(null)

/** The form as the edit began, to tell whether it holds unsaved changes. */
let editStart = ''
const formText = (): string => JSON.stringify([{ ...draft.value, file: draft.value.file === null ? null : [draft.value.file.name, draft.value.file.size] }, reason.value])
useUnsavedChanges(() => registering.value && formText() !== editStart)

const columns: DataTableColumn[] = [
  { key: 'name', label: 'Template' },
  { key: 'caseType', label: 'Case type' },
  { key: 'productProviderName', label: 'Provider' },
  { key: 'versionNumber', label: 'Version' },
  { key: 'fields', label: 'Mapped fields' },
  { key: 'isActive', label: 'Status' },
]

const filters = computed<FilterDefinition[]>(() => [
  { key: 'caseType', label: 'Case type', options: [{ value: '', label: 'All case types' }, ...PDF_CASE_TYPE_OPTIONS], value: caseType.value },
  { key: 'provider', label: 'Provider', options: lookups.optionsFor('providers', 'All providers'), value: provider.value },
  {
    key: 'status',
    label: 'Status',
    options: [
      { value: '', label: 'All statuses' },
      { value: 'Active', label: 'Active' },
      { value: 'Inactive', label: 'Inactive' },
    ],
    value: status.value,
  },
])

const filtered = computed(() => search.value.trim() !== '' || caseType.value !== '' || status.value !== '' || provider.value !== '')

function setQuery(patch: Record<string, string>): void {
  const merged: Record<string, unknown> = { ...route.query, ...patch }
  void router.replace({ query: Object.fromEntries(Object.entries(merged).filter(([, value]) => typeof value === 'string' && value !== '')) as Record<string, string> })
}

function startNew(): void {
  action.reset()
  failure.value = undefined
  refused.value = null
  draft.value = emptyRegisterDraft()
  reason.value = ''
  registering.value = true
  editStart = formText()
}

async function register(): Promise<void> {
  failure.value = undefined
  refused.value = null
  action.busy.value = true
  action.notice.value = null
  action.fieldErrors.value = {}
  try {
    const created = await registerPdfTemplate(draft.value, reason.value)
    // Closed before the navigation, so that opening the new template is not held back by the warning.
    registering.value = false
    await router.push(`/admin/pdf-templates/${created.template.id}`)
  } catch (caught) {
    const error = asApiError(caught)
    action.fieldErrors.value = error.fieldErrors
    if (error.status === 413 || error.code === 'document.too-large') {
      failure.value = TOO_LARGE_MESSAGE
    } else if (Object.keys(error.fieldErrors).length === 0 || error.status !== 400) {
      failure.value = failureText(error, 'PDF template')
    } else {
      refused.value = error.fieldErrors
    }
  } finally {
    action.busy.value = false
  }
  if (refused.value !== null) {
    await nextTick()
    await registerForm.value?.focusSummary()
  }
}
</script>

<template>
  <PageHeader
    title="PDF templates"
    show-back
    back-fallback="/admin"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'PDF templates' }]"
  >
    <template #actions>
      <button
        type="button"
        class="button button--primary"
        @click="startNew"
      >
        Register template
      </button>
    </template>
  </PageHeader>
  <div class="page-body stack">
    <ActionNotice
      :notice="action.notice.value"
      @dismiss="action.reset"
      @reload="list.reload"
    />
    <PdfTemplateRegisterForm
      v-if="registering"
      ref="registerForm"
      v-model="draft"
      v-model:reason="reason"
      :busy="action.busy.value"
      :failure="failure"
      :errors-of="action.errorsOf"
      :refused="refused"
      @submit="register"
      @dismiss-summary="refused = null"
      @cancel="registering = false"
    />
    <FilterBar
      search-label="Search templates by name"
      :search="search"
      :filters="filters"
      @update:search="setQuery({ q: $event })"
      @update:filter="(key, value) => setQuery({ [key]: value })"
    />
    <DataTable
      label="PDF templates"
      :columns="columns"
      :rows="list.items.value"
      :row-key="(row: PdfTemplate) => row.id"
      :row-to="(row: PdfTemplate) => `/admin/pdf-templates/${row.id}`"
      :state="list.state.value"
      :error="list.error.value"
      :empty-message="filtered ? 'No PDF templates match these filters.' : 'There are no PDF templates yet. Register the first one to let users pre-fill applications from a PDF.'"
      :has-more="list.hasMore.value"
      :loading-more="list.loadingMore.value"
      :more-error="list.moreError.value?.title"
      @retry="list.reload"
      @load-more="list.loadMore"
    >
      <template #cell-caseType="{ row }">
        {{ humanise(row.caseType) }}
      </template>
      <template #cell-productProviderName="{ row }">
        {{ row.productProviderName ?? (row.caseType === 'Membership' ? 'Not applicable' : '–') }}
      </template>
      <template #cell-versionNumber="{ row }">
        Version {{ row.versionNumber }}
      </template>
      <template #cell-fields="{ row }">
        <template v-if="row.discoveryStatus === 'Pending'">
          Reading the form
        </template>
        <template v-else-if="row.discoveryStatus === 'Failed'">
          Could not be read
        </template>
        <template v-else>
          {{ row.mappedFieldCount }} of {{ row.fieldCount }}
        </template>
      </template>
      <template #cell-isActive="{ row }">
        <StatusPill :status="row.isActive ? 'Active' : 'Inactive'" />
      </template>
    </DataTable>

    <ChangeHistory
      :path="HISTORY_PATHS.pdfTemplates"
      subject="the PDF templates"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import PageHeader from '../../components/PageHeader.vue'
import RecordChangedNotice from '../../components/RecordChangedNotice.vue'
import StatusPill, { type StatusTone } from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import CopyValueButton from '../../components/CopyValueButton.vue'
import ViewState from '../../components/ViewState.vue'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { useRecordVersionCheck } from '../../composables/useRecordVersionCheck'
import { useSessionStore } from '../../stores/session'
import { formatDateTime, formatDay, todayInTenantZone } from '../admin/format'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import ApplicationPanel from '../applications/ApplicationPanel.vue'
import CaseDocumentsPanel from '../documents/CaseDocumentsPanel.vue'
import CaseCommentsPanel from './CaseCommentsPanel.vue'
import CaseCompleteDialog from './CaseCompleteDialog.vue'
import CaseEditDialog, { type CaseEditChoice } from './CaseEditDialog.vue'
import CaseHistoryPanel from './CaseHistoryPanel.vue'
import CaseNtuDialog from './CaseNtuDialog.vue'
import CaseReassignDialog, { type ReassignChoice } from './CaseReassignDialog.vue'
import CaseTasksPanel from './CaseTasksPanel.vue'
import { canStartNewBusinessFrom } from './caseCreateApi'
import {
  cancelCase,
  closeCaseAsNtu,
  asPriority,
  completeCase,
  type CompletionPolicyStatus,
  editCase,
  getCase,
  getCaseTabCounts,
  isOpenTask,
  listCaseTasks,
  listHistory,
  ntuReasonLabel,
  OPEN_TASKS,
  priorityTone,
  reassignCase,
  refusalMessage,
  reopenCase,
  startCase,
  STALE_VERSION,
  type CaseTabCounts,
  type CaseView,
  taskStatusLabel,
  type TaskView,
} from './caseDetailApi'
import { statusLabel, typeLabel } from './casesApi'
import { useUserNames } from './useUserNames'

/**
 * One case (`content.view`, scoped; E04-R09): the header, the case information and the tabs Tasks,
 * Application, Documents, Comments and History, the active tab in the route query so that a reload or
 * a link opens the same one. The actions show by permission (presentation only; the API decides every
 * request again): Start, Complete (with override over open tasks), Close as NTU, Cancel (E04-R17), Reopen and Reassign.
 * Every panel has its own loading, error, empty and data states.
 */
const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const caseId = computed(() => (typeof route.params['id'] === 'string' ? route.params['id'] : ''))
const query = useApiQuery((signal) => getCase(caseId.value, signal), { watch: [caseId] })
const record = computed(() => query.data.value)

// ADR-0065 (IFALink-qe04): the case is read again every minute while the tab is visible. The version on screen stays until
// "Show changes" is chosen, so a save still sends it and nothing typed is lost.
const versionCheck = useRecordVersionCheck<CaseView>({
  id: () => caseId.value,
  shown: () => record.value,
  read: (signal) => getCase(caseId.value, signal),
  readHistory: async (signal) => (await listHistory(caseId.value, null, signal)).items,
  onRefused: (error) => {
    query.error.value = error
    query.data.value = null
  },
})

function showChanges(): void {
  void query.reload()
}

// The product list is read only for a case that names a product (a quote or a New Business case, E07-R01).
const lookups = useLookupOptions(() => (record.value?.productId === null || record.value?.productId === undefined ? ['providers'] : ['providers', 'products']))
const users = useUserNames()
watch(
  record,
  (value) => {
    if (value !== null) {
      users.want([value.assigneeName === null ? value.assigneeUserId : null, value.lastUpdatedByUserId])
    }
  },
  { immediate: true },
)

/**
 * How much the Documents, Comments and History tabs hold, from the API. Read when the case is, and again after a change
 * the tabs can make; a failed read leaves the tab without a count rather than interrupting the page.
 */
const tabCounts = ref<CaseTabCounts | null>(null)

async function loadTabCounts(): Promise<void> {
  if (caseId.value === '') {
    return
  }
  try {
    tabCounts.value = await getCaseTabCounts(caseId.value)
  } catch {
    // The tabs keep the counts they had.
  }
}

watch([caseId, () => record.value?.version], () => {
  if (record.value !== null) {
    void loadTabCounts()
  }
})

const TABS = [
  { key: 'tasks', label: 'Tasks' },
  { key: 'application', label: 'Application' },
  { key: 'documents', label: 'Documents' },
  { key: 'comments', label: 'Comments' },
  { key: 'history', label: 'History' },
] as const
type TabKey = (typeof TABS)[number]['key']

/** The Application tab belongs to New Business and Increase cases only (E04-R09). */
const tabs = computed(() => TABS.filter((tab) => tab.key !== 'application' || record.value === null || record.value.caseType === 'NewBusiness' || record.value.caseType === 'Increase'))

const activeTab = computed<TabKey>(() => {
  const raw = route.query['tab']
  const value = Array.isArray(raw) ? raw[0] : raw
  return tabs.value.find((tab) => tab.key === value)?.key ?? 'tasks'
})

/** The number a tab shows: the tasks read by the Tasks tab, the other counts from the API; null while not known. */
function countOf(key: TabKey): number | null {
  switch (key) {
    case 'tasks':
      return tasksLoaded.value ? tasks.value.length : null
    case 'documents':
    case 'comments':
    case 'history':
      return tabCounts.value === null ? null : tabCounts.value[key]
    default:
      return null
  }
}

function selectTab(key: TabKey): void {
  void router.replace({ query: { ...route.query, tab: key } })
}

function onTabKeydown(event: KeyboardEvent, index: number): void {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  const last = tabs.value.length - 1
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? last : index + step
  const target = tabs.value[Math.min(Math.max(next, 0), last)]
  if (target === undefined || (step === 0 && event.key !== 'Home' && event.key !== 'End')) {
    return
  }
  event.preventDefault()
  selectTab(target.key)
  void nextTick(() => document.getElementById(`case-tab-${target.key}`)?.focus())
}

const can = (code: string): boolean => session.hasAnyPermission(code)
const completed = computed(() => record.value?.status === 'Completed')
const cancelled = computed(() => record.value?.status === 'Cancelled')
/** Completed or Cancelled: no task moves and nothing is reassigned (E04-R12, E04-R17). */
const closed = computed(() => completed.value || cancelled.value)
const canStart = computed(() => record.value?.status === 'NotYetStarted' && can('case.update'))
const canComplete = computed(() => record.value?.status === 'InProgress' && can('case.update'))
// New Business (which needs its policy) and Increase cases close as NTU (BA decision of 27 October 2026).
const canCloseAsNtu = computed(
  () =>
    record.value !== null &&
    ((record.value.caseType === 'NewBusiness' && record.value.policyId !== null) || record.value.caseType === 'Increase') &&
    !closed.value &&
    can('case.update'),
)
const canReopen = computed(() => closed.value && can('case.complete.override'))
/**
 * E04-R06, client ruling 13 of 18 November 2026: the title, description and priority of an open case are editable by its
 * assignee holding `case.update`, and by no one else. A case recorded unclaimed in a queue before BRS v1.7 has no assignee, so
 * no one edits it until it is reassigned. The API checks it again.
 */
const canEdit = computed(
  () =>
    record.value !== null &&
    !closed.value &&
    can('case.update') &&
    record.value.assigneeUserId !== null &&
    record.value.assigneeUserId === session.me?.userId,
)
const canReassign = computed(() => record.value !== null && !closed.value && can('case.reassign'))
/** E07-R03, OI-42: a Completed quote without a policy starts one New Business case (the API checks it again). */
const canStartNewBusiness = computed(() => record.value !== null && canStartNewBusinessFrom(record.value) && can('case.create'))
/** A quote for new business shows the New Business case started from it, or that none has been. */
const isQuoteForNewBusiness = computed(() => record.value?.caseType === 'Quotes' && record.value.policyId === null)

/**
 * E04-R17: an Operational Manager or System Administrator cancels any open case in scope; any other holder of `case.cancel`
 * only a case assigned to them (BRS v1.7: queue membership gives nothing). The API checks it again.
 */
const canCancel = computed(() => {
  const value = record.value
  if (value === null || closed.value || !can('case.cancel')) {
    return false
  }
  const roles = session.me?.roles ?? []
  if (roles.includes('OperationalManager') || roles.includes('SystemAdministrator')) {
    return true
  }
  return value.assigneeUserId === session.me?.userId
})

const ntuReasonText = computed(() => {
  const value = record.value
  if (value === null || value.ntuReasonCategory === null) {
    return ''
  }
  return value.ntuReasonText === null ? ntuReasonLabel(value.ntuReasonCategory) : `${ntuReasonLabel(value.ntuReasonCategory)}: ${value.ntuReasonText}`
})

/** The case-level SLA (E05-R18) as business days; the due date beside it comes from the API. */
function caseSlaText(value: CaseView): string {
  const days = value.caseSlaBusinessDays ?? 0
  return `${String(days)} business ${days === 1 ? 'day' : 'days'}`
}

/** E05-R18, E07-R09: the case due date, or why there is none yet; paused while a pausing task is In Progress. */
function caseDueText(value: CaseView): string {
  if (value.caseDueDate === null) {
    return value.status === 'NotYetStarted' ? 'Starts when the case goes In Progress' : '–'
  }
  const due = formatDay(value.caseDueDate)
  if (value.caseSlaPausedAt !== null) {
    return `${due} (clock paused since ${formatDateTime(value.caseSlaPausedAt)})`
  }
  return value.isCaseSlaBreached ? `${due} (SLA breached)` : due
}

const today = todayInTenantZone()
const tasks = ref<TaskView[]>([])
/** True once the Tasks tab has read the tasks, so their count can be shown on the tab. */
const tasksLoaded = ref(false)

type Dialog = 'start' | 'complete' | 'override' | 'ntu' | 'cancel' | 'reopen' | 'reassign' | 'edit'
const dialog = ref<Dialog | null>(null)
const dialogError = ref<string | undefined>(undefined)
/** The field errors of a refused edit (E04-R06), shown beside the fields of the edit dialog. */
const dialogStale = ref(false)
const dialogFieldErrors = ref<Readonly<Record<string, readonly string[]>>>({})
const busy = ref(false)
const notice = ref<{ tone: 'success' | 'danger' | 'warning'; text: string; stale: boolean } | null>(null)

function open(which: Dialog): void {
  dialogError.value = undefined
  dialogFieldErrors.value = {}
  dialogStale.value = false
  dialog.value = which
}

/** The case's own legal hold was placed or released: the record keeps it, so the Documents tab shows the right button when it is opened again. */
function onCaseHoldChanged(held: boolean): void {
  const current = record.value
  if (current !== null) {
    query.data.value = { ...current, onLegalHold: held }
  }
}

function reloadLatest(): void {
  notice.value = null
  void query.reload()
}

/** Runs a case action: the answer replaces the case; a refusal shows in the dialog, or as a reload prompt when stale. */
async function act(action: (current: CaseView) => Promise<CaseView>, done: string): Promise<boolean> {
  const current = record.value
  if (current === null) {
    return false
  }
  busy.value = true
  dialogError.value = undefined
  dialogFieldErrors.value = {}
  try {
    query.data.value = await action(current)
    dialog.value = null
    notice.value = { tone: 'success', text: done, stale: false }
    return true
  } catch (caught) {
    const error = asApiError(caught)
    if (error.status === 409 && error.code === STALE_VERSION && dialog.value === 'edit') {
      // The edit dialog stays open with what the user typed; the latest details are read on request.
      dialogStale.value = true
      dialogError.value = refusalMessage(error)
    } else if (error.status === 409 && error.code === STALE_VERSION) {
      dialog.value = null
      notice.value = { tone: 'danger', text: refusalMessage(error), stale: true }
    } else if (error.status === 409 && error.code === OPEN_TASKS) {
      return await handleOpenTasks()
    } else if (error.status === 404) {
      dialog.value = null
      await query.reload()
    } else if (dialog.value === 'edit' && error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
      dialogFieldErrors.value = error.fieldErrors
    } else {
      dialogError.value = refusalMessage(error)
    }
    return false
  } finally {
    busy.value = false
  }
}

/** The case's tasks read when the override opens (frame 24e): the open ones are listed in the dialog; null when not read. */
const overrideTasks = ref<TaskView[] | null>(null)
const overrideOpenTasks = computed(() => (overrideTasks.value ?? []).filter(isOpenTask))
const overrideMessage = computed(() => {
  const all = overrideTasks.value
  const caseNumber = record.value?.caseNumber ?? 'the case'
  const lead =
    all === null || overrideOpenTasks.value.length === 0
      ? 'The case has open tasks.'
      : `${String(overrideOpenTasks.value.length)} of ${String(all.length)} ${all.length === 1 ? 'task' : 'tasks'} on ${caseNumber} ${overrideOpenTasks.value.length === 1 ? 'is' : 'are'} still open.`
  return `${lead} Completing the case now cancels them, and the override is audited.`
})
const overrideConfirmLabel = computed(() => {
  const count = overrideOpenTasks.value.length
  return count === 0 ? 'Complete and cancel open tasks' : `Complete and cancel ${String(count)} ${count === 1 ? 'task' : 'tasks'}`
})

/** Reads the case's tasks for the override dialog; when they cannot be read the dialog still offers the override without the list. */
async function loadOverrideTasks(caseId: string): Promise<void> {
  overrideTasks.value = null
  try {
    overrideTasks.value = await listCaseTasks(caseId)
  } catch {
    overrideTasks.value = null
  }
}

/** E04-R12: open tasks block completion; only a holder of the override permission can complete over them. */
async function handleOpenTasks(): Promise<false> {
  if (can('case.complete.override')) {
    const current = record.value
    if (current !== null) {
      await loadOverrideTasks(current.id)
    }
    dialog.value = 'override'
  } else {
    dialog.value = null
    const titles = tasks.value.filter(isOpenTask).map((task) => task.title)
    notice.value = { tone: 'danger', text: `The case has open tasks${titles.length === 0 ? '' : `: ${titles.join(', ')}`}. Complete or cancel them first.`, stale: false }
  }
  return false
}

/** E05-R18, FR04.3 (frame 23d): the due date the case gets if started now, as the API worked it out on the business calendar. */
const startDueText = computed(() => {
  const value = record.value
  if (value === null || value.caseSlaBusinessDays === null) {
    return null
  }
  const due = value.dueDateIfStartedNow ?? null
  return due === null ? null : `The case is due ${formatDay(due)} on the IFAnet business calendar.`
})

const startMessage = computed(() => {
  const value = record.value
  const kind = value === null ? '' : `${typeLabel(value.caseType)} `
  const sla = value !== null && value.caseSlaBusinessDays !== null ? ' and the case SLA starts' : ''
  return `Start this ${kind}case? Its status changes from Not Yet Started to In Progress${sla}.`
})

function start(): void {
  void act((current) => startCase(current.id, current.version), 'The case is In Progress.')
}

/** The policy status a Servicing completion asked for, kept so that completing over open tasks sends it too (E07-R06). */
const pendingPolicyStatus = ref<CompletionPolicyStatus | null>(null)

function confirmComplete(policyStatus: CompletionPolicyStatus | null = null): void {
  pendingPolicyStatus.value = policyStatus
  void act((current) => completeCase(current.id, current.version, null, policyStatus), 'The case is Completed.')
}

function confirmOverride(reason: string | undefined): void {
  void act((current) => completeCase(current.id, current.version, { reason: reason ?? '' }, pendingPolicyStatus.value), 'The case is Completed and its open tasks are Cancelled.')
}

/** FR04.13 (frame 41b): the submission's Not Taken Up outcome; a refusal shows as a notice, since no dialog is open. */
async function onApplicationNtu(category: string, text: string | null): Promise<void> {
  dialog.value = null
  const closedAsNtu = await act((current) => closeCaseAsNtu(current.id, current.version, category, text), 'The case is closed as Not Taken Up.')
  if (!closedAsNtu && dialogError.value !== undefined) {
    notice.value = { tone: 'danger', text: dialogError.value, stale: false }
    dialogError.value = undefined
  }
}

function confirmNtu(category: string, text: string | null): void {
  void act((current) => closeCaseAsNtu(current.id, current.version, category, text), 'The case is closed as Not Taken Up.')
}

function confirmCancel(reason: string | undefined): void {
  void act((current) => cancelCase(current.id, current.version, reason ?? ''), 'The case is Cancelled and its open tasks are Cancelled.')
}

function confirmReopen(reason: string | undefined): void {
  void act((current) => reopenCase(current.id, current.version, reason ?? ''), 'The case is In Progress again.')
}

function reloadForEdit(): void {
  dialogStale.value = false
  dialogError.value = undefined
  void query.reload()
}

function confirmEdit(choice: CaseEditChoice): void {
  void act((current) => editCase(current.id, { version: current.version, ...choice }), 'The case was updated.')
}

function confirmReassign(choice: ReassignChoice): void {
  void act(
    (current) =>
      reassignCase(current.id, {
        version: current.version,
        assigneeUserId: choice.assigneeUserId,
        reason: choice.reason,
        alsoReassignOpenTasks: choice.alsoReassignOpenTasks,
      }),
    'The case was reassigned.',
  )
}

function onTasksChanged(): void {
  // Starting the first task moves the case to In Progress, so the case is read again.
  void query.reload()
}

const STATUS_TONES: Readonly<Record<string, StatusTone>> = { NotYetStarted: 'neutral', InProgress: 'warning', Completed: 'success', Cancelled: 'danger' }

/** The case status alone; a case closed as NTU also carries the "NTU" tag (E04-R02, OI-71; IFALink-qf01). */
function statusText(value: CaseView): string {
  return statusLabel(value.status)
}

const holder = computed(() => {
  const value = record.value
  if (value === null) {
    return '–'
  }
  // BRS v1.7: no case waits in a queue; one recorded in a queue before then shows as unassigned until it is reassigned.
  return value.assigneeUserId === null ? 'Unassigned' : (value.assigneeName ?? users.nameOf(value.assigneeUserId))
})

function dash(value: string | null | undefined): string {
  return value === null || value === undefined || value === '' ? '–' : value
}

/** The due summary of the open tasks in words: how many, the next due date and how many are overdue (E04-R09). */
const dueSummary = computed(() => {
  const summary = record.value?.dueSummary
  if (summary === null || summary === undefined || summary.openTasks === 0) {
    return 'No open tasks'
  }
  const parts = [`${String(summary.openTasks)} open ${summary.openTasks === 1 ? 'task' : 'tasks'}`]
  if (summary.nextDueDate !== null) {
    parts.push(`next due ${formatDay(summary.nextDueDate)}`)
  }
  if (summary.overdueTasks > 0) {
    parts.push(`${String(summary.overdueTasks)} past due date`)
  }
  return parts.join(', ')
})
const title = computed(() => (record.value === null ? 'Case' : `${record.value.caseNumber}: ${record.value.title}`))
const notFound = computed(() => query.error.value?.status === 404)
</script>

<template>
  <PageHeader
    :title="title"
    :breadcrumb="record === null ? [{ label: 'Cases', to: '/cases' }] : [{ label: 'Cases', to: '/cases' }, { label: record.caseNumber }]"
    show-back
    back-fallback="/cases"
  >
    <template #actions>
      <template v-if="record !== null">
        <RouterLink
          v-if="record.caseType === 'Membership' && can('content.view')"
          class="button"
          :to="`/cases/${record.id}/membership`"
        >
          Membership application
        </RouterLink>
        <RouterLink
          v-if="record.caseType === 'Membership' && can('membership.review')"
          class="button"
          :to="`/membership/review/${record.id}`"
        >
          Review
        </RouterLink>
        <RouterLink
          v-if="canStartNewBusiness"
          class="button"
          :to="{ name: 'case-new-business', params: { id: record.id } }"
        >
          Start New Business
        </RouterLink>
        <button
          v-if="canEdit"
          type="button"
          class="button"
          @click="open('edit')"
        >
          Edit case
        </button>
        <button
          v-if="canStart"
          type="button"
          class="button"
          :disabled="busy"
          @click="open('start')"
        >
          Start case
        </button>
        <button
          v-if="canComplete"
          type="button"
          class="button"
          @click="open('complete')"
        >
          Complete case
        </button>
        <button
          v-if="canCloseAsNtu"
          type="button"
          class="button"
          @click="open('ntu')"
        >
          Close as NTU
        </button>
        <button
          v-if="canCancel"
          type="button"
          class="button"
          @click="open('cancel')"
        >
          Cancel case
        </button>
        <button
          v-if="canReopen"
          type="button"
          class="button"
          @click="open('reopen')"
        >
          Reopen case
        </button>
        <button
          v-if="canReassign"
          type="button"
          class="button button--primary"
          @click="open('reassign')"
        >
          Reassign
        </button>
      </template>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="notFound ? 'Case not found' : query.error.value?.title"
      :correlation-id="notFound ? undefined : (query.error.value?.correlationId ?? undefined)"
      empty-message="Case not found"
      :placeholder="{ shape: 'record', sections: 2, fields: 8 }"
      @retry="query.reload"
    >
      <div
        v-if="record !== null"
        class="stack"
      >
        <RecordChangedNotice
          v-if="versionCheck.notice.value !== null"
          :text="versionCheck.notice.value"
          @show="showChanges"
        />
        <ToastMessage
          v-if="notice !== null"
          :tone="notice.tone"
          @dismiss="notice = null"
        >
          {{ notice.text }}
          <button
            v-if="notice.stale"
            type="button"
            class="button"
            @click="reloadLatest"
          >
            Reload latest details
          </button>
        </ToastMessage>

        <p class="summary">
          <StatusPill
            :status="record.caseType"
            :label="typeLabel(record.caseType)"
            tone="info"
          />
          <StatusPill
            :status="record.status"
            :label="statusText(record)"
            :tone="STATUS_TONES[record.status] ?? 'neutral'"
          />
          <StatusPill
            v-if="record.closedAsNtu"
            status="NTU"
            label="NTU"
            tone="danger"
            title="Not Taken Up: the policy was not taken up"
            data-testid="case-ntu-tag"
          />
          <StatusPill
            :status="record.priority"
            :label="`${record.priority} priority`"
            :tone="priorityTone(record.priority)"
          />
          <span>Assigned to {{ holder }}</span>
          <span>Created {{ formatDateTime(record.createdAt) }} by {{ record.createdByName ?? users.nameOf(record.createdByUserId) }}</span>
          <span
            v-if="record.initiatedByName !== null"
            data-testid="case-initiator"
          >Initiated by {{ record.initiatedByName }}</span>
          <span v-if="record.branchName !== null">Branch {{ record.branchName }}</span>
        </p>

        <div class="layout">
          <div class="layout__main stack">
            <div
              role="tablist"
              aria-label="Case sections"
              class="tabs"
            >
              <button
                v-for="(tab, index) in tabs"
                :id="`case-tab-${tab.key}`"
                :key="tab.key"
                type="button"
                role="tab"
                class="tabs__tab"
                :aria-selected="activeTab === tab.key"
                :aria-controls="`case-panel-${tab.key}`"
                :tabindex="activeTab === tab.key ? 0 : -1"
                @click="selectTab(tab.key)"
                @keydown="onTabKeydown($event, index)"
              >
                {{ tab.label }}
                <span
                  v-if="countOf(tab.key) !== null"
                  class="tabs__count"
                ><span class="sr-only">(</span>{{ countOf(tab.key) }}<span class="sr-only">)</span></span>
              </button>
            </div>
            <div
              :id="`case-panel-${activeTab}`"
              role="tabpanel"
              :aria-labelledby="`case-tab-${activeTab}`"
              class="panel"
            >
              <CaseTasksPanel
                v-if="activeTab === 'tasks'"
                :case-id="record.id"
                :case-number="record.caseNumber"
                :refresh="record.version"
                :case-completed="closed"
                :case-assignee-user-id="record.assigneeUserId"
                :today="today"
                @changed="onTasksChanged"
                @loaded="(loaded) => { tasks = loaded; tasksLoaded = true }"
              />
              <CaseCommentsPanel
                v-else-if="activeTab === 'comments'"
                :case-id="record.id"
                :user-name="users.nameOf"
                :cancelled="cancelled"
                @changed="loadTabCounts"
              />
              <CaseHistoryPanel
                v-else-if="activeTab === 'history'"
                :case-id="record.id"
                :refresh="record.version"
              />
              <ApplicationPanel
                v-else-if="activeTab === 'application' && (record.caseType === 'NewBusiness' || record.caseType === 'Increase')"
                :case-id="record.id"
                @close-as-ntu="onApplicationNtu"
              />
              <CaseDocumentsPanel
                v-else
                :case-id="record.id"
                :user-name="users.nameOf"
                :cancelled="cancelled"
                :case-on-legal-hold="record.onLegalHold"
                @changed="loadTabCounts"
                @case-hold-changed="onCaseHoldChanged"
              />
            </div>
          </div>

          <aside
            class="card info"
            aria-labelledby="case-info-title"
          >
            <h2 id="case-info-title">
              Case information
            </h2>
            <dl class="info__list">
              <div>
                <dt>Policy ID</dt>
                <dd>
                  <RouterLink
                    v-if="record.policyId !== null && session.hasAnyPermission('content.view')"
                    :to="{ name: 'policy', params: { id: record.policyId } }"
                  >
                    {{ dash(record.policyIdText) }}
                  </RouterLink>
                  <template v-else>
                    {{ dash(record.policyIdText) }}
                  </template>
                </dd>
              </div>
              <div>
                <dt>Policy number</dt>
                <dd>{{ dash(record.policyNumber) }}</dd>
              </div>
              <div>
                <dt>Client</dt>
                <dd>{{ dash(record.clientName) }}</dd>
              </div>
              <div>
                <dt>Provider</dt>
                <dd>{{ lookups.nameOf('providers', record.productProviderId) ?? '–' }}</dd>
              </div>
              <div v-if="record.productId !== null">
                <dt>Product type</dt>
                <dd>{{ lookups.nameOf('products', record.productId) ?? '–' }}</dd>
              </div>
              <div>
                <dt>Broker</dt>
                <dd>
                  <RouterLink
                    v-if="record.brokerId !== null && session.hasAnyPermission('content.view')"
                    :to="{ name: 'broker', params: { id: record.brokerId } }"
                  >
                    {{ dash(record.brokerName) }}
                  </RouterLink>
                  <template v-else>
                    {{ dash(record.brokerName) }}
                  </template>
                </dd>
              </div>
              <div v-if="(record.quoteCaseId ?? null) !== null">
                <dt>Started from quote</dt>
                <dd>
                  <RouterLink
                    v-if="(record.quoteCaseNumber ?? null) !== null"
                    :to="{ name: 'case', params: { id: record.quoteCaseId } }"
                  >
                    {{ record.quoteCaseNumber }}
                  </RouterLink>
                  <template v-else>
                    –
                  </template>
                </dd>
              </div>
              <div v-if="isQuoteForNewBusiness">
                <dt>New Business case</dt>
                <dd>
                  <RouterLink
                    v-if="(record.newBusinessCaseId ?? null) !== null"
                    :to="{ name: 'case', params: { id: record.newBusinessCaseId } }"
                  >
                    {{ record.newBusinessCaseNumber }}
                  </RouterLink>
                  <template v-else>
                    –
                  </template>
                </dd>
              </div>
              <div>
                <dt>Branch</dt>
                <dd>{{ dash(record.branchName) }}</dd>
              </div>
              <div>
                <dt>Broker Consultant</dt>
                <dd>{{ dash(record.brokerConsultantName) }}</dd>
              </div>
              <div>
                <dt>Initiated by</dt>
                <dd>{{ dash(record.initiatedByName) }}</dd>
              </div>
              <div>
                <dt>Marketing Assistant</dt>
                <dd>{{ dash(record.marketingAssistantName) }}</dd>
              </div>
              <div>
                <dt>Assignee</dt>
                <dd>{{ record.assigneeUserId === null ? '–' : holder }}</dd>
              </div>
              <div>
                <dt>Priority</dt>
                <dd>{{ record.priority }}</dd>
              </div>
              <div v-if="record.servicingTypeName !== null">
                <dt>Servicing type</dt>
                <dd>{{ record.servicingTypeName }}</dd>
              </div>
              <div v-if="record.membershipOutcome !== null">
                <dt>Membership outcome</dt>
                <dd>{{ record.membershipOutcome }}</dd>
              </div>
              <div v-if="record.legacyHolder !== null">
                <dt>Legacy holder</dt>
                <dd>{{ record.legacyHolder }}</dd>
              </div>
              <div v-if="record.membershipNumber !== null">
                <dt>Membership number</dt>
                <dd>
                  {{ record.membershipNumber }}
                  <CopyValueButton
                    :value="record.membershipNumber"
                    label="Copy membership number"
                  />
                </dd>
              </div>
              <div v-if="record.caseSlaBusinessDays !== null">
                <dt>Case SLA</dt>
                <dd>{{ caseSlaText(record) }}</dd>
              </div>
              <div v-if="record.caseSlaBusinessDays !== null">
                <dt>Case due date</dt>
                <dd>{{ caseDueText(record) }}</dd>
              </div>
              <div
                v-if="record.status === 'Cancelled' && record.cancellationReason !== null"
                class="info__wide"
              >
                <dt>Cancellation</dt>
                <dd>
                  {{ record.cancellationReason }}
                  <template v-if="record.cancelledAt !== null">
                    ({{ formatDateTime(record.cancelledAt) }}, {{ record.cancelledByName ?? users.nameOf(record.cancelledByUserId) }})
                  </template>
                </dd>
              </div>
              <div
                v-if="record.closedAsNtu && record.ntuReasonCategory !== null"
                class="info__wide"
              >
                <dt>NTU reason</dt>
                <dd>{{ ntuReasonText }}</dd>
              </div>
              <div>
                <dt>Created</dt>
                <dd>{{ formatDateTime(record.createdAt) }}</dd>
              </div>
              <div class="info__wide">
                <dt>Due summary</dt>
                <dd>{{ dueSummary }}</dd>
              </div>
              <div>
                <dt>Last updated</dt>
                <dd>{{ formatDateTime(record.lastUpdatedAt) }}</dd>
              </div>
              <div v-if="record.completedAt !== null">
                <dt>Completed</dt>
                <dd>{{ formatDateTime(record.completedAt) }}</dd>
              </div>
            </dl>
            <p
              v-if="record.description !== null && record.description !== ''"
              class="info__description"
            >
              {{ record.description }}
            </p>
          </aside>
        </div>
      </div>
    </ViewState>

    <CaseCompleteDialog
      v-if="dialog === 'complete' && record?.caseType === 'Servicing'"
      :policy-id="record.policyId"
      :policy-number="record.policyNumber"
      :client-name="record.clientName"
      :busy="busy"
      :error-message="dialogError"
      @confirm="confirmComplete"
      @cancel="dialog = null"
    />
    <ConfirmDialog
      v-else-if="dialog === 'complete'"
      title="Complete case"
      message="Complete this case? A New Business or Increase case also accepts its policy."
      confirm-label="Complete case"
      :busy="busy"
      :error-message="dialogError"
      @confirm="confirmComplete()"
      @cancel="dialog = null"
    />
    <ConfirmDialog
      v-if="dialog === 'start' && record !== null"
      title="Start case"
      :message="startMessage"
      confirm-label="Start case"
      :busy="busy"
      :error-message="dialogError"
      @confirm="start"
      @cancel="dialog = null"
    >
      <dl
        class="dialog-facts"
        data-testid="case-start-facts"
      >
        <div v-if="record.servicingTypeName !== null">
          <dt>Servicing type</dt>
          <dd>{{ record.servicingTypeName }}</dd>
        </div>
        <div>
          <dt>Current status</dt>
          <dd>{{ statusLabel(record.status) }}</dd>
        </div>
        <div v-if="record.caseSlaBusinessDays !== null">
          <dt>Case SLA</dt>
          <dd>{{ caseSlaText(record) }}</dd>
        </div>
      </dl>
      <p v-if="startDueText !== null">
        {{ startDueText }}
      </p>
      <p>The start is recorded in the audit trail.</p>
    </ConfirmDialog>
    <ConfirmDialog
      v-if="dialog === 'override'"
      title="Complete over open tasks"
      :message="overrideMessage"
      :confirm-label="overrideConfirmLabel"
      require-reason
      reason-label="Reason for the override"
      danger
      :busy="busy"
      :error-message="dialogError"
      @confirm="confirmOverride"
      @cancel="dialog = null"
    >
      <ul
        v-if="overrideOpenTasks.length > 0"
        class="dialog-tasks"
        data-testid="override-open-tasks"
      >
        <li
          v-for="task in overrideOpenTasks"
          :key="task.id"
        >
          <span>{{ task.title }}</span>
          <StatusPill
            :status="task.status"
            :label="taskStatusLabel(task.status)"
          />
        </li>
      </ul>
    </ConfirmDialog>
    <CaseNtuDialog
      v-if="dialog === 'ntu'"
      :sets-policy="record?.caseType === 'NewBusiness'"
      :busy="busy"
      :error-message="dialogError"
      @confirm="confirmNtu"
      @cancel="dialog = null"
    />
    <ConfirmDialog
      v-if="dialog === 'cancel'"
      title="Cancel case"
      message="Cancel this case (case abandoned)? Its open tasks are cancelled with the same reason, the policy status is unchanged, and only an Operational Manager can reopen it."
      confirm-label="Cancel case"
      require-reason
      reason-label="Reason for cancelling"
      danger
      :busy="busy"
      :error-message="dialogError"
      @confirm="confirmCancel"
      @cancel="dialog = null"
    />
    <ConfirmDialog
      v-if="dialog === 'reopen'"
      title="Reopen case"
      message="The case returns to In Progress. The policy status is unchanged, and cancelled tasks stay cancelled."
      confirm-label="Reopen case"
      require-reason
      reason-label="Reason for reopening"
      :busy="busy"
      :error-message="dialogError"
      @confirm="confirmReopen"
      @cancel="dialog = null"
    />
    <CaseEditDialog
      v-if="dialog === 'edit' && record !== null"
      :case-number="record.caseNumber"
      :title="record.title"
      :description="record.description"
      :priority="asPriority(record.priority)"
      :busy="busy"
      :error-message="dialogError"
      :field-errors="dialogFieldErrors"
      :stale="dialogStale"
      @reload="reloadForEdit"
      @confirm="confirmEdit"
      @cancel="dialog = null"
    />
    <CaseReassignDialog
      v-if="dialog === 'reassign' && record !== null"
      :case-id="record.id"
      :busy="busy"
      :error-message="dialogError"
      @confirm="confirmReassign"
      @cancel="dialog = null"
    />
  </div>
</template>

<style scoped>
.dialog-facts {
  display: grid;
  gap: 0.5rem;
  margin: 0;
}

.dialog-facts div {
  display: flex;
  gap: 0.75rem;
}

.dialog-facts dt {
  color: var(--text-secondary);
  min-width: 9rem;
}

.dialog-facts dd {
  margin: 0;
}

.dialog-tasks {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.dialog-tasks li {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  align-items: center;
}

.summary {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.75rem;
  align-items: center;
  margin: 0;
  color: var(--text-secondary);
}

.layout {
  display: grid;
  gap: 1.5rem;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
}

@media (min-width: 64rem) {
  .layout {
    grid-template-columns: minmax(0, 1fr) 22rem;
  }
}

.layout__main {
  min-width: 0;
}

.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  border-bottom: 1px solid var(--border-default);
}

.tabs__tab {
  padding: 0.5rem 1rem;
  border: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font-weight: 600;
  cursor: pointer;
}

.tabs__count {
  margin-left: 0.375rem;
  padding: 0 0.375rem;
  border-radius: var(--radius-pill);
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.75rem;
}

.tabs__tab[aria-selected='true'] {
  border-bottom-color: var(--accent-primary);
  color: var(--accent-text);
}

.info h2 {
  margin: 0;
}

.info__list {
  display: grid;
  gap: 0.75rem 1rem;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin: 0;
}

.info__list dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 600;
}

.info__wide {
  grid-column: 1 / -1;
}

.info__list dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.info__description {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>

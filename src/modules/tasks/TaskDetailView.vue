<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import FormField from '../../components/FormField.vue'
import PageHeader from '../../components/PageHeader.vue'
import RecordChangedNotice from '../../components/RecordChangedNotice.vue'
import StatusPill, { type StatusTone } from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { useRecordVersionCheck } from '../../composables/useRecordVersionCheck'
import { useKeysetList } from '../../composables/useKeysetList'
import { useSessionStore } from '../../stores/session'
import { formatDateTime, formatDay, formatInstantDay, todayInTenantZone } from '../admin/format'
import { useLookupOptions } from '../admin/masterdata/useLookupOptions'
import CaseDocumentsCheckDialog from '../cases/CaseDocumentsCheckDialog.vue'
import { completeTask, getCase, isOpenTask, priorityTone, refusalMessage, STALE_VERSION, startTask, taskStatusLabel, type TaskView } from '../cases/caseDetailApi'
import { typeLabel } from '../cases/casesApi'
import DocumentUploadDialog from '../documents/DocumentUploadDialog.vue'
import { listCaseDocuments, openFailure, readDocumentContent, scanLabel, type DocumentView } from '../documents/documentsApi'
import { openInNewTab } from '../documents/openFile'
import BulkReassignDialog, { type BulkReassignChoice } from './BulkReassignDialog.vue'
import TaskDueDateOverrideDialog from './TaskDueDateOverrideDialog.vue'
import TaskSlaHistoryDialog from './TaskSlaHistoryDialog.vue'
import {
  addTaskComment,
  bulkReassignTasks,
  failureText,
  getTask,
  listTaskComments,
  listTaskHistory,
  overrideTaskDueDate,
  restartTaskSla,
  slaRefusalMessage,
  type TaskCommentView,
} from './tasksApi'

/**
 * Task detail (E05 section 7, E05-R16; frames 13 and 13b): the task's fields with its case and policy, the SLA panel
 * (SLA in business days, due date, original due date and reason after an override) with Override due date
 * (`task.duedate.override`, E05-R13), Restart SLA (`task.sla.restart`, E05-R14) and the SLA history, the comments
 * (newest first, never edited; added with `task.execute`), and the documents on the case with Upload document
 * (`document.upload`). Start and Complete need `task.execute`; the documents check (E07-R05) is completed through its
 * Yes or No question. Reassign needs `task.manage`, or the case's assignee with `task.execute` (OI-37). Buttons show only with the permission; the API decides every request
 * again.
 */
const route = useRoute()
const session = useSessionStore()
const taskId = typeof route.params['id'] === 'string' ? route.params['id'] : ''

/** The task and its case; a case outside the caller's scope reads as null and the task still shows. */
const detail = useApiQuery(async (signal) => {
  const value = await getTask(taskId, signal)
  const parent = await getCase(value.caseId, signal).catch(() => null)
  return { task: value, theCase: parent }
})
const caseId = computed(() => detail.data.value?.task.caseId ?? '')
const documents = useApiQuery(
  (signal) => (caseId.value === '' ? Promise.resolve({ items: [], nextCursor: null }) : listCaseDocuments(caseId.value, null, signal)),
  { refusal: 'inline', watch: [caseId], isEmpty: (page) => page.items.length === 0 },
)
const comments = useKeysetList<TaskCommentView>((cursor, signal) => listTaskComments(taskId, cursor, signal), [], { refusal: 'inline' })
const lookups = useLookupOptions(() => ['providers'])

const current = computed(() => detail.data.value?.task ?? null)

// ADR-0065 (IFALink-qe04): the task is read again every minute while the tab is visible. The version on screen stays until
// "Show changes" is chosen, so an action still sends it and nothing typed is lost.
const versionCheck = useRecordVersionCheck<TaskView>({
  id: () => taskId,
  shown: () => current.value,
  read: (signal) => getTask(taskId, signal),
  readHistory: async (signal) => (await listTaskHistory(taskId, null, signal)).items,
  onRefused: (error) => {
    detail.error.value = error
    detail.data.value = null
  },
})

function showChanges(): void {
  void detail.reload()
}
const theCase = computed(() => detail.data.value?.theCase ?? null)
const open = computed(() => current.value !== null && isOpenTask(current.value))

const canExecute = computed(() => session.hasAnyPermission('task.execute'))
const canManage = computed(() => session.hasAnyPermission('task.manage'))
// Reassign is offered to a holder of `task.manage`, and to the case's assignee, who may move its tasks (OI-37); the case read with the
// task says who that is. The API decides every move again, and the candidates it lists are the ones the move accepts.
const isCaseAssignee = computed(() => session.me !== null && theCase.value?.assigneeUserId === session.me.userId)
const canReassign = computed(() => canManage.value || (canExecute.value && isCaseAssignee.value))
const canUpload = computed(() => session.hasAnyPermission('document.upload'))
/** E05-R18: the case's due date, or why there is none yet, as the case detail shows it. */
const caseDueText = computed(() => {
  const value = theCase.value
  if (value === null || (value.caseDueDate ?? null) === null) {
    return value?.status === 'NotYetStarted' ? 'Starts when the case goes In Progress' : '–'
  }
  const due = formatDay(value.caseDueDate as string)
  return value.isCaseSlaBreached ? `${due} (SLA breached)` : due
})
const hasSla = computed(() => current.value?.status === 'InProgress' && current.value.slaBusinessDays !== null)
const canOverride = computed(() => hasSla.value && session.hasAnyPermission('task.duedate.override'))
const canRestart = computed(() => hasSla.value && session.hasAnyPermission('task.sla.restart'))

const STATUS_TONES: Readonly<Record<string, StatusTone>> = { NotYetStarted: 'neutral', InProgress: 'info', Completed: 'success', Cancelled: 'danger' }

/** Today on the business calendar's time zone, as `yyyy-MM-dd`, to say whether the due date is today or past. */
const today = todayInTenantZone()

/** The headline of the SLA panel and its tone. */
const dueState = computed<{ label: string; tone: 'danger' | 'warning' | 'info' | 'neutral' }>(() => {
  const value = current.value
  if (value === null) {
    return { label: '', tone: 'neutral' }
  }
  if (value.isSlaBreached) {
    return { label: 'SLA breached', tone: 'danger' }
  }
  if (!isOpenTask(value)) {
    return { label: taskStatusLabel(value.status), tone: 'neutral' }
  }
  if (value.slaBusinessDays === null) {
    return { label: 'No SLA', tone: 'neutral' }
  }
  if (value.dueDate === null) {
    return { label: 'SLA starts when the task is started', tone: 'neutral' }
  }
  if (value.dueDate < today) {
    return { label: 'Overdue', tone: 'danger' }
  }
  return value.dueDate === today ? { label: 'Due today', tone: 'warning' } : { label: `Due ${formatDay(value.dueDate)}`, tone: 'info' }
})

function slaText(days: number | null): string {
  return days === null ? 'No SLA' : `${String(days)} business ${days === 1 ? 'day' : 'days'}`
}

const holder = computed(() => {
  const value = current.value
  if (value === null) {
    return ''
  }
  if (value.assigneeUserId !== null) {
    return value.assigneeUserId === session.me?.userId ? 'You' : (value.holderName ?? 'Another user')
  }
  // BRS v1.7: a task recorded in a queue before then has no holder until it is reassigned.
  return 'Not assigned'
})

const caseLabel = computed(() => {
  const value = theCase.value
  if (value === null) {
    return ''
  }
  return [value.caseNumber, typeLabel(value.caseType), value.clientName].filter((part) => part !== null && part !== '').join(' · ')
})

const policyLabel = computed(() => {
  const value = theCase.value
  if (value === null || value.policyId === null) {
    return null
  }
  const id = value.policyIdText === null ? '' : `policy ID ${value.policyIdText}`
  return value.policyNumber === null ? id : `${value.policyNumber}${id === '' ? '' : ` (${id})`}`
})

const breadcrumb = computed(() => [
  { label: 'Tasks', to: '/tasks' },
  ...(theCase.value === null || current.value === null ? [] : [{ label: theCase.value.caseNumber, to: `/cases/${current.value.caseId}` }]),
  { label: current.value?.taskNumber ?? 'Task' },
])

// ---- actions

const busy = ref(false)
const notice = ref<{ text: string; stale: boolean } | null>(null)
const checking = ref(false)
const checkError = ref<string | undefined>(undefined)
const reassigning = ref(false)
const reassignError = ref<string | undefined>(undefined)
const overriding = ref(false)
const restarting = ref(false)
const slaHistory = ref(false)
const slaError = ref<string | undefined>(undefined)
const dueDateErrors = ref<string[]>([])
const uploading = ref(false)

async function run(action: (value: TaskView) => Promise<unknown>): Promise<boolean> {
  const value = current.value
  if (value === null) {
    return false
  }
  busy.value = true
  notice.value = null
  try {
    await action(value)
    await detail.reload()
    return true
  } catch (caught) {
    const error = asApiError(caught)
    notice.value = { text: refusalMessage(error), stale: error.status === 409 && error.code === STALE_VERSION }
    return false
  } finally {
    busy.value = false
  }
}

function start(): void {
  void run((value) => startTask(value.id, value.version))
}

function complete(): void {
  if (current.value?.isDocumentsCheck === true) {
    checkError.value = undefined
    checking.value = true
    return
  }
  void completeAndComment()
}

/** Completes the task, then posts the comment typed in the box, if any: the two are separate requests. */
async function completeAndComment(): Promise<void> {
  if (await run((value) => completeTask(value.id, value.version))) {
    await postCommentAfterCompletion()
  }
}

async function confirmCheck(documentsComplete: boolean): Promise<void> {
  const value = current.value
  if (value === null) {
    return
  }
  checkError.value = undefined
  busy.value = true
  try {
    await completeTask(value.id, value.version, documentsComplete)
    checking.value = false
    await detail.reload()
    await postCommentAfterCompletion()
  } catch (caught) {
    const error = asApiError(caught)
    if (error.status === 409 && error.code === STALE_VERSION) {
      checking.value = false
      notice.value = { text: refusalMessage(error), stale: true }
    } else {
      checkError.value = refusalMessage(error)
    }
  } finally {
    busy.value = false
  }
}

async function confirmReassign(choice: BulkReassignChoice): Promise<void> {
  const value = current.value
  if (value === null) {
    return
  }
  reassignError.value = undefined
  busy.value = true
  try {
    const result = await bulkReassignTasks({ tasks: [{ id: value.id, version: value.version }], ...choice })
    const failure = result.failed[0]
    if (failure === undefined) {
      reassigning.value = false
      await detail.reload()
    } else {
      reassignError.value = failureText(failure)
    }
  } catch (caught) {
    reassignError.value = refusalMessage(asApiError(caught))
  } finally {
    busy.value = false
  }
}

function openSla(kind: 'override' | 'restart'): void {
  slaError.value = undefined
  dueDateErrors.value = []
  overriding.value = kind === 'override'
  restarting.value = kind === 'restart'
}

/** Runs a due-date override or SLA restart; a refusal stays in the dialog, a stale version closes it with a reload offer. */
async function runSla(action: (value: TaskView) => Promise<unknown>): Promise<void> {
  const value = current.value
  if (value === null) {
    return
  }
  slaError.value = undefined
  dueDateErrors.value = []
  busy.value = true
  try {
    await action(value)
    overriding.value = false
    restarting.value = false
    await detail.reload()
  } catch (caught) {
    const error = asApiError(caught)
    if (error.status === 409 && error.code === STALE_VERSION) {
      overriding.value = false
      restarting.value = false
      notice.value = { text: refusalMessage(error), stale: true }
    } else {
      dueDateErrors.value = error.fieldErrors.dueDate ?? []
      const others = Object.entries(error.fieldErrors)
        .filter(([key]) => key !== 'dueDate')
        .flatMap(([, messages]) => messages)
      slaError.value = error.status === 400 && others.length > 0 ? others.join(' ') : error.status === 400 && dueDateErrors.value.length > 0 ? 'Check the due date and try again.' : slaRefusalMessage(error)
    }
  } finally {
    busy.value = false
  }
}

function confirmOverride(dueDate: string, reason: string): void {
  void runSla((value) => overrideTaskDueDate(value.id, value.version, dueDate, reason))
}

function confirmRestart(reason: string | undefined): void {
  void runSla((value) => restartTaskSla(value.id, value.version, reason ?? ''))
}

function reloadLatest(): void {
  notice.value = null
  void detail.reload()
}

async function uploaded(): Promise<void> {
  uploading.value = false
  await documents.reload()
}

// ---- comments

const commentText = ref('')
useUnsavedChanges(() => canExecute.value && commentText.value.trim() !== '')
const savingComment = ref(false)
const commentFailure = ref<string | null>(null)
const commentErrors = ref<string[]>([])

/**
 * Posts the comment in the box. When it follows a completion that has already succeeded, a refusal says so plainly: the
 * task is complete, the comment is not saved, and it stays in the box to be sent again with Add comment.
 */
async function addComment(afterCompletion = false): Promise<void> {
  const value = commentText.value.trim()
  if (value === '' || savingComment.value) {
    return
  }
  savingComment.value = true
  commentFailure.value = null
  commentErrors.value = []
  try {
    await addTaskComment(taskId, value)
    commentText.value = ''
    await comments.reload()
  } catch (caught) {
    const error = asApiError(caught)
    commentErrors.value = error.fieldErrors['commentText'] ?? []
    const reason = commentErrors.value.length === 0 ? refusalMessage(error) : commentErrors.value.join(' ')
    if (afterCompletion) {
      commentFailure.value = `The task was completed, but your comment was not saved. ${reason} It is still in the box: choose Add comment to try again.`
    } else {
      commentFailure.value = commentErrors.value.length === 0 ? reason : null
    }
  } finally {
    savingComment.value = false
  }
}

async function postCommentAfterCompletion(): Promise<void> {
  await addComment(true)
}

function commentAuthor(comment: TaskCommentView): string {
  return comment.createdByUserId === session.me?.userId ? 'You' : (comment.createdByName ?? 'A former user')
}

const SCAN_TONES: Readonly<Record<string, StatusTone>> = { Clean: 'success', Pending: 'warning', Infected: 'danger' }

// UX-06: the evidence is opened from the task itself, in a new tab, so the review in progress here is kept.
const openingDocumentId = ref<string | null>(null)
const documentOpenError = ref<string | null>(null)

async function openTaskDocument(document: DocumentView): Promise<void> {
  if (openingDocumentId.value !== null) {
    return
  }
  openingDocumentId.value = document.id
  documentOpenError.value = null
  try {
    await openInNewTab(() => readDocumentContent(document.id), document.fileName)
  } catch (caught) {
    documentOpenError.value = openFailure(asApiError(caught))
    void documents.reload()
  } finally {
    openingDocumentId.value = null
  }
}

function documentMeta(document: DocumentView): string {
  return `${document.documentTypeName} · ${formatInstantDay(document.uploadedAt)} · v${String(document.currentVersion)}`
}
</script>

<template>
  <PageHeader
    :title="current?.title ?? 'Task'"
    :breadcrumb="breadcrumb"
    show-back
    back-fallback="/tasks"
  >
    <template
      v-if="current !== null && open"
      #actions
    >
      <button
        v-if="canReassign"
        type="button"
        class="button task-detail__quiet"
        :disabled="busy"
        @click="reassigning = true; reassignError = undefined"
      >
        Reassign
      </button>
      <button
        v-if="canExecute && current.status === 'NotYetStarted'"
        type="button"
        class="button button--primary"
        :disabled="busy"
        @click="start"
      >
        Start task
      </button>
      <button
        v-if="canExecute && current.status === 'InProgress'"
        type="button"
        class="button button--primary"
        :disabled="busy"
        @click="complete"
      >
        Complete task
      </button>
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="detail.state.value"
      :error-message="detail.error.value?.status === 404 ? 'Task not found. It may be outside your scope.' : detail.error.value?.title"
      :correlation-id="detail.error.value?.correlationId ?? undefined"
      :placeholder="{ shape: 'record', sections: 2, fields: 6 }"
      @retry="detail.reload()"
    >
      <div
        v-if="current !== null"
        class="stack"
      >
        <RecordChangedNotice
          v-if="versionCheck.notice.value !== null"
          :text="versionCheck.notice.value"
          @show="showChanges"
        />
        <ToastMessage
          v-if="notice !== null"
          tone="danger"
          @dismiss="notice = null"
        >
          {{ notice.text }}
          <button
            v-if="notice.stale"
            type="button"
            class="button"
            @click="reloadLatest"
          >
            Reload the task
          </button>
        </ToastMessage>
        <div class="task-detail">
          <div class="stack">
            <section
              class="card"
              aria-labelledby="task-detail-fields"
            >
              <div class="task-detail__title-row">
                <h2 id="task-detail-fields">
                  Task
                </h2>
                <StatusPill
                  :status="current.status"
                  :label="taskStatusLabel(current.status)"
                  :tone="STATUS_TONES[current.status] ?? 'neutral'"
                />
                <StatusPill
                  v-if="current.isDocumentsCheck"
                  status="Documents check"
                  tone="neutral"
                />
                <StatusPill
                  v-if="current.isMandatory"
                  status="Mandatory"
                  tone="neutral"
                />
              </div>
              <p
                v-if="current.description !== null && current.description !== ''"
                class="task-detail__muted"
              >
                {{ current.description }}
              </p>
              <dl class="task-detail__fields">
                <div>
                  <dt>Task number</dt>
                  <dd>{{ current.taskNumber }}</dd>
                </div>
                <div>
                  <dt>Case</dt>
                  <dd>
                    <RouterLink :to="{ name: 'case', params: { id: current.caseId } }">
                      {{ caseLabel || 'Open the case' }}
                    </RouterLink>
                  </dd>
                </div>
                <div v-if="theCase !== null && theCase.policyId !== null">
                  <dt>Policy</dt>
                  <dd>
                    <RouterLink :to="`/policies/${theCase.policyId}`">
                      {{ policyLabel }}
                    </RouterLink>
                  </dd>
                </div>
                <div v-if="theCase?.servicingTypeName">
                  <dt>Servicing type</dt>
                  <dd>{{ theCase.servicingTypeName }}</dd>
                </div>
                <div v-if="theCase !== null && theCase.productProviderId !== null">
                  <dt>Provider</dt>
                  <dd>{{ lookups.nameOf('providers', theCase.productProviderId) ?? '–' }}</dd>
                </div>
                <div>
                  <dt>Assignee</dt>
                  <dd>{{ holder }}</dd>
                </div>
                <div>
                  <dt>Priority</dt>
                  <dd>
                    <StatusPill
                      :status="current.priority"
                      :tone="priorityTone(current.priority)"
                    />
                  </dd>
                </div>
                <div v-if="current.legacyHolder !== null">
                  <dt>Legacy holder</dt>
                  <dd>{{ current.legacyHolder }}</dd>
                </div>
                <div v-if="current.documentsComplete !== null">
                  <dt>Documents complete</dt>
                  <dd>{{ current.documentsComplete ? 'Yes' : 'No' }}</dd>
                </div>
                <div v-if="current.startedAt !== null">
                  <dt>Started</dt>
                  <dd>{{ formatDateTime(current.startedAt) }}</dd>
                </div>
                <div v-if="current.completedAt !== null">
                  <dt>Completed</dt>
                  <dd>{{ formatDateTime(current.completedAt) }}</dd>
                </div>
                <div v-if="current.cancelledAt !== null">
                  <dt>Cancelled</dt>
                  <dd>
                    {{ formatDateTime(current.cancelledAt) }}<template v-if="current.cancellationReason !== null">
                      : {{ current.cancellationReason }}
                    </template>
                  </dd>
                </div>
              </dl>
            </section>
            <section
              class="card"
              aria-labelledby="task-detail-comments"
            >
              <h2 id="task-detail-comments">
                Comments
              </h2>
              <form
                v-if="canExecute"
                class="stack task-detail__comment-form"
                @submit.prevent="addComment()"
              >
                <FormField
                  v-slot="{ id, describedby, invalid }"
                  label="Add a comment"
                  :errors="commentErrors"
                >
                  <textarea
                    :id="id"
                    v-model="commentText"
                    class="form-control"
                    rows="2"
                    maxlength="2000"
                    placeholder="Write a comment on this task"
                    :aria-describedby="describedby"
                    :aria-invalid="invalid ? 'true' : undefined"
                  />
                </FormField>
                <ToastMessage
                  v-if="commentFailure !== null"
                  tone="danger"
                  @dismiss="commentFailure = null"
                >
                  {{ commentFailure }}
                </ToastMessage>
                <p
                  v-if="current.status === 'InProgress'"
                  class="task-detail__small"
                >
                  A comment left in this box when you choose Complete task is added once the task is complete.
                </p>
                <div>
                  <button
                    type="submit"
                    class="button"
                    :disabled="savingComment || commentText.trim() === ''"
                  >
                    Add comment
                  </button>
                </div>
              </form>
              <ViewState
                :state="comments.state.value"
                :error-message="comments.error.value?.title"
                :error-status="comments.error.value?.status"
                :correlation-id="comments.error.value?.correlationId ?? undefined"
                empty-message="There are no comments on this task yet."
                @retry="comments.reload"
              >
                <ul class="task-detail__comments">
                  <li
                    v-for="comment in comments.items.value"
                    :key="comment.id"
                  >
                    <p class="task-detail__comment-meta">
                      <strong>{{ commentAuthor(comment) }}</strong>
                      <time :datetime="comment.createdAt">{{ formatDateTime(comment.createdAt) }}</time>
                    </p>
                    <p class="task-detail__comment-text">
                      {{ comment.commentText }}
                    </p>
                  </li>
                </ul>
                <button
                  v-if="comments.hasMore.value"
                  type="button"
                  class="button"
                  :disabled="comments.loadingMore.value"
                  @click="comments.loadMore"
                >
                  {{ comments.loadingMore.value ? 'Loading' : 'Load more' }}
                </button>
              </ViewState>
            </section>
          </div>
          <div class="stack">
            <section
              class="card"
              aria-labelledby="task-detail-sla"
            >
              <h2 id="task-detail-sla">
                SLA
              </h2>
              <div :class="['task-detail__due', `task-detail__due--${dueState.tone}`]">
                <p class="task-detail__due-label">
                  {{ dueState.label }}
                </p>
                <p
                  v-if="current.dueDate !== null"
                  class="task-detail__due-note"
                >
                  {{ formatDay(current.dueDate) }} · on the business calendar
                </p>
              </div>
              <dl class="task-detail__fields">
                <div>
                  <dt>SLA</dt>
                  <dd>{{ slaText(current.slaBusinessDays) }}</dd>
                </div>
                <div>
                  <dt>Due date</dt>
                  <dd>{{ current.dueDate === null ? 'Not set' : formatDay(current.dueDate) }}</dd>
                </div>
                <div v-if="current.originalDueDate !== null">
                  <dt>Original due date</dt>
                  <dd>{{ formatDay(current.originalDueDate) }}</dd>
                </div>
                <div v-if="current.dueDateOverrideReason !== null">
                  <dt>Override reason</dt>
                  <dd>{{ current.dueDateOverrideReason }}</dd>
                </div>
                <div v-if="current.breachedAt !== null">
                  <dt>Breached</dt>
                  <dd>{{ formatDateTime(current.breachedAt) }}</dd>
                </div>
              </dl>
              <p
                v-if="current.slaBusinessDays === null"
                class="task-detail__small"
                data-testid="task-no-own-sla"
              >
                The task has no SLA of its own.
              </p>
              <dl
                v-if="theCase !== null && typeof theCase.caseSlaBusinessDays === 'number'"
                class="task-detail__fields"
                data-testid="task-case-sla"
              >
                <div>
                  <dt>Case SLA</dt>
                  <dd>{{ slaText(theCase.caseSlaBusinessDays ?? null) }}</dd>
                </div>
                <div>
                  <dt>Case SLA started</dt>
                  <dd>{{ (theCase.caseSlaStartedAt ?? null) === null ? 'Not started' : formatDateTime(theCase.caseSlaStartedAt as string) }}</dd>
                </div>
                <div>
                  <dt>Case due date</dt>
                  <dd>{{ caseDueText }}</dd>
                </div>
              </dl>
              <div class="button-row">
                <button
                  v-if="canOverride"
                  type="button"
                  class="button"
                  :disabled="busy"
                  @click="openSla('override')"
                >
                  Override due date
                </button>
                <button
                  v-if="canRestart"
                  type="button"
                  class="button task-detail__quiet"
                  :disabled="busy"
                  @click="openSla('restart')"
                >
                  Restart SLA
                </button>
                <button
                  v-if="current.slaBusinessDays !== null"
                  type="button"
                  class="button task-detail__quiet"
                  @click="slaHistory = true"
                >
                  SLA history
                </button>
              </div>
              <p class="task-detail__small">
                Override due date and Restart SLA each need a reason and are audited. They are shown only to the roles
                that may use them, while the task is in progress.
              </p>
            </section>
            <section
              class="card"
              aria-labelledby="task-detail-documents"
            >
              <h2 id="task-detail-documents">
                Documents on the case
              </h2>
              <ViewState
                :state="documents.state.value"
                :error-message="documents.error.value?.title"
                :error-status="documents.error.value?.status"
                :correlation-id="documents.error.value?.correlationId ?? undefined"
                empty-message="There are no documents on the case yet."
                @retry="documents.reload()"
              >
                <ul class="task-detail__documents">
                  <li
                    v-for="document in documents.data.value?.items ?? []"
                    :key="document.id"
                  >
                    <span>
                      <span class="task-detail__document-name">{{ document.fileName }}</span>
                      <span class="task-detail__small">{{ documentMeta(document) }}</span>
                    </span>
                    <span class="task-detail__document-actions">
                      <StatusPill
                        :status="document.scanStatus"
                        :label="scanLabel(document.scanStatus)"
                        :tone="SCAN_TONES[document.scanStatus] ?? 'neutral'"
                      />
                      <button
                        v-if="document.scanStatus === 'Clean'"
                        type="button"
                        class="button"
                        :disabled="openingDocumentId !== null"
                        :aria-label="`Open ${document.fileName}`"
                        @click="openTaskDocument(document)"
                      >
                        Open
                      </button>
                      <span
                        v-else-if="document.scanStatus === 'Pending'"
                        class="task-detail__small"
                      >Still being scanned: it can be opened once the scan is clean</span>
                      <span
                        v-else-if="document.scanStatus === 'Infected'"
                        class="task-detail__small"
                      >Failed the malware scan: it cannot be opened</span>
                    </span>
                  </li>
                </ul>
                <p
                  v-if="documentOpenError !== null"
                  class="task-detail__error"
                  role="alert"
                >
                  {{ documentOpenError }}
                </p>
              </ViewState>
              <div
                v-if="canUpload"
                class="button-row"
              >
                <button
                  type="button"
                  class="button"
                  @click="uploading = true"
                >
                  Upload document
                </button>
              </div>
            </section>
          </div>
        </div>
      </div>
    </ViewState>
    <CaseDocumentsCheckDialog
      v-if="checking && current !== null"
      :task-title="current.title"
      :busy="busy"
      :error-message="checkError"
      @confirm="confirmCheck"
      @cancel="checking = false"
    />
    <BulkReassignDialog
      v-if="reassigning && current !== null"
      :task-id="current.id"
      :count="1"
      :busy="busy"
      :error-message="reassignError"
      @confirm="confirmReassign"
      @cancel="reassigning = false"
    />
    <TaskDueDateOverrideDialog
      v-if="overriding && current !== null"
      :task-title="current.title"
      :busy="busy"
      :error-message="slaError"
      :due-date-errors="dueDateErrors"
      @confirm="confirmOverride"
      @cancel="overriding = false"
    />
    <ConfirmDialog
      v-if="restarting && current !== null"
      title="Restart SLA"
      :message="`Restart the SLA of ${current.title}? It starts again from now and the due date is worked out again; the previous due date is kept in the SLA history.`"
      confirm-label="Restart SLA"
      require-reason
      reason-label="Reason for restarting"
      :reason-max-length="1000"
      :busy="busy"
      :error-message="slaError"
      @confirm="confirmRestart"
      @cancel="restarting = false"
    >
      <dl
        class="task-detail__fields"
        data-testid="task-restart-facts"
      >
        <div>
          <dt>Current SLA start</dt>
          <dd>{{ current.slaActivatedAt === undefined || current.slaActivatedAt === null ? '–' : formatDateTime(current.slaActivatedAt) }}</dd>
        </div>
        <div>
          <dt>Current due date</dt>
          <dd>{{ current.dueDate === null ? 'Not set' : formatDay(current.dueDate) }}</dd>
        </div>
        <div v-if="current.dueDateIfSlaRestartedNow !== undefined && current.dueDateIfSlaRestartedNow !== null">
          <dt>Due date after the restart</dt>
          <dd>{{ formatDay(current.dueDateIfSlaRestartedNow) }}</dd>
        </div>
      </dl>
      <p class="task-detail__small">
        Reassigning a task or a case does not change its due date; only a restart or an override does.
      </p>
    </ConfirmDialog>
    <TaskSlaHistoryDialog
      v-if="slaHistory && current !== null"
      :task-id="current.id"
      :task-title="current.title"
      @close="slaHistory = false"
    />
    <DocumentUploadDialog
      v-if="uploading && current !== null"
      :case-id="current.caseId"
      @uploaded="uploaded"
      @cancel="uploading = false"
    />
  </div>
</template>

<style scoped>
.task-detail {
  display: grid;
  gap: 1.25rem;
  align-items: start;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
}

@media (max-width: 64rem) {
  .task-detail {
    grid-template-columns: minmax(0, 1fr);
  }
}

.task-detail h2 {
  margin: 0;
  font-size: 1rem;
}

.task-detail__title-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.task-detail__muted {
  margin: 0;
  color: var(--text-secondary);
}

.task-detail__fields {
  display: flex;
  flex-direction: column;
  margin: 0;
}

.task-detail__fields div {
  display: grid;
  gap: 1rem;
  grid-template-columns: 9rem minmax(0, 1fr);
  padding: 0.625rem 0;
  border-bottom: 1px solid var(--border-default);
}

.task-detail__fields dt {
  color: var(--text-secondary);
}

.task-detail__fields dd {
  margin: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.task-detail__due {
  padding: 0.875rem 1rem;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.task-detail__due--warning {
  background: var(--status-warning-soft);
}

.task-detail__due--danger {
  background: var(--status-danger-soft);
}

.task-detail__due--info {
  background: var(--status-info-soft);
}

.task-detail__due-label {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 700;
}

.task-detail__due-note {
  margin: 0.25rem 0 0;
  font-size: 0.8125rem;
}

.task-detail__quiet {
  border-color: transparent;
  background: transparent;
  color: var(--accent-text);
  font-weight: 600;
}

.task-detail__small {
  display: block;
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.task-detail__comments,
.task-detail__documents {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.task-detail__comments li {
  padding: 0.75rem 1rem;
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.task-detail__comment-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0;
  font-size: 0.875rem;
}

.task-detail__comment-meta time {
  color: var(--text-secondary);
}

.task-detail__comment-text {
  margin: 0.25rem 0 0;
  white-space: pre-wrap;
}

.task-detail__documents li {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  justify-content: space-between;
}

.task-detail__document-name {
  display: block;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.task-detail__document-actions {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
  justify-content: flex-end;
  max-width: 50%;
  text-align: right;
}

.task-detail__error {
  margin: 0.75rem 0 0;
  color: var(--status-danger);
}
</style>

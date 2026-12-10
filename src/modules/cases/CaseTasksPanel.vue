<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ApiError } from '../../api/client'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import StatusPill, { type StatusTone } from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { useSessionStore } from '../../stores/session'
import { formatDay } from '../admin/format'
import TaskDueDateOverrideDialog from '../tasks/TaskDueDateOverrideDialog.vue'
import TaskSlaHistoryDialog from '../tasks/TaskSlaHistoryDialog.vue'
import { overrideTaskDueDate, restartTaskSla, slaRefusalMessage } from '../tasks/tasksApi'
import CaseAddFromTaskSetDialog from './CaseAddFromTaskSetDialog.vue'
import CaseAddTaskDialog from './CaseAddTaskDialog.vue'
import CaseDocumentsCheckDialog from './CaseDocumentsCheckDialog.vue'
import {
  addTask,
  addTasksFromTaskSet,
  cancelTask,
  completeTask,
  isOpenTask,
  listCaseTasks,
  priorityTone,
  refusalMessage,
  startTask,
  STALE_VERSION,
  taskStatusLabel,
  type TaskView,
} from './caseDetailApi'

/**
 * The Tasks tab (E04-R09, E05-R16): the case's tasks in sequence order with their SLA in business days and due
 * date, and the actions the user may take: Start and Complete (`task.execute`), Cancel an optional task with a
 * reason (`task.execute`, and either `task.manage` or holding the case, as the API checks: BA decision of 27 October
 * 2026), Add task, an ad hoc "Other" task with a title and description, on the same condition (E05-R05), and Add tasks
 * from the task set, the optional tasks of the case's task set not on the case yet, on the same condition (client ruling 4
 * of 25 November 2026: the optional tasks are added on the case, no longer in the new case wizard).
 * Overriding the due date (`task.duedate.override`, E05-R13) and restarting the SLA (`task.sla.restart`,
 * E05-R14) are offered on an In Progress task with an SLA, each with a required reason, and the SLA history
 * (E05-R16) opens from any task with an SLA. No task moves to a queue (BRS v1.7); this tab has no reassignment action yet. Buttons show only with the permission and while the case is not Completed; the API
 * decides every request again. The documents check task is completed through a Yes/No question (E07-R05); a No adds the
 * request task, which shows after the reload. The tasks load again whenever `refresh` changes (the case was changed).
 */
const props = defineProps<{
  caseId: string
  /** The case's number, for the add task dialog's title. */
  caseNumber?: string
  /** The case's version: a change means the case moved and the tasks are read again. */
  refresh: number
  caseCompleted: boolean
  /** Who holds the case: its assignee may cancel an optional task on it without `task.manage`. */
  caseAssigneeUserId: string | null
  today: string
}>()

const emit = defineEmits<{ changed: []; loaded: [tasks: TaskView[]] }>()

const session = useSessionStore()
const query = useApiQuery((signal) => listCaseTasks(props.caseId, signal), {
  refusal: 'inline',
  isEmpty: (tasks) => tasks.length === 0,
})
watch(
  () => props.refresh,
  () => void query.reload(),
)
watch(
  () => query.data.value,
  (tasks) => {
    if (tasks !== null) {
      emit('loaded', tasks)
    }
  },
)

const tasks = computed(() => query.data.value ?? [])
const canExecute = computed(() => session.hasAnyPermission('task.execute') && !props.caseCompleted)
/** `task.manage`, or holding the case (BA decision of 27 October 2026): who may cancel an optional task and add one. */
const canCancel = computed(
  () => canExecute.value && (session.hasAnyPermission('task.manage') || (props.caseAssigneeUserId !== null && props.caseAssigneeUserId === session.me?.userId)),
)
const canAdd = canCancel

const canOverrideDueDate = computed(() => session.hasAnyPermission('task.duedate.override') && !props.caseCompleted)
const canRestartSla = computed(() => session.hasAnyPermission('task.sla.restart') && !props.caseCompleted)

const notice = ref<{ text: string; stale: boolean } | null>(null)
const busyId = ref<string | null>(null)
const cancelling = ref<TaskView | null>(null)
const checking = ref<TaskView | null>(null)
const checkError = ref<string | undefined>(undefined)
const cancelError = ref<string | undefined>(undefined)
const adding = ref(false)
const addError = ref<string | undefined>(undefined)
const addFieldErrors = ref<Readonly<Record<string, readonly string[]>>>({})
const addingFromSet = ref(false)
const fromSetError = ref<string | undefined>(undefined)
const fromSetFieldErrors = ref<Readonly<Record<string, readonly string[]>>>({})

async function run(task: TaskView, action: () => Promise<unknown>): Promise<boolean> {
  busyId.value = task.id
  notice.value = null
  try {
    await action()
    emit('changed')
    await query.reload()
    return true
  } catch (caught) {
    const error: ApiError = asApiError(caught)
    notice.value = { text: refusalMessage(error), stale: error.status === 409 && error.code === STALE_VERSION }
    return false
  } finally {
    busyId.value = null
  }
}

function start(task: TaskView): void {
  void run(task, () => startTask(task.id, task.version))
}

function complete(task: TaskView): void {
  if (task.isDocumentsCheck) {
    checking.value = task
    checkError.value = undefined
    return
  }
  void run(task, () => completeTask(task.id, task.version))
}

/** E07-R05: the documents check is completed with a Yes/No answer; a No adds the request task, so the tasks load again. */
async function confirmCheck(documentsComplete: boolean): Promise<void> {
  const task = checking.value
  if (task === null) {
    return
  }
  checkError.value = undefined
  busyId.value = task.id
  try {
    await completeTask(task.id, task.version, documentsComplete)
    checking.value = null
    emit('changed')
    await query.reload()
  } catch (caught) {
    const error = asApiError(caught)
    if (error.status === 409 && error.code === STALE_VERSION) {
      checking.value = null
      notice.value = { text: refusalMessage(error), stale: true }
    } else {
      checkError.value = refusalMessage(error)
    }
  } finally {
    busyId.value = null
  }
}

async function confirmCancel(reason: string | undefined): Promise<void> {
  const task = cancelling.value
  if (task === null) {
    return
  }
  cancelError.value = undefined
  busyId.value = task.id
  try {
    await cancelTask(task.id, task.version, reason ?? '')
    cancelling.value = null
    emit('changed')
    await query.reload()
  } catch (caught) {
    cancelError.value = refusalMessage(asApiError(caught))
  } finally {
    busyId.value = null
  }
}

const overriding = ref<TaskView | null>(null)
const restarting = ref<TaskView | null>(null)
const slaHistory = ref<TaskView | null>(null)
const slaError = ref<string | undefined>(undefined)
const dueDateErrors = ref<string[]>([])

function hasSla(task: TaskView): boolean {
  return task.status === 'InProgress' && task.slaBusinessDays !== null
}

function openSlaDialog(kind: 'override' | 'restart', task: TaskView): void {
  slaError.value = undefined
  dueDateErrors.value = []
  if (kind === 'override') {
    overriding.value = task
  } else {
    restarting.value = task
  }
}

/** Runs a due-date override or SLA restart; a refusal stays in the dialog, a stale version closes it with a reload offer. */
async function runSla(task: TaskView, action: () => Promise<unknown>): Promise<void> {
  slaError.value = undefined
  dueDateErrors.value = []
  busyId.value = task.id
  try {
    await action()
    overriding.value = null
    restarting.value = null
    emit('changed')
    await query.reload()
  } catch (caught) {
    const error = asApiError(caught)
    if (error.status === 409 && error.code === STALE_VERSION) {
      overriding.value = null
      restarting.value = null
      notice.value = { text: refusalMessage(error), stale: true }
    } else {
      dueDateErrors.value = error.fieldErrors.dueDate ?? []
      const others = Object.entries(error.fieldErrors)
        .filter(([key]) => key !== 'dueDate')
        .flatMap(([, messages]) => messages)
      slaError.value = error.status === 400 && others.length > 0 ? others.join(' ') : error.status === 400 && dueDateErrors.value.length > 0 ? 'Check the due date and try again.' : slaRefusalMessage(error)
    }
  } finally {
    busyId.value = null
  }
}

function openAdd(): void {
  addError.value = undefined
  addFieldErrors.value = {}
  adding.value = true
}

async function confirmAdd(title: string, description: string | null): Promise<void> {
  addError.value = undefined
  addFieldErrors.value = {}
  busyId.value = 'add'
  try {
    await addTask(props.caseId, title, description)
    adding.value = false
    emit('changed')
    await query.reload()
  } catch (caught) {
    const error = asApiError(caught)
    addFieldErrors.value = error.status === 400 ? error.fieldErrors : {}
    addError.value = error.status === 400 && Object.keys(error.fieldErrors).length > 0 ? undefined : refusalMessage(error)
  } finally {
    busyId.value = null
  }
}

function openAddFromSet(): void {
  fromSetError.value = undefined
  fromSetFieldErrors.value = {}
  addingFromSet.value = true
}

async function confirmAddFromSet(taskTemplateIds: string[]): Promise<void> {
  fromSetError.value = undefined
  fromSetFieldErrors.value = {}
  busyId.value = 'add-from-set'
  try {
    await addTasksFromTaskSet(props.caseId, taskTemplateIds)
    addingFromSet.value = false
    emit('changed')
    await query.reload()
  } catch (caught) {
    const error = asApiError(caught)
    fromSetFieldErrors.value = error.status === 400 ? error.fieldErrors : {}
    fromSetError.value = error.status === 400 && Object.keys(error.fieldErrors).length > 0 ? undefined : refusalMessage(error)
  } finally {
    busyId.value = null
  }
}

function confirmOverride(dueDate: string, reason: string): void {
  const task = overriding.value
  if (task !== null) {
    void runSla(task, () => overrideTaskDueDate(task.id, task.version, dueDate, reason))
  }
}

function confirmRestart(reason: string | undefined): void {
  const task = restarting.value
  if (task !== null) {
    void runSla(task, () => restartTaskSla(task.id, task.version, reason ?? ''))
  }
}

function reloadLatest(): void {
  notice.value = null
  emit('changed')
  void query.reload()
}

const STATUS_TONES: Readonly<Record<string, StatusTone>> = { NotYetStarted: 'neutral', InProgress: 'warning', Completed: 'success', Cancelled: 'danger' }

function slaText(task: TaskView): string {
  if (task.slaBusinessDays === null) {
    return 'No SLA'
  }
  return `${String(task.slaBusinessDays)} business ${task.slaBusinessDays === 1 ? 'day' : 'days'}`
}

/** Open and past its due date: the date strings compare as dates (`yyyy-MM-dd`). */
function pastDue(task: TaskView): boolean {
  return isOpenTask(task) && task.dueDate !== null && task.dueDate < props.today
}

/** The holder as the API names them ("You" for the signed-in user); none for a task recorded in a queue before BRS v1.7. */
function holderOf(task: TaskView): string {
  if (task.assigneeUserId === null) {
    return '–'
  }
  return task.assigneeUserId === session.me?.userId ? 'You' : (task.holderName ?? 'Another user')
}
</script>

<template>
  <section aria-labelledby="case-tasks-title">
    <div class="panel-head">
      <h2
        id="case-tasks-title"
        class="panel-title"
      >
        Tasks<template v-if="query.state.value === 'data'">
          ({{ tasks.length }})
        </template>
      </h2>
      <div
        v-if="canAdd"
        class="panel-actions"
      >
        <button
          type="button"
          class="button"
          :disabled="busyId !== null"
          @click="openAddFromSet"
        >
          Add tasks from the task set
        </button>
        <button
          type="button"
          class="button"
          :disabled="busyId !== null"
          @click="openAdd"
        >
          Add task
        </button>
      </div>
    </div>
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
        Reload latest details
      </button>
    </ToastMessage>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.status === 404 ? 'Case not found' : query.error.value?.title"
      :error-status="query.error.value?.status"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This case has no tasks."
      @retry="query.reload"
    >
      <WideTableContainer label="Tasks of the case">
        <table class="task-table">
          <caption class="sr-only">
            Tasks of the case
          </caption>
          <thead>
            <tr>
              <th scope="col">
                Task
              </th>
              <th scope="col">
                Status
              </th>
              <th scope="col">
                SLA
              </th>
              <th scope="col">
                Due
              </th>
              <th scope="col">
                Priority
              </th>
              <th scope="col">
                Assignee
              </th>
              <th scope="col">
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="task in tasks"
              :key="task.id"
            >
              <th scope="row">
                <RouterLink :to="{ name: 'task', params: { id: task.id } }">
                  {{ task.title }}
                </RouterLink>
                <span
                  v-if="task.isMandatory"
                  class="task-table__note"
                >Mandatory</span>
                <StatusPill
                  v-if="task.isSlaBreached"
                  status="SLA breached"
                  tone="danger"
                />
                <span
                  v-if="task.isDocumentsCheck && task.documentsComplete !== null"
                  class="task-table__note"
                >Documents correct and complete: {{ task.documentsComplete ? 'Yes' : 'No' }}</span>
                <span
                  v-if="task.status === 'Cancelled' && task.cancellationReason !== null"
                  class="task-table__note"
                >{{ task.cancellationReason }}</span>
              </th>
              <td>
                <StatusPill
                  :status="task.status"
                  :label="taskStatusLabel(task.status)"
                  :tone="STATUS_TONES[task.status] ?? 'neutral'"
                />
              </td>
              <td>{{ slaText(task) }}</td>
              <td>
                <StatusPill
                  v-if="pastDue(task)"
                  status="Past due date"
                  tone="danger"
                />
                <template v-else-if="task.dueDate !== null">
                  {{ formatDay(task.dueDate) }}
                </template>
                <span
                  v-else-if="task.status === 'NotYetStarted'"
                  class="task-table__note"
                >Starts when activated</span>
                <template v-else>
                  –
                </template>
                <span
                  v-if="task.originalDueDate !== null"
                  class="task-table__note"
                >Overridden: originally {{ formatDay(task.originalDueDate) }}<template v-if="task.dueDateOverrideReason !== null">. {{ task.dueDateOverrideReason }}</template></span>
              </td>
              <td>
                <StatusPill
                  :status="task.priority"
                  :tone="priorityTone(task.priority)"
                />
              </td>
              <td>{{ holderOf(task) }}</td>
              <td>
                <div class="button-row task-table__actions">
                  <button
                    v-if="canExecute && task.status === 'NotYetStarted'"
                    type="button"
                    class="button"
                    :disabled="busyId !== null"
                    :aria-label="`Start task ${task.title}`"
                    @click="start(task)"
                  >
                    Start
                  </button>
                  <button
                    v-if="canExecute && task.status === 'InProgress'"
                    type="button"
                    class="button"
                    :disabled="busyId !== null"
                    :aria-label="`Complete task ${task.title}`"
                    @click="complete(task)"
                  >
                    Complete
                  </button>
                  <button
                    v-if="canCancel && isOpenTask(task) && !task.isMandatory"
                    type="button"
                    class="button"
                    :disabled="busyId !== null"
                    :aria-label="`Cancel task ${task.title}`"
                    @click="cancelling = task; cancelError = undefined"
                  >
                    Cancel
                  </button>
                  <button
                    v-if="canOverrideDueDate && hasSla(task)"
                    type="button"
                    class="button"
                    :disabled="busyId !== null"
                    :aria-label="`Override due date of task ${task.title}`"
                    @click="openSlaDialog('override', task)"
                  >
                    Override due date
                  </button>
                  <button
                    v-if="canRestartSla && hasSla(task)"
                    type="button"
                    class="button"
                    :disabled="busyId !== null"
                    :aria-label="`Restart SLA of task ${task.title}`"
                    @click="openSlaDialog('restart', task)"
                  >
                    Restart SLA
                  </button>
                  <button
                    v-if="task.slaBusinessDays !== null"
                    type="button"
                    class="button"
                    :aria-label="`SLA history of task ${task.title}`"
                    @click="slaHistory = task"
                  >
                    SLA history
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </WideTableContainer>
    </ViewState>
    <CaseAddTaskDialog
      v-if="adding"
      :case-number="caseNumber"
      :busy="busyId !== null"
      :error-message="addError"
      :field-errors="addFieldErrors"
      @confirm="confirmAdd"
      @cancel="adding = false"
    />
    <CaseAddFromTaskSetDialog
      v-if="addingFromSet"
      :case-id="caseId"
      :case-number="caseNumber"
      :busy="busyId !== null"
      :error-message="fromSetError"
      :field-errors="fromSetFieldErrors"
      @confirm="confirmAddFromSet"
      @cancel="addingFromSet = false"
    />
    <CaseDocumentsCheckDialog
      v-if="checking !== null"
      :task-title="checking.title"
      :busy="busyId !== null"
      :error-message="checkError"
      @confirm="confirmCheck"
      @cancel="checking = null"
    />
    <ConfirmDialog
      v-if="cancelling !== null"
      title="Cancel task"
      :message="`Cancel ${cancelling.title}? A cancelled task cannot be started again.`"
      confirm-label="Cancel task"
      cancel-label="Keep task"
      require-reason
      reason-label="Reason for cancelling"
      danger
      :busy="busyId !== null"
      :error-message="cancelError"
      @confirm="confirmCancel"
      @cancel="cancelling = null"
    />
    <TaskDueDateOverrideDialog
      v-if="overriding !== null"
      :task-title="overriding.title"
      :busy="busyId !== null"
      :error-message="slaError"
      :due-date-errors="dueDateErrors"
      @confirm="confirmOverride"
      @cancel="overriding = null"
    />
    <ConfirmDialog
      v-if="restarting !== null"
      title="Restart SLA"
      :message="`Restart the SLA of ${restarting.title}? It starts again from now and the due date is worked out again; the previous due date is kept in the SLA history.`"
      confirm-label="Restart SLA"
      require-reason
      reason-label="Reason for restarting"
      :reason-max-length="1000"
      :busy="busyId !== null"
      :error-message="slaError"
      @confirm="confirmRestart"
      @cancel="restarting = null"
    />
    <TaskSlaHistoryDialog
      v-if="slaHistory !== null"
      :task-id="slaHistory.id"
      :task-title="slaHistory.title"
      @close="slaHistory = null"
    />
  </section>
</template>

<style scoped>
.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 0 0 0.75rem;
}

.panel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.panel-title {
  margin: 0;
  font-size: 1.125rem;
}

.task-table {
  width: 100%;
  border-collapse: collapse;
}

.task-table th,
.task-table td {
  padding: 0.625rem 0.5rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  vertical-align: middle;
}

.task-table td:last-child {
  min-width: 6.5rem;
}

.task-table__actions {
  max-width: 10rem;
}

.task-table .button {
  padding: 0.375rem 0.75rem;
}

.task-table thead th {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.8125rem;
  text-transform: uppercase;
}

.task-table tbody th {
  font-weight: 600;
}

.task-table__note {
  display: block;
  line-height: 1.5;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 400;
}
</style>

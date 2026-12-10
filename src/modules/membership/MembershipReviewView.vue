<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import ConfirmDialog from '../../components/ConfirmDialog.vue'
import PageHeader from '../../components/PageHeader.vue'
import StatusPill from '../../components/StatusPill.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import CopyValueButton from '../../components/CopyValueButton.vue'
import ViewState from '../../components/ViewState.vue'
import { asApiError, useApiQuery } from '../../composables/useApiQuery'
import { useKeysetList } from '../../composables/useKeysetList'
import { useSessionStore } from '../../stores/session'
import { formatInstantDay } from '../admin/format'
import AssigneePicker from '../cases/AssigneePicker.vue'
import type { AssigneeCandidatePage, AssigneeTarget } from '../cases/casesApi'
import {
  applicantShortName,
  approveMembership,
  fetchCorrectionCandidates,
  getMembership,
  listReviewQueue,
  queueStatus,
  rejectMembership,
  requestMembershipCorrection,
  statusLabel,
  statusTone,
  STATUSES_IN_FSP,
  type MembershipApplicationView,
} from './membershipApi'

/**
 * The Business Information Manager's review of an IFAnet Membership application (E08-R08, W074): the application
 * details and the checks and documents of one Membership case, with Approve membership, Request correction and Reject.
 * The queue on the left, "Membership cases assigned to me (n)", lists the applications awaiting the caller (IFALink-3uc, Figma
 * frame 10) as a table of applicant, received date and status: the case status (In Progress, Not Yet Started), or
 * "Correction requested" while a General Assistant corrects it; oldest first, with Load more. Request correction and Reject need a
 * reason of 10 to 500 characters (Figma frames 10b, 10c); Request correction names the General Assistant who captures the
 * corrections, the original capturer chosen when they are one
 * (E08-R08, IFALink-oeo); the decision is sent with the version read, and the API's refusals are shown where they belong. The
 * membership number is allocated on approval (W075), so none is shown before then. What the screen offers follows
 * the permissions in `/api/me`; the API enforces them.
 */
type Decision = 'approve' | 'reject' | 'correction'

/** Figma frames 10b and 10c: a rejection reason and what to correct are 10 to 500 characters; the API checks it again. */
const REASON_MIN_LENGTH = 10
const REASON_MAX_LENGTH = 500
const REASON_HINT = `Required. Between ${String(REASON_MIN_LENGTH)} and ${String(REASON_MAX_LENGTH)} characters.`

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const caseId = computed(() => {
  const value = route.params['id']
  return typeof value === 'string' ? value : ''
})
const canReview = computed(() => session.hasAnyPermission('membership.review'))

/** The number of applications in the whole queue, from its first page. */
const queueTotal = ref<number | null>(null)
const queue = useKeysetList(async (cursor, signal) => {
  const page = await listReviewQueue(cursor, signal)
  if (cursor === null) {
    queueTotal.value = page.total
  }
  return page
})
const queueHeading = computed(() => `Membership cases assigned to me${queueTotal.value === null ? '' : ` (${String(queueTotal.value)})`}`)

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((part) => part !== '')
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

const detail = useApiQuery<MembershipApplicationView | null>(
  (signal) => (caseId.value === '' ? Promise.resolve(null) : getMembership(caseId.value, signal)),
  { watch: [caseId] },
)
const view = shallowRef<MembershipApplicationView | null>(null)
watch(detail.data, (data) => {
  view.value = data
})
watch(caseId, () => {
  view.value = null
  notice.value = null
})

const notFound = computed(() => detail.error.value?.status === 404)
const detailState = computed(() => {
  const state = detail.state.value
  if (state === 'empty' || (state === 'data' && (view.value === null || !view.value.exists))) {
    return 'empty' as const
  }
  return state
})

const deciding = computed(() => canReview.value && view.value?.status === 'SubmittedToBim')

function select(id: string): void {
  void router.push(`/membership/review/${id}`)
}

const principal = computed(() => [view.value?.firstNames, view.value?.surname].filter((part) => part !== null && part !== undefined && part !== '').join(' '))
const statusInFsp = computed(() => STATUSES_IN_FSP.find((item) => item.value === view.value?.statusInFsp)?.label ?? view.value?.statusInFsp ?? '')
const existingNotice = computed(() => {
  const found = view.value?.existingBrokerage
  // Once decided the brokerage is the application's own, so nothing is left to check before approval.
  if (found === null || found === undefined || !found.exists || view.value?.status === 'Approved' || view.value?.status === 'Rejected') {
    return null
  }
  return found.name === null
    ? 'A brokerage with this FSP registration number is already registered.'
    : `A brokerage with this FSP registration number is already registered: ${found.name}${found.code === null ? '' : ` (${found.code})`}.`
})

// E08-R11: the BIM is warned before approval of a broker that already exists with the identity number; the approval links
// to it and updates it, never moves it, refuses a broker that already holds a membership number, and reactivates an inactive
// one (BA ruling of 2 November 2026; IFALink-k4d).
const existingBroker = computed(() => {
  const found = view.value?.existingBroker
  if (found === null || found === undefined || !found.exists || view.value?.status === 'Approved' || view.value?.status === 'Rejected') {
    return null
  }
  const who = found.name === null ? 'A broker with this identity number already exists' : `A broker with this identity number already exists: ${found.name}${found.code === null ? '' : ` (${found.code})`}`
  if (found.hasMembershipNumber) {
    return { title: `${who}.`, detail: 'The broker already holds a membership number, so the application cannot be approved.' }
  }
  const details = ['Approval links the application to this broker and updates its details.']
  if (found.branchDiffers === true || found.brokerageDiffers === true) {
    details.push(`The broker keeps its own ${found.branchDiffers === true ? 'branch' : 'brokerage'}${found.branchDiffers === true && found.brokerageDiffers === true ? ' and brokerage' : ''}${found.branchName === null ? '' : ` (${found.branchName})`}.`)
  }
  if (found.isActive === false) {
    details.push('The broker is inactive and will be reactivated on approval.')
  }
  return { title: `${who}.`, detail: details.join(' ') }
})

// Decisions.
const decision = ref<Decision | null>(null)
const busy = ref(false)
const dialogError = ref<string | undefined>(undefined)
const notice = ref<{ tone: 'success' | 'danger'; text: string } | null>(null)

// E08-R08: the General Assistant the correction task goes to; the original capturer is chosen when they are one.
const assistant = ref<AssigneeTarget | null>(null)
const assistantHint = ref<string | null>(null)
let defaultRequest: AbortController | null = null

async function loadAssistants(query: { search: string; cursor: string | null }, signal: AbortSignal): Promise<AssigneeCandidatePage> {
  const page = await fetchCorrectionCandidates(caseId.value, { search: query.search, cursor: query.cursor }, signal)
  return { items: page.items, nextCursor: page.nextCursor }
}

/** The original capturer, when they are a General Assistant: the dialog says so when they are chosen. */
const capturerId = ref<string | null>(null)

async function chooseDefaultAssistant(): Promise<void> {
  defaultRequest?.abort()
  defaultRequest = new AbortController()
  assistantHint.value = null
  try {
    const page = await fetchCorrectionCandidates(caseId.value, { limit: 1 }, defaultRequest.signal)
    capturerId.value = page.capturer?.userId ?? null
    if (decision.value === 'correction' && assistant.value === null && page.capturer !== null) {
      assistant.value = { id: page.capturer.userId, name: page.capturer.displayName }
    }
  } catch {
    // Without the default the reviewer chooses from the picker, which reads the list itself.
    if (!defaultRequest.signal.aborted) {
      assistantHint.value = 'Choose a General Assistant'
    }
  }
}

function open(kind: Decision): void {
  dialogError.value = undefined
  decision.value = kind
  if (kind === 'correction') {
    assistant.value = null
    assistantHint.value = null
    void chooseDefaultAssistant()
  }
}

function close(): void {
  if (!busy.value) {
    decision.value = null
  }
}

function refusal(caught: unknown): string {
  const error = asApiError(caught)
  const fields = Object.entries(error.fieldErrors).flatMap(([, messages]) => messages)
  if (error.code === 'concurrency.stale') {
    return 'This application was changed by someone else. Reload the page to see the latest version.'
  }
  if (error.code === 'membership.not-under-review') {
    return 'This application is no longer under review.'
  }
  if (error.code === 'membership.case-closed') {
    return 'The case is closed.'
  }
  if (error.status === 400 && fields.length > 0) {
    return fields.join(' ')
  }
  return error.status === 403 ? 'You are not permitted to do this.' : error.title
}

const OUTCOMES: Record<Decision, string> = {
  approve: 'The membership is approved.',
  reject: 'The application is rejected and the case is closed.',
  correction: 'A correction is requested and a task is created on the case.',
}

async function decide(reason: string | undefined): Promise<void> {
  const kind = decision.value
  const current = view.value
  if (busy.value || kind === null || current === null || current.version === null) {
    return
  }
  busy.value = true
  dialogError.value = undefined
  try {
    view.value =
      kind === 'approve'
        ? await approveMembership(caseId.value, current.version)
        : kind === 'reject'
          ? await rejectMembership(caseId.value, current.version, reason ?? '')
          : await requestMembershipCorrection(caseId.value, current.version, reason ?? '', assistant.value?.id)
    decision.value = null
    notice.value = { tone: 'success', text: OUTCOMES[kind] }
    void queue.reload()
  } catch (caught) {
    dialogError.value = refusal(caught)
  } finally {
    busy.value = false
  }
}

/** "T. Mahlangu (Tau Mahlangu Financial)": the applicant and the brokerage the dialogs name (Figma frames 10b, 10c). */
const applicantLabel = computed(() => {
  const who = applicantShortName(view.value?.firstNames, view.value?.surname)
  const brokerage = view.value?.brokerageName ?? null
  if (who === null) {
    return brokerage ?? 'the applicant'
  }
  return brokerage === null ? who : `${who} (${brokerage})`
})

const correctionMessage = computed(() => {
  const chosen = assistant.value
  const who = chosen === null ? 'the General Assistant you choose' : `${chosen.name} (General Assistant)${chosen.id === capturerId.value ? ', who captured the application' : ''}`
  return `A task "Capture corrections" is added to the case for ${who}. The case stays In Progress. When the corrections are captured, the General Assistant submits the application back to you for review.`
})

const dialog = computed(() => {
  switch (decision.value) {
    case 'approve':
      return {
        title: 'Approve membership',
        message: 'Approving the application allocates the IFAnet membership number. Do you want to approve it?',
        confirm: 'Approve membership',
        reason: false,
        reasonLabel: 'Reason',
        reasonMessage: undefined,
        danger: false,
      }
    case 'reject':
      return {
        title: `Reject the membership application of ${applicantLabel.value}`,
        message: 'The case is completed with the outcome Rejected. No membership number is allocated and no broker or brokerage is created.',
        confirm: 'Reject application',
        reason: true,
        reasonLabel: 'Reason',
        reasonMessage: 'Enter the reason for the rejection.',
        danger: true,
      }
    case 'correction':
      return {
        title: `Request a correction of the application of ${applicantLabel.value}`,
        message: correctionMessage.value,
        confirm: 'Request correction',
        reason: true,
        reasonLabel: 'What to correct',
        reasonMessage: 'Describe what the General Assistant must correct.',
        danger: false,
      }
    default:
      return null
  }
})
</script>

<template>
  <PageHeader
    title="Membership review"
    :breadcrumb="[{ label: 'Brokers' }, { label: 'Membership applications' }]"
    show-back
    back-fallback="/cases"
  />
  <div class="page-body">
    <div class="review">
      <section
        class="queue"
        aria-labelledby="queue-heading"
      >
        <h2
          id="queue-heading"
          class="queue__heading"
        >
          {{ queueHeading }}
        </h2>
        <ViewState
          :state="queue.state.value"
          :error-message="queue.error.value?.title"
          :correlation-id="queue.error.value?.correlationId ?? undefined"
          empty-message="No Membership applications are awaiting your review."
          @retry="queue.reload"
        >
          <div class="queue__table-wrap">
            <table class="queue__table">
              <thead>
                <tr>
                  <th scope="col">
                    Applicant
                  </th>
                  <th scope="col">
                    Received
                  </th>
                  <th scope="col">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="item in queue.items.value"
                  :key="item.caseId"
                  :class="['queue__row', { 'queue__row--selected': item.caseId === caseId }]"
                >
                  <td>
                    <button
                      type="button"
                      class="queue__item"
                      :aria-current="item.caseId === caseId ? 'true' : undefined"
                      @click="select(item.caseId)"
                    >
                      <span
                        class="queue__avatar"
                        aria-hidden="true"
                      >{{ initials(item.brokerageName ?? item.applicantName ?? item.title) }}</span>
                      <span class="queue__name">
                        <span class="queue__title">{{ item.brokerageName ?? item.applicantName ?? item.title }}</span>
                        <span class="queue__meta">{{ item.caseNumber }}</span>
                      </span>
                    </button>
                  </td>
                  <td class="queue__received">
                    {{ formatInstantDay(item.receivedAt) }}
                  </td>
                  <td>
                    <StatusPill
                      :status="queueStatus(item).status"
                      :label="queueStatus(item).label"
                      :tone="queueStatus(item).tone"
                    />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p
            v-if="queue.moreError.value !== null"
            role="alert"
            class="queue__more-error"
          >
            {{ queue.moreError.value.title }}
          </p>
          <button
            v-if="queue.hasMore.value"
            type="button"
            class="button queue__more"
            :disabled="queue.loadingMore.value"
            @click="queue.loadMore"
          >
            Load more
          </button>
        </ViewState>
      </section>

      <section
        class="detail"
        aria-label="Application"
      >
        <p
          v-if="caseId === ''"
          class="prompt"
        >
          Choose an application to review.
        </p>
        <ViewState
          v-else
          :state="detailState"
          :error-message="notFound ? 'Membership case not found' : detail.error.value?.title"
          :correlation-id="detail.error.value?.correlationId ?? undefined"
          empty-message="No membership application has been captured for this case."
          @retry="detail.reload"
        >
          <div
            v-if="view !== null"
            class="card"
          >
            <ToastMessage
              v-if="notice !== null"
              :tone="notice.tone"
              @dismiss="notice = null"
            >
              {{ notice.text }}
            </ToastMessage>
            <div class="detail__head">
              <h2 class="detail__title">
                {{ view.brokerageName ?? 'Membership application' }}
              </h2>
              <StatusPill
                :status="view.status"
                :label="statusLabel(view.status)"
                :tone="statusTone(view.status)"
              />
            </div>
            <ToastMessage
              v-if="view.decisionReason !== null"
              :tone="view.status === 'Rejected' ? 'danger' : 'warning'"
              :dismissible="false"
            >
              Reason: {{ view.decisionReason }}
            </ToastMessage>
            <ToastMessage
              v-if="view.status === 'CorrectionRequested'"
              tone="warning"
              :dismissible="false"
            >
              A correction was requested and is with the person who captured the application.
            </ToastMessage>

            <dl class="facts">
              <div>
                <dt>Principal</dt>
                <dd>{{ principal === '' ? '–' : principal }}</dd>
              </div>
              <div>
                <dt>FSP number</dt>
                <dd>{{ view.fspRegistrationNo ?? '–' }}</dd>
              </div>
              <div>
                <dt>Branch</dt>
                <dd>{{ view.branchName ?? '–' }}</dd>
              </div>
              <div>
                <dt>Status in FSP</dt>
                <dd>{{ statusInFsp === '' ? '–' : statusInFsp }}</dd>
              </div>
              <div>
                <dt>Email address</dt>
                <dd>{{ view.email ?? '–' }}</dd>
              </div>
              <div>
                <dt>Cell phone</dt>
                <dd>{{ view.cellPhone ?? '–' }}</dd>
              </div>
            </dl>

            <h3 class="section-heading">
              Checks and documents
            </h3>
            <ul class="checks">
              <li :class="{ 'checks__item--warn': view.fspRegistrationNo === null }">
                <span
                  class="checks__icon"
                  aria-hidden="true"
                >{{ view.fspRegistrationNo === null ? '!' : '✓' }}</span>
                <span>
                  <span class="checks__title">{{ view.fspRegistrationNo === null ? 'No FSP number recorded on the application' : `FSP number ${view.fspRegistrationNo} recorded on the application` }}</span>
                  <span class="checks__detail">Check the FSCA register outside the system</span>
                </span>
              </li>
              <li
                v-for="item in view.documents"
                :key="item.code"
                :class="{ 'checks__item--warn': !item.uploaded }"
              >
                <span
                  class="checks__icon"
                  aria-hidden="true"
                >{{ item.uploaded ? '✓' : '!' }}</span>
                <span>
                  <span class="checks__title">{{ item.name }}</span>
                  <span class="checks__detail">{{ item.uploaded ? (item.fileName ?? 'Uploaded') : item.required ? 'Missing: request it before approval' : 'Not uploaded (optional)' }}</span>
                </span>
              </li>
              <li
                v-if="existingBroker !== null"
                class="checks__item--warn"
              >
                <span
                  class="checks__icon"
                  aria-hidden="true"
                >!</span>
                <span>
                  <span class="checks__title">{{ existingBroker.title }}</span>
                  <span class="checks__detail">{{ existingBroker.detail }}</span>
                </span>
              </li>
              <li
                v-if="existingNotice !== null"
                class="checks__item--warn"
              >
                <span
                  class="checks__icon"
                  aria-hidden="true"
                >!</span>
                <span>
                  <span class="checks__title">{{ existingNotice }}</span>
                  <span class="checks__detail">Check it before approval</span>
                </span>
              </li>
            </ul>

            <div class="number">
              <span>Membership number on approval</span>
              <template v-if="view.membershipNumber !== null">
                <strong>{{ view.membershipNumber }}</strong>
                <CopyValueButton
                  :value="view.membershipNumber"
                  label="Copy membership number"
                />
              </template>
              <span v-else>Allocated when the application is approved</span>
            </div>

            <div
              v-if="deciding"
              class="button-row actions"
            >
              <button
                type="button"
                class="button button--link"
                @click="open('reject')"
              >
                Reject
              </button>
              <button
                type="button"
                class="button"
                @click="open('correction')"
              >
                Request correction
              </button>
              <button
                type="button"
                class="button button--primary"
                @click="open('approve')"
              >
                Approve membership
              </button>
            </div>
            <p class="more">
              <RouterLink :to="`/cases/${view.caseId}`">
                Open the case
              </RouterLink>
              <RouterLink :to="`/cases/${view.caseId}/membership`">
                Full application
              </RouterLink>
            </p>
          </div>
        </ViewState>
      </section>
    </div>

    <ConfirmDialog
      v-if="decision !== null && dialog !== null"
      :title="dialog.title"
      :message="dialog.message"
      :confirm-label="dialog.confirm"
      :require-reason="dialog.reason"
      :reason-label="dialog.reasonLabel"
      :reason-max-length="REASON_MAX_LENGTH"
      :reason-min-length="dialog.reason ? REASON_MIN_LENGTH : 1"
      :reason-hint="dialog.reason ? REASON_HINT : undefined"
      :reason-message="dialog.reasonMessage"
      :danger="dialog.danger"
      :busy="busy"
      :error-message="dialogError"
      :confirm-disabled="decision === 'correction' && assistant === null"
      :confirm-disabled-reason="'Choose the General Assistant who captures the corrections.'"
      @confirm="decide"
      @cancel="close"
    >
      <AssigneePicker
        v-if="decision === 'correction'"
        v-model="assistant"
        label="General Assistant"
        :load="loadAssistants"
        :disabled="busy"
      />
      <p
        v-if="decision === 'correction' && assistantHint !== null"
        class="assistant-hint"
        role="status"
      >
        {{ assistantHint }}
      </p>
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.assistant-hint {
  margin: 0.5rem 0 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.review {
  display: grid;
  gap: 1.5rem;
  grid-template-columns: minmax(16rem, 24rem) minmax(0, 1fr);
  align-items: start;
}

@media (width <= 60rem) {
  .review {
    grid-template-columns: minmax(0, 1fr);
  }
}

.queue__heading {
  margin: 0 0 0.75rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.queue__table-wrap {
  overflow-x: auto;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.queue__table {
  width: 100%;
  border-collapse: collapse;
}

.queue__table th {
  padding: 0.625rem 1rem;
  border-bottom: 1px solid var(--border-default);
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-align: left;
  text-transform: uppercase;
}

.queue__table td {
  padding: 0.625rem 1rem;
  border-bottom: 1px solid var(--border-default);
  vertical-align: middle;
}

.queue__row:last-child td {
  border-bottom: 0;
}

.queue__row--selected td {
  background: var(--accent-soft);
}

.queue__item {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}

.queue__avatar {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: 0.75rem;
  font-weight: 700;
}

.queue__name {
  display: flex;
  flex-direction: column;
}

.queue__title {
  font-weight: 600;
}

.queue__received {
  white-space: nowrap;
}

.queue__more {
  margin-top: 0.75rem;
}

.queue__more-error {
  margin: 0.75rem 0 0;
  color: var(--status-danger);
}

.queue__meta {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.prompt {
  margin: 0;
  color: var(--text-secondary);
}

.detail__head {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
}

.detail__title {
  margin: 0;
  font-size: 1.25rem;
}

.facts {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
  margin: 0;
}

.facts dt {
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.facts dd {
  margin: 0;
  font-weight: 600;
}

.section-heading {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.checks {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.checks li {
  display: flex;
  gap: 0.75rem;
  align-items: flex-start;
}

.checks__icon {
  width: 1.25rem;
  color: var(--status-success);
  font-weight: 700;
  text-align: center;
}

.checks__item--warn .checks__icon {
  color: var(--status-warning);
}

.checks__title,
.checks__detail {
  display: block;
}

.checks__detail {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.number {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-control);
  background: var(--accent-soft);
  color: var(--accent-text);
}

.actions {
  justify-content: flex-end;
}

.button--link {
  border-color: transparent;
  background: transparent;
  color: var(--accent-text);
}

.more {
  display: flex;
  gap: 1rem;
  margin: 0;
}
</style>

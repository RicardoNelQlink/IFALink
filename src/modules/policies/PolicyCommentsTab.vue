<script setup lang="ts">
import ViewState from '../../components/ViewState.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatDateTime } from '../admin/format'
import { listPolicyComments, type PolicyCommentItem } from './policiesApi'

/**
 * The Comments tab of the policy view (E03-R11): the comments of the policy's cases and their tasks, newest first,
 * each with the case number (a link to the case), the task number where the comment is on a task, its author and when.
 */
const props = defineProps<{ policyId: string }>()

const list = useKeysetList<PolicyCommentItem>((cursor, signal) => listPolicyComments(props.policyId, cursor, signal), [], { refusal: 'inline' })
</script>

<template>
  <section aria-labelledby="policy-comments-title">
    <h2
      id="policy-comments-title"
      class="panel-title"
    >
      Comments
    </h2>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.title"
      :error-status="list.error.value?.status"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      empty-message="There are no comments on this policy's cases yet."
      @retry="list.reload"
    >
      <ol class="comments">
        <li
          v-for="comment in list.items.value"
          :key="comment.id"
          class="comments__entry"
        >
          <p class="comments__meta">
            <strong>{{ comment.createdByName ?? 'Another user' }}</strong>
            <time :datetime="comment.createdAt">{{ formatDateTime(comment.createdAt) }}</time>
            <span>
              Case
              <RouterLink :to="{ name: 'case', params: { id: comment.caseId } }">{{ comment.caseNumber }}</RouterLink>
            </span>
            <span v-if="comment.taskNumber !== null">Task {{ comment.taskNumber }}</span>
          </p>
          <p class="comments__text">
            {{ comment.commentText }}
          </p>
        </li>
      </ol>
      <p
        v-if="list.moreError.value !== null"
        role="alert"
      >
        {{ list.moreError.value.title }}
      </p>
      <button
        v-if="list.hasMore.value"
        type="button"
        class="button"
        :disabled="list.loadingMore.value"
        @click="list.loadMore"
      >
        Load more
      </button>
    </ViewState>
  </section>
</template>

<style scoped>
.panel-title {
  margin: 0 0 0.75rem;
  font-size: 1.125rem;
}

.comments {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.comments__entry {
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.comments__entry p {
  margin: 0;
  overflow-wrap: anywhere;
}

.comments__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 0.75rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.comments__meta strong {
  color: var(--text-primary);
}

.comments__text {
  margin-top: 0.25rem;
  white-space: pre-wrap;
}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue'
import FormField from '../../components/FormField.vue'
import ToastMessage from '../../components/ToastMessage.vue'
import ViewState from '../../components/ViewState.vue'
import { useUnsavedChanges } from '../../composables/unsavedChanges'
import { asApiError } from '../../composables/useApiQuery'
import { useKeysetList } from '../../composables/useKeysetList'
import { useSessionStore } from '../../stores/session'
import { formatDateTime } from '../admin/format'
import { addComment, listComments, refusalMessage, type CommentView } from './caseDetailApi'

/**
 * The Comments tab (E04-R09, FR04.11): newest first, each stamped with its author and the date and time. A
 * comment is added with `case.update` and is never edited or removed.
 */
const props = defineProps<{
  caseId: string
  /** Names an author the API gave no name for. */
  userName: (id: string | null) => string
  /** True for a Cancelled case, to which no comment is added (E04-R17). */
  cancelled?: boolean
}>()

/** `changed`: a comment was added, so the tab's count is out of date. */
const emit = defineEmits<{ changed: [] }>()

const session = useSessionStore()
const list = useKeysetList<CommentView>((cursor, signal) => listComments(props.caseId, cursor, signal), [], { refusal: 'inline' })

const canAdd = computed(() => !props.cancelled && session.hasAnyPermission('case.update'))
const text = ref('')
useUnsavedChanges(() => canAdd.value && text.value.trim() !== '')
const saving = ref(false)
const failure = ref<string | null>(null)
const fieldErrors = ref<string[]>([])

async function submit(): Promise<void> {
  const value = text.value.trim()
  if (value === '' || saving.value) {
    return
  }
  saving.value = true
  failure.value = null
  fieldErrors.value = []
  try {
    await addComment(props.caseId, value)
    text.value = ''
    emit('changed')
    await list.reload()
  } catch (caught) {
    const error = asApiError(caught)
    fieldErrors.value = error.fieldErrors['commentText'] ?? []
    failure.value = fieldErrors.value.length === 0 ? refusalMessage(error) : null
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section aria-labelledby="case-comments-title">
    <h2
      id="case-comments-title"
      class="panel-title"
    >
      Comments
    </h2>
    <form
      v-if="canAdd"
      class="comment-form"
      @submit.prevent="submit"
    >
      <FormField
        v-slot="{ id, describedby, invalid }"
        label="Add a comment"
        :errors="fieldErrors"
      >
        <textarea
          :id="id"
          v-model="text"
          class="form-control"
          rows="3"
          maxlength="2000"
          :aria-describedby="describedby"
          :aria-invalid="invalid ? 'true' : undefined"
        />
      </FormField>
      <ToastMessage
        v-if="failure !== null"
        tone="danger"
        @dismiss="failure = null"
      >
        {{ failure }}
      </ToastMessage>
      <div>
        <button
          type="submit"
          class="button button--primary"
          :disabled="saving || text.trim() === ''"
        >
          Add comment
        </button>
      </div>
    </form>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.title"
      :error-status="list.error.value?.status"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      empty-message="There are no comments on this case yet."
      @retry="list.reload"
    >
      <ul class="comments">
        <li
          v-for="comment in list.items.value"
          :key="comment.id"
          class="comment"
        >
          <p class="comment__meta">
            <strong>{{ comment.createdByName ?? userName(comment.createdByUserId) }}</strong>
            <time :datetime="comment.createdAt">{{ formatDateTime(comment.createdAt) }}</time>
          </p>
          <p class="comment__text">
            {{ comment.commentText }}
          </p>
        </li>
      </ul>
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

.comment-form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.comments {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin: 0 0 1rem;
  padding: 0;
  list-style: none;
}

.comment {
  padding: 0.75rem 1rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-control);
  background: var(--bg-subtle);
}

.comment p {
  margin: 0;
}

.comment__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.comment__text {
  margin-top: 0.25rem;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>

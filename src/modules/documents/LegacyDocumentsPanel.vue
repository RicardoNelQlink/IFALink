<script setup lang="ts">
import ViewState from '../../components/ViewState.vue'
import WideTableContainer from '../../components/WideTableContainer.vue'
import { useKeysetList } from '../../composables/useKeysetList'
import { formatDay } from '../admin/format'
import { listLegacyDocuments, type LegacyDocumentSubject, type LegacyDocumentView } from './documentsApi'

/**
 * The "Legacy documents" list on the Documents tab of a case, a policy or a broker (BA rulings 5 to 7 of 11 November 2026): the
 * references to historical documents the client's document index gave for the record (for a case, its tasks' too), read-only.
 * The documents themselves are not in the system; the location says where they are held and is shown as plain text, never as a
 * link. Whoever may view the record sees the list; the API checks the permission and the scope again.
 */
const props = defineProps<{
  subject: LegacyDocumentSubject
  /** The case, policy or broker whose legacy document references are listed. */
  subjectId: string
}>()

const list = useKeysetList<LegacyDocumentView>((cursor, signal) => listLegacyDocuments(props.subject, props.subjectId, cursor, signal))
</script>

<template>
  <section
    class="legacy-documents"
    aria-labelledby="legacy-documents-title"
  >
    <h3
      id="legacy-documents-title"
      class="legacy-documents__title"
    >
      Legacy documents
    </h3>
    <p class="legacy-documents__intro">
      References to historical documents held outside IFALink, from the document index loaded at migration. They cannot be opened here.
    </p>
    <ViewState
      :state="list.state.value"
      :error-message="list.error.value?.title"
      :correlation-id="list.error.value?.correlationId ?? undefined"
      :empty-message="`There are no legacy documents on this ${subject}.`"
      @retry="list.reload"
    >
      <WideTableContainer :label="`Legacy documents of the ${subject}`">
        <table class="legacy-table">
          <caption class="sr-only">
            {{ `Legacy documents of the ${subject}` }}
          </caption>
          <thead>
            <tr>
              <th scope="col">
                Name
              </th>
              <th scope="col">
                Type
              </th>
              <th scope="col">
                Date
              </th>
              <th scope="col">
                Location
              </th>
              <th scope="col">
                Legacy reference
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="reference in list.items.value"
              :key="reference.id"
            >
              <th scope="row">
                {{ reference.fileName }}
                <span
                  v-if="reference.description !== null && reference.description !== ''"
                  class="legacy-table__note"
                >{{ reference.description }}</span>
                <span
                  v-if="subject === 'case' && reference.taskId !== null"
                  class="legacy-table__note"
                >Given for a task of this case</span>
                <span
                  v-if="reference.isAnonymised"
                  class="legacy-table__note"
                >Anonymised at the end of its retention</span>
              </th>
              <td>{{ reference.documentTypeName ?? 'Not given' }}</td>
              <td>
                <time
                  v-if="reference.documentDate !== null"
                  :datetime="reference.documentDate"
                >{{ formatDay(reference.documentDate) }}</time>
                <span v-else>Not given</span>
              </td>
              <td class="legacy-table__location">
                {{ reference.location }}
              </td>
              <td>{{ reference.legacyReference }}</td>
            </tr>
          </tbody>
        </table>
      </WideTableContainer>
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
        Load more legacy documents
      </button>
    </ViewState>
  </section>
</template>

<style scoped>
.legacy-documents {
  margin-top: 1.5rem;
}

.legacy-documents__title {
  margin: 0 0 0.25rem;
  font-size: 1rem;
}

.legacy-documents__intro {
  margin: 0 0 0.75rem;
  color: var(--text-secondary);
  font-size: 0.8125rem;
}

.legacy-table {
  width: 100%;
  border-collapse: collapse;
}

.legacy-table th,
.legacy-table td {
  padding: 0.625rem 0.5rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
  vertical-align: middle;
}

.legacy-table thead th {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 0.8125rem;
  text-transform: uppercase;
}

.legacy-table tbody th {
  overflow-wrap: anywhere;
  font-weight: 600;
}

.legacy-table__location {
  overflow-wrap: anywhere;
}

.legacy-table__note {
  display: block;
  color: var(--text-secondary);
  font-size: 0.8125rem;
  font-weight: 400;
}
</style>

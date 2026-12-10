<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import TextInput from '../../../components/TextInput.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { useAction } from './common'
import { loadFolderPattern, saveFolderPattern } from './retention'

/**
 * Document storage: the folder pattern new uploads are named by (E10-R02). Existing documents keep
 * the names they were stored under; the API validates the pattern and the browser only offers it. Saving needs the reason
 * for the change (BA ruling 2 November 2026, IFALink-k8a). The tokens the API accepts are listed in a table with what each
 * stands for and an example (Figma frame 42h), under the names E10-R02 gives them.
 */
const query = useApiQuery((signal) => loadFolderPattern(signal))
const action = useAction(() => 'folder pattern')
const pattern = ref('')
const reason = ref('')

watch(
  () => query.data.value,
  (value) => {
    if (value !== null) {
      pattern.value = value.pattern
    }
  },
  { immediate: true },
)

useUnsavedChanges(() => query.data.value !== null && (pattern.value !== query.data.value.pattern || reason.value !== ''))

async function save(): Promise<void> {
  const current = query.data.value
  if (current === null) {
    return
  }
  const result = await action.run(() => saveFolderPattern(current.version, pattern.value, reason.value), 'The folder pattern was saved. Existing documents keep their names.')
  if (result !== undefined) {
    query.data.value = result.value
    pattern.value = result.value.pattern
    reason.value = ''
  }
}

/** What each token of E10-R02 stands for, with an example value. */
const TOKEN_MEANINGS: Readonly<Record<string, { meaning: string; example: string }>> = {
  '{branchCode}': { meaning: 'Branch code', example: 'BR001' },
  '{policy}': { meaning: 'Policy number, or the policy ID when the policy has no number', example: '004219' },
  '{caseNumber}': { meaning: 'Case number', example: 'NB-26-00431' },
  '{yyyy}': { meaning: 'Year of the upload', example: '2026' },
}

const tokenRows = computed(() =>
  (query.data.value?.tokens ?? []).map((token) => ({ token, meaning: TOKEN_MEANINGS[token]?.meaning ?? '–', example: TOKEN_MEANINGS[token]?.example ?? '–' })),
)

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}
</script>

<template>
  <section
    class="stack"
    aria-labelledby="storage-heading"
  >
    <h2 id="storage-heading">
      Document storage: folder pattern
    </h2>
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="No folder pattern is available."
      @retry="query.reload"
    >
      <div
        v-if="query.data.value !== null"
        class="stack"
      >
        <ActionNotice
          :notice="action.notice.value"
          @dismiss="action.reset"
          @reload="reload"
        />
        <form
          class="stack"
          novalidate
          aria-label="Document folder pattern"
          @submit.prevent="save"
        >
          <TextInput
            v-model="pattern"
            label="Folder pattern for new uploads"
            required
            :maxlength="200"
            :hint="`Applies to new uploads only. Documents already stored keep their folder; nothing is moved.${query.data.value.isDefault ? ' The default pattern applies.' : ''}`"
            name="pattern"
            :errors="action.errorsOf('pattern')"
          />
          <div class="stack tokens">
            <h3 id="storage-tokens-heading">
              Tokens
            </h3>
            <p class="hint">
              Build the pattern from the tokens below and fixed text, separated by /. A document with no policy is stored under
              broker/ and the broker code, or failing that case/ and the case number, in place of the policy.
            </p>
            <div class="table-scroll">
              <table aria-labelledby="storage-tokens-heading">
                <thead>
                  <tr>
                    <th scope="col">
                      Token
                    </th>
                    <th scope="col">
                      Meaning
                    </th>
                    <th scope="col">
                      Example
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in tokenRows"
                    :key="row.token"
                  >
                    <td><code>{{ row.token }}</code></td>
                    <td>{{ row.meaning }}</td>
                    <td>{{ row.example }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <ChangeReasonField
            v-model="reason"
            :errors="action.errorsOf('reason')"
          />
          <div>
            <button
              type="submit"
              class="button button--primary"
              :disabled="action.busy.value"
            >
              {{ action.busy.value ? 'Saving' : 'Save folder pattern' }}
            </button>
          </div>
        </form>
      </div>
    </ViewState>
  </section>
</template>

<style scoped>
.tokens h3 {
  margin: 0;
  font-size: 1rem;
}

.tokens table {
  width: 100%;
  border-collapse: collapse;
}

.tokens th,
.tokens td {
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--border-default);
  text-align: left;
}

.tokens th {
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.table-scroll {
  overflow-x: auto;
}
</style>

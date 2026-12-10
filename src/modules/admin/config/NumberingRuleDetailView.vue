<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import PageHeader from '../../../components/PageHeader.vue'
import StatusPill from '../../../components/StatusPill.vue'
import TextInput from '../../../components/TextInput.vue'
import ViewState from '../../../components/ViewState.vue'
import { useUnsavedChanges } from '../../../composables/unsavedChanges'
import { useApiQuery } from '../../../composables/useApiQuery'
import ActionNotice from './ActionNotice.vue'
import ChangeReasonField from './ChangeReasonField.vue'
import { humanise, single, useAction } from './common'
import { draftOf, fixedFormatOf, hasFixedFormat, isEditable, loadRule, MEMBERSHIP, POLICY, saveRule, type RuleDraft } from './numbering'

/**
 * One numbering rule: prefix, padding and next value, or the membership starting value (which can
 * never be decreased), with the number the rule issues next. The policy ID and the membership number
 * have a fixed format, shown and not edited; once a rule has issued numbers only its padding may change
 * (BA ruling 3 November 2026, IFALink-kav). The API refuses anything else and a stale version; the
 * refusal is shown as it comes. Every change carries the reason for it; the change history is on the
 * numbering rules screen (BA ruling 2 November 2026, IFALink-k7b).
 */
const route = useRoute()
const id = computed(() => single(route.params['id']))
const query = useApiQuery((signal) => loadRule(id.value, signal), { watch: [id] })
const action = useAction(() => 'numbering rule')
const rule = computed(() => query.data.value)
const draft = ref<RuleDraft>({ prefix: '', padding: '', nextValue: '', startingValue: '' })
const reason = ref('')
const isMembership = computed(() => rule.value?.entityType === MEMBERSHIP)
const isPolicy = computed(() => rule.value?.entityType === POLICY)
const isFixed = computed(() => rule.value !== null && hasFixedFormat(rule.value))
const editable = computed(() => rule.value !== null && isEditable(rule.value))
useUnsavedChanges(() => editable.value && rule.value !== null && JSON.stringify([draft.value, reason.value]) !== JSON.stringify([draftOf(rule.value), '']))
const title = computed(() => (rule.value === null ? 'Numbering rule' : humanise(rule.value.entityType)))

watch(rule, (value) => {
  if (value !== null) {
    draft.value = draftOf(value)
  }
})

async function save(): Promise<void> {
  const current = rule.value
  if (current === null) {
    return
  }
  const result = await action.run(() => saveRule(current, draft.value, reason.value), 'The numbering rule was saved.')
  if (result !== undefined) {
    reason.value = ''
    query.data.value = result.value
  }
}

async function reload(): Promise<void> {
  action.reset()
  await query.reload()
}
</script>

<template>
  <PageHeader
    :title="title"
    show-back
    back-fallback="/admin/numbering"
    :breadcrumb="[{ label: 'Administration', to: '/admin' }, { label: 'Numbering rules', to: '/admin/numbering' }, { label: title }]"
  >
    <template #actions>
      <StatusPill
        v-if="rule !== null"
        :status="rule.isLocked ? 'Locked' : 'Open'"
        :tone="rule.isLocked ? 'warning' : 'success'"
      />
    </template>
  </PageHeader>
  <div class="page-body">
    <ViewState
      :state="query.state.value"
      :error-message="query.error.value?.status === 404 ? 'This numbering rule does not exist.' : query.error.value?.title"
      :correlation-id="query.error.value?.correlationId ?? undefined"
      empty-message="This numbering rule could not be found."
      @retry="query.reload"
    >
      <div
        v-if="rule !== null"
        class="stack"
      >
        <ActionNotice
          :notice="action.notice.value"
          @dismiss="action.reset"
          @reload="reload"
        />
        <p class="next">
          The next number issued will be <strong>{{ rule.nextNumber ?? 'set when the starting value is chosen' }}</strong>.
        </p>
        <dl
          v-if="isFixed"
          class="format"
        >
          <div>
            <dt>Format</dt>
            <dd>{{ fixedFormatOf(rule) }} (fixed)</dd>
          </div>
        </dl>
        <p
          v-if="rule.isLocked"
          class="hint"
        >
          {{
            isFixed
              ? 'Numbers have been issued from this rule, so it can no longer be changed.'
              : 'Numbers have been issued from this rule, so only its padding can be changed; its prefix and next value stay as they are, so no number is ever issued twice.'
          }}
        </p>
        <form
          class="stack"
          novalidate
          aria-label="Numbering rule"
          @submit.prevent="save"
        >
          <div class="form-grid">
            <template v-if="isMembership">
              <TextInput
                v-model="draft.startingValue"
                label="Starting value"
                hint="Set once; it can never be decreased."
                name="startingValue"
                :errors="action.errorsOf('startingValue')"
                :disabled="rule.isLocked"
              />
            </template>
            <template v-else-if="isPolicy">
              <TextInput
                v-model="draft.nextValue"
                label="Next value"
                name="nextValue"
                :errors="action.errorsOf('nextValue')"
                :disabled="rule.isLocked"
              />
            </template>
            <template v-else>
              <TextInput
                v-model="draft.prefix"
                label="Prefix"
                hint="Up to 10 letters, digits or - / _ ."
                :maxlength="10"
                name="prefix"
                :errors="action.errorsOf('prefix')"
                :disabled="rule.isLocked"
              />
              <TextInput
                v-model="draft.padding"
                label="Padding"
                hint="Digits the number is padded to with zeros."
                name="padding"
                :errors="action.errorsOf('padding')"
              />
              <TextInput
                v-model="draft.nextValue"
                label="Next value"
                name="nextValue"
                :errors="action.errorsOf('nextValue')"
                :disabled="rule.isLocked"
              />
            </template>
          </div>
          <ChangeReasonField
            v-if="editable"
            v-model="reason"
            :errors="action.errorsOf('reason')"
          />
          <div v-if="editable">
            <button
              type="submit"
              class="button button--primary"
              :disabled="action.busy.value"
            >
              {{ action.busy.value ? 'Saving' : 'Save changes' }}
            </button>
          </div>
        </form>
      </div>
    </ViewState>
  </div>
</template>

<style scoped>
.next,
.hint,
.format {
  margin: 0;
}

.format dt {
  color: var(--text-secondary);
  font-size: 0.875rem;
}

.format dd {
  margin: 0;
  font-weight: 600;
}

.hint {
  color: var(--text-secondary);
}
</style>

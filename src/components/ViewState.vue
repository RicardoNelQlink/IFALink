<script setup lang="ts">
/**
 * The four view states every data view has (frontend standard): loading, error, empty, data.
 * The default slot is the data state; the `empty-note` slot holds a note shown under the empty message (for example the
 * date a report's figures are as at), and the `empty-action` slot the next action, if any.
 *
 * The loading state has the shape of what replaces it (IFALink-qe02): the `loading` slot, or else the `placeholder` prop
 * (`lines`, the default card of two bars; `record`, sections of label and value pairs; `cards`, a grid of figure cards).
 * The slot wins. Every placeholder is hidden from assistive technology; the status and the "Loading" text stay.
 */
export type ViewStateName = 'loading' | 'error' | 'empty' | 'data'

export type ViewStatePlaceholder =
  | { shape: 'lines' }
  | { shape: 'record'; sections?: number; fields?: number }
  | { shape: 'cards'; cards?: number }

withDefaults(
  defineProps<{
    state: ViewStateName
    /** Plain-language description of what failed. */
    errorMessage?: string
    /** Correlation identifier from the problem details, shown so support can find the request. */
    correlationId?: string
    /**
     * The HTTP status of the failure. A refusal (403) or a missing record (404) is shown as its own message in
     * place, without a retry; any other failure keeps the generic error with a retry.
     */
    errorStatus?: number
    /** Why there is nothing to show. */
    emptyMessage?: string
    /** The shape of the loading state when no `loading` slot is given. */
    placeholder?: ViewStatePlaceholder
  }>(),
  {
    placeholder: () => ({ shape: 'lines' }),
    errorMessage: undefined,
    errorStatus: undefined,
    correlationId: undefined,
    emptyMessage: 'There is nothing to show here yet.',
  },
)

const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div
    v-if="state === 'loading' && $slots.loading"
    class="view-state-shape"
    role="status"
    aria-busy="true"
  >
    <span class="view-state__sr">Loading</span>
    <slot name="loading" />
  </div>

  <div
    v-else-if="state === 'loading' && placeholder.shape === 'record'"
    class="view-state-shape"
    role="status"
    aria-busy="true"
  >
    <span class="view-state__sr">Loading</span>
    <div
      class="view-state__sections"
      aria-hidden="true"
    >
      <div
        v-for="section in placeholder.sections ?? 2"
        :key="section"
        class="view-state__section"
        aria-hidden="true"
      >
        <span
          class="view-state__skeleton view-state__skeleton--heading"
          aria-hidden="true"
        />
        <div class="view-state__fields">
          <div
            v-for="field in placeholder.fields ?? 6"
            :key="field"
            class="view-state__field"
            aria-hidden="true"
          >
            <span
              class="view-state__skeleton view-state__skeleton--label"
              aria-hidden="true"
            />
            <span
              class="view-state__skeleton view-state__skeleton--value"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>
    </div>
  </div>

  <div
    v-else-if="state === 'loading' && placeholder.shape === 'cards'"
    class="view-state-shape"
    role="status"
    aria-busy="true"
  >
    <span class="view-state__sr">Loading</span>
    <div
      class="view-state__cards"
      aria-hidden="true"
    >
      <div
        v-for="card in placeholder.cards ?? 4"
        :key="card"
        class="view-state__card"
        aria-hidden="true"
      >
        <span
          class="view-state__skeleton view-state__skeleton--title"
          aria-hidden="true"
        />
        <span
          class="view-state__skeleton view-state__skeleton--figure"
          aria-hidden="true"
        />
      </div>
    </div>
  </div>

  <div
    v-else-if="state === 'loading'"
    class="view-state view-state--loading"
    role="status"
    aria-busy="true"
  >
    <span class="view-state__sr">Loading</span>
    <span
      class="view-state__skeleton"
      aria-hidden="true"
    />
    <span
      class="view-state__skeleton view-state__skeleton--short"
      aria-hidden="true"
    />
  </div>

  <div
    v-else-if="state === 'error' && (errorStatus === 403 || errorStatus === 404)"
    class="view-state view-state--refused"
    role="status"
  >
    <p class="view-state__message">
      {{ errorMessage ?? (errorStatus === 403 ? 'You do not have permission to see this.' : 'This could not be found.') }}
    </p>
    <p
      v-if="correlationId"
      class="view-state__reference"
    >
      Reference: <code>{{ correlationId }}</code>
    </p>
  </div>

  <div
    v-else-if="state === 'error'"
    class="view-state view-state--error"
    role="alert"
  >
    <p class="view-state__message">
      {{ errorMessage ?? 'Something went wrong while loading this page.' }}
    </p>
    <p
      v-if="correlationId"
      class="view-state__reference"
    >
      Reference: <code>{{ correlationId }}</code>
    </p>
    <button
      type="button"
      class="button button--primary"
      @click="emit('retry')"
    >
      Try again
    </button>
  </div>

  <div
    v-else-if="state === 'empty'"
    class="view-state view-state--empty"
  >
    <p class="view-state__message">
      {{ emptyMessage }}
    </p>
    <slot name="empty-note" />
    <slot name="empty-action" />
  </div>

  <slot v-else />
</template>

<style scoped>
.view-state {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  align-items: flex-start;
  padding: 1.5rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-subtle);
  color: var(--text-primary);
}

.view-state--error {
  border-color: var(--status-danger);
  background: var(--status-danger-soft);
}

.view-state__message,
.view-state__reference {
  margin: 0;
}

.view-state--empty .view-state__message {
  color: var(--text-secondary);
}

.view-state__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.view-state__skeleton {
  display: block;
  width: 100%;
  height: 1rem;
  border-radius: var(--radius-control);
  background: var(--border-default);
  animation: view-state-pulse 1.4s ease-in-out infinite;
}

.view-state__skeleton--short {
  width: 60%;
}

.view-state__skeleton--heading {
  width: 30%;
  height: 1.25rem;
}

.view-state__skeleton--label {
  width: 40%;
  height: 0.75rem;
}

.view-state__skeleton--value {
  width: 70%;
}

.view-state__skeleton--title {
  width: 60%;
  height: 0.875rem;
}

.view-state__skeleton--figure {
  width: 40%;
  height: 2.1rem;
}

.view-state__sections {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.view-state__section,
.view-state__card {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.25rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.view-state__fields {
  display: grid;
  gap: 0.75rem 1rem;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.view-state__field {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.view-state__cards {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
}

.view-state__card {
  gap: 0.5rem;
}

@keyframes view-state-pulse {
  50% {
    opacity: 0.5;
  }
}

@media (prefers-reduced-motion: reduce) {
  .view-state__skeleton {
    animation: none;
  }
}
</style>

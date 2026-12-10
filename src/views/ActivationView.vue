<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ApiError, useApi } from '../api/client'
import {
  ACTIVATION_PATH,
  readPendingActivation,
  writePendingActivation,
} from '../auth/activation'
import { useAuth } from '../auth/auth'
import ViewState from '../components/ViewState.vue'
import { clearSignInState } from '../session/signOut'
import { useSessionStore } from '../stores/session'

/**
 * Where the invitation link lands (E01-R15). The user confirms, signs in (or signs up) through
 * Entra, and on return the token is posted to `POST /api/activation`, which binds the identity to
 * the invited user and activates the account. An expired, withdrawn or used link shows the API's
 * message and changes nothing.
 */
type ActivationState = 'ready' | 'activating' | 'refused' | 'wrong-account' | 'no-email' | 'error' | 'no-link'

const router = useRouter()
const session = useSessionStore()

const state = ref<ActivationState>('ready')
const message = ref('')
const correlationId = ref<string | undefined>(undefined)
const redirecting = ref(false)
const switching = ref(false)

/** The API refuses the link for good: expired, withdrawn, used, invalid or bound to someone else. */
function isFinalRefusal(error: ApiError): boolean {
  return error.status === 400 || error.status === 404 || error.status === 409
}

async function activate(token: string): Promise<void> {
  state.value = 'activating'
  try {
    await useApi().post<undefined>('/api/activation', { token })
    clearSignInState()
    // The profile is loaded afresh, and the first screen is the user's landing screen.
    session.clear()
    session.expectLanding()
    await router.replace('/')
  } catch (caught) {
    if (caught instanceof ApiError && caught.handled) {
      return
    }
    // Nothing is bound or used up by these two refusals: the invitation stays open for the right account.
    if (caught instanceof ApiError && caught.status === 403 && caught.code === 'activation.email-mismatch') {
      state.value = 'wrong-account'
      return
    }
    if (caught instanceof ApiError && caught.status === 403 && caught.code === 'activation.email-missing') {
      state.value = 'no-email'
      return
    }
    if (caught instanceof ApiError && isFinalRefusal(caught)) {
      clearSignInState()
      state.value = 'refused'
      message.value = caught.title
      return
    }
    state.value = 'error'
    message.value =
      caught instanceof ApiError && caught.status === 429
        ? caught.title
        : 'Your account could not be activated just now. Try again.'
    correlationId.value = caught instanceof ApiError ? (caught.correlationId ?? undefined) : undefined
  }
}

async function continueWithMicrosoft(): Promise<void> {
  const pending = readPendingActivation()
  if (pending === null) {
    state.value = 'no-link'
    return
  }
  writePendingActivation({ ...pending, confirmed: true })
  redirecting.value = true
  try {
    await useAuth().signIn({ returnTo: ACTIVATION_PATH, prompt: 'select_account' })
  } catch {
    redirecting.value = false
    state.value = 'error'
    message.value = 'The sign-in page could not be opened. Check your connection and try again.'
  }
}

/** Drops this tab's sign-in and opens the Microsoft account chooser; the invitation stays pending. */
async function switchAccount(): Promise<void> {
  const pending = readPendingActivation()
  if (pending === null) {
    state.value = 'no-link'
    return
  }
  writePendingActivation({ ...pending, confirmed: true })
  switching.value = true
  try {
    await useAuth().forget()
    await useAuth().signIn({ returnTo: ACTIVATION_PATH, prompt: 'select_account' })
  } catch {
    switching.value = false
    state.value = 'error'
    message.value = 'The sign-in page could not be opened. Check your connection and try again.'
  }
}

function retry(): void {
  const pending = readPendingActivation()
  if (pending === null) {
    state.value = 'no-link'
  } else if (useAuth().isSignedIn() && pending.confirmed) {
    void activate(pending.token)
  } else {
    state.value = 'ready'
  }
}

onMounted(() => {
  const pending = readPendingActivation()
  if (pending === null) {
    state.value = 'no-link'
  } else if (pending.confirmed && useAuth().isSignedIn()) {
    void activate(pending.token)
  }
})
</script>

<template>
  <main class="activation">
    <section
      class="activation__card"
      aria-labelledby="activation-title"
    >
      <h1
        id="activation-title"
        class="activation__title"
      >
        Activate your account
      </h1>

      <template v-if="state === 'ready'">
        <p>
          You have been invited to IFALink. Continue to sign in with Microsoft, or create your sign-in if
          this is your first time, and your account is activated.
        </p>
        <button
          type="button"
          class="button button--primary"
          :disabled="redirecting"
          @click="continueWithMicrosoft"
        >
          {{ redirecting ? 'Opening sign-in…' : 'Continue with Microsoft' }}
        </button>
      </template>

      <ViewState
        v-else-if="state === 'activating'"
        state="loading"
      />

      <ViewState
        v-else-if="state === 'error'"
        state="error"
        :error-message="message"
        :correlation-id="correlationId"
        @retry="retry"
      />

      <template v-else-if="state === 'wrong-account'">
        <p
          class="activation__notice"
          role="alert"
        >
          This invitation was sent to a different e-mail address. Sign in with the account for the address
          the invitation was sent to.
        </p>
        <button
          type="button"
          class="button button--primary"
          :disabled="switching"
          @click="switchAccount"
        >
          {{ switching ? 'Opening sign-in…' : 'Sign in with another account' }}
        </button>
      </template>

      <p
        v-else-if="state === 'no-email'"
        class="activation__notice"
        role="alert"
      >
        Your account did not provide an e-mail address, so the invitation cannot be matched to it. Contact
        your administrator.
      </p>

      <template v-else-if="state === 'refused'">
        <p
          class="activation__notice"
          role="alert"
        >
          {{ message }}
        </p>
        <RouterLink to="/sign-in">
          Go to sign in
        </RouterLink>
      </template>

      <template v-else>
        <ViewState
          state="empty"
          empty-message="There is no invitation to activate. Open the link from your invitation again, or sign in if your account is already active."
        >
          <template #empty-action>
            <RouterLink to="/sign-in">
              Go to sign in
            </RouterLink>
          </template>
        </ViewState>
      </template>
    </section>
  </main>
</template>

<style scoped>
.activation {
  display: grid;
  min-height: 100vh;
  place-items: center;
  padding: 2rem var(--page-gutter);
}

.activation__card {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  align-items: flex-start;
  width: 100%;
  max-width: 32rem;
  padding: 2rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.activation__card p {
  margin: 0;
}

.activation__title {
  margin: 0;
  font-size: 1.5rem;
}

.activation__notice {
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-danger);
  border-radius: var(--radius-control);
  background: var(--status-danger-soft);
}
</style>

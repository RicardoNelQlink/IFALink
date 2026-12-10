<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useApi } from '../api/client'
import { useAuth } from '../auth/auth'
import ThemeToggle from '../components/ThemeToggle.vue'
import { takeNotice, type SignInNotice } from '../session/signOut'
import { useBrandingStore } from '../stores/branding'
import { hostBrandingPath } from '../stores/startupBranding'
import { brandingFromTenant, type TenantBrandingView } from '../stores/tenantBranding'

/**
 * The public sign-in page (E01 section 8). Before anyone signs in it shows the branding of the
 * tenant this host name belongs to (OI-23, `GET /api/branding`); with none, or if it cannot be
 * read, the neutral IFALink branding. The host name chooses this page's branding only: after
 * sign-in the tenant comes from the user record.
 */
const branding = useBrandingStore()
const route = useRoute()

type BrandingState = 'loading' | 'tenant' | 'neutral'

const brandingState = ref<BrandingState>('loading')
const notice = ref<SignInNotice | null>(null)
const redirecting = ref(false)
const failed = ref(false)

const NOTICES: Record<SignInNotice, string> = {
  idle: 'You were signed out because there was no activity for a while.',
  'signed-out': 'You have signed out.',
  expired:
    'Your session has ended and signing in again did not start a new one. Sign in again; if this keeps happening, contact your support team.',
  inactive:
    'Your account is not active. Ask your System Administrator if you think it should be. Records you created are kept; nothing has been deleted.',
  suspended: "Your organisation's access is suspended.",
  deactivated: "Your organisation's access has been deactivated.",
  unknown:
    'The account you signed in with is not linked to an IFALink user. IFALink accounts are created by invitation only: open the link in your invitation or sign in with the account it was sent to, or ask your System Administrator to invite you.',
  failed: 'Signing in did not complete. Try again.',
}

const noticeText = computed(() => (notice.value === null ? null : NOTICES[notice.value]))
/** After a refusal of the identity itself (frames 01d and 01f), the button offers another account. */
const refusedIdentity = computed(() => notice.value === 'unknown' || notice.value === 'inactive')
const markText = computed(() => branding.productLabel.slice(0, 2).toUpperCase())

function returnTo(): string | undefined {
  const value = route.query['returnTo']
  return typeof value === 'string' ? value : undefined
}

async function loadBranding(): Promise<void> {
  try {
    const view = await useApi().get<TenantBrandingView>(
      hostBrandingPath(window.location.hostname),
      { anonymous: true },
    )
    branding.apply(brandingFromTenant(view))
    brandingState.value = 'tenant'
  } catch {
    // No branding for this host name, or the API is unreachable: the neutral branding is shown.
    branding.clear()
    brandingState.value = 'neutral'
  }
}

async function signIn(): Promise<void> {
  redirecting.value = true
  failed.value = false
  // After a refusal for the identity, let the user choose another account.
  const chooseAccount = notice.value === 'unknown' || notice.value === 'inactive' || notice.value === 'failed' || notice.value === 'expired'
  try {
    await useAuth().signIn({ returnTo: returnTo() ?? '/', ...(chooseAccount ? { prompt: 'select_account' as const } : {}) })
  } catch {
    redirecting.value = false
    failed.value = true
  }
}

onMounted(() => {
  notice.value = takeNotice()
  void loadBranding()
})
</script>

<template>
  <div class="sign-in">
    <header class="sign-in__bar">
      <span class="sign-in__brand">
        <span
          class="sign-in__mark"
          aria-hidden="true"
        >{{ markText }}</span>
        <span class="sign-in__product">{{ branding.productLabel }}</span>
      </span>
      <ThemeToggle />
    </header>

    <main class="sign-in__main">
      <section
        class="sign-in__card"
        aria-labelledby="sign-in-title"
        :aria-busy="brandingState === 'loading'"
      >
        <h1
          id="sign-in-title"
          class="sign-in__title"
        >
          <template v-if="brandingState === 'loading'">
            Sign in
          </template>
          <template v-else>
            Sign in to {{ branding.productLabel }}
          </template>
        </h1>
        <p class="sign-in__subtitle">
          Unified Admin
        </p>

        <p
          v-if="noticeText !== null"
          class="sign-in__notice"
          role="status"
        >
          {{ noticeText }}
        </p>
        <p
          v-if="failed"
          class="sign-in__notice sign-in__notice--error"
          role="alert"
        >
          The sign-in page could not be opened. Check your connection and try again.
        </p>

        <button
          type="button"
          class="button button--primary sign-in__button"
          :disabled="redirecting"
          @click="signIn"
        >
          {{ redirecting ? 'Opening sign-in…' : refusedIdentity ? 'Sign in with another account' : 'Sign in' }}
        </button>
        <p class="sign-in__help">
          You sign in with Microsoft. IFALink never asks for or stores your password.
        </p>
        <p class="sign-in__help">
          Need help? Contact your System Administrator.
        </p>
      </section>
    </main>
  </div>
</template>

<style scoped>
.sign-in {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.sign-in__bar {
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
  min-height: var(--banner-height);
  padding: 0 1.5rem;
  background: var(--bg-nav);
  color: var(--text-on-nav);
}

.sign-in__brand {
  display: flex;
  gap: 0.625rem;
  align-items: center;
  font-weight: 700;
}

.sign-in__mark {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: var(--radius-control);
  background: var(--accent-primary);
  color: var(--text-on-accent);
  font-size: 0.8125rem;
}

.sign-in__main {
  display: grid;
  flex: 1;
  place-items: center;
  padding: 2rem var(--page-gutter);
}

.sign-in__card {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
  max-width: 26rem;
  padding: 2rem;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.sign-in__title {
  margin: 0;
  font-size: 1.5rem;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.sign-in__subtitle {
  margin: -0.5rem 0 0;
  color: var(--text-secondary);
}

.sign-in__notice {
  margin: 0;
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-info);
  border-radius: var(--radius-control);
  background: var(--status-info-soft);
  color: var(--text-primary);
}

.sign-in__notice--error {
  border-color: var(--status-danger);
  background: var(--status-danger-soft);
}

.sign-in__button {
  padding: 0.75rem 1rem;
  font-weight: 600;
}

.sign-in__button:disabled {
  cursor: progress;
}

.sign-in__help {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>

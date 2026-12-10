<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import { roleLabel } from '../modules/admin/roles'
import { useSessionStore } from '../stores/session'

/**
 * The not-permitted view. A tenant user refused the Admin Portal (`tenant.manage`, E01-R32) arrives with
 * `area=admin-portal` and sees frame 01g: the Admin Portal is for Super Users only, the attempt is recorded in the audit
 * trail (the guard has reported it), and the way back is IFALink itself.
 */
const route = useRoute()
const session = useSessionStore()

/** The query value the guard sets for a refused Admin Portal screen. */
const ADMIN_PORTAL = 'admin-portal'

const adminPortal = computed(() => route.query['area'] === ADMIN_PORTAL)

const signedInAs = computed(() => {
  const me = session.me
  if (me === null || me.displayName === '') {
    return null
  }
  const roles = me.roles.map(roleLabel).join(', ')
  return roles === '' ? me.displayName : `${me.displayName} (${roles})`
})
</script>

<template>
  <template v-if="adminPortal">
    <div class="page-body refused">
      <section
        class="card refused__card"
        aria-labelledby="refused-title"
      >
        <h1
          id="refused-title"
          class="refused__title"
        >
          IFALink Admin Portal
        </h1>
        <div
          class="refused__notice"
          role="alert"
        >
          <p class="refused__heading">
            You do not have access to the Admin Portal
          </p>
          <p>
            The Admin Portal is for Super Users only.
            <template v-if="signedInAs !== null">
              You are signed in as {{ signedInAs }}.
            </template>
            The attempt is recorded in the audit trail.
          </p>
        </div>
        <RouterLink
          class="button button--primary refused__button"
          to="/"
        >
          Go to IFALink
        </RouterLink>
        <p class="refused__help">
          If you need platform administration, ask a Super User.
        </p>
      </section>
    </div>
  </template>
  <template v-else>
    <PageHeader
      title="Not permitted"
      show-back
      back-fallback="/"
    />
    <div class="page-body">
      <p>You do not have permission to open this page. Ask your administrator if you think you should.</p>
    </div>
  </template>
</template>

<style scoped>
.refused {
  display: grid;
  place-items: center;
}

.refused__card {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
  max-width: 28rem;
}

.refused__title {
  margin: 0;
  font-size: 1.5rem;
  line-height: 1.25;
}

.refused__notice {
  padding: 0.75rem 1rem;
  border: 1px solid var(--status-danger);
  border-left-width: 4px;
  border-radius: var(--radius-control);
  background: var(--status-danger-soft);
  color: var(--text-primary);
}

.refused__notice p {
  margin: 0;
}

.refused__heading {
  font-weight: 600;
}

.refused__button {
  justify-content: center;
  text-align: center;
}

.refused__help {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.875rem;
}
</style>

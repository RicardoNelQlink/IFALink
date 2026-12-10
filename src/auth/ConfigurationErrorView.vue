<script setup lang="ts">
/**
 * Shown instead of the application when the sign-in configuration is missing or invalid: the
 * application never starts a sign-in it could not complete safely (fail closed). It lists the
 * settings that need attention, never their values.
 */
defineProps<{ problems: string[] }>()
</script>

<template>
  <main class="config-error">
    <section
      class="config-error__card"
      role="alert"
      aria-labelledby="config-error-title"
    >
      <h1
        id="config-error-title"
        class="config-error__title"
      >
        IFALink is not configured
      </h1>
      <p>
        Sign-in cannot start because this installation's sign-in configuration is incomplete. Nothing
        has been sent anywhere. Ask your support team to correct the following settings:
      </p>
      <ul class="config-error__list">
        <li
          v-for="problem in problems"
          :key="problem"
        >
          <code>{{ problem }}</code>
        </li>
      </ul>
    </section>
  </main>
</template>

<style scoped>
.config-error {
  display: grid;
  min-height: 100vh;
  place-items: center;
  padding: 2rem var(--page-gutter);
}

.config-error__card {
  max-width: 40rem;
  padding: 2rem;
  border: 1px solid var(--status-danger);
  border-radius: var(--radius-card);
  background: var(--bg-surface);
}

.config-error__title {
  margin: 0 0 1rem;
  font-size: 1.5rem;
}

.config-error__list {
  margin: 1rem 0 0;
  padding-left: 1.25rem;
}

.config-error__list code {
  overflow-wrap: anywhere;
}
</style>

<script setup lang="ts">
import PageHeader from '../components/PageHeader.vue'
</script>

<template>
  <PageHeader title="Page not found" />
  <div class="page-body">
    <p>The page you asked for does not exist.</p>
    <RouterLink to="/">
      Go to the dashboard
    </RouterLink>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import PageHeader from '../components/PageHeader.vue'
import ViewState from '../components/ViewState.vue'

/** Stands in for a module's screen until the work item that builds it arrives. */
const route = useRoute()
const title = computed(() => route.meta.title ?? 'IFALink')
</script>

<template>
  <PageHeader :title="title" />
  <div class="page-body">
    <ViewState
      state="empty"
      empty-message="This area is not built yet. Its screens arrive with the work items that build them."
    />
  </div>
</template>

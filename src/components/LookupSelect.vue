<script setup lang="ts">
import { computed } from 'vue'
import LookupMultiSelect from './LookupMultiSelect.vue'
import type { LookupNarrowing } from '../api/lookups'

/** Chooses one record from a master data list; the model is its identifier, or an empty string. */
defineProps<{
  list: string
  roleType?: string
  narrowing?: LookupNarrowing
  label: string
  hint?: string
  errors?: readonly string[]
  disabled?: boolean
  name?: string
}>()

const model = defineModel<string>({ required: true })
const many = computed({
  get: () => (model.value === '' ? [] : [model.value]),
  set: (value: string[]) => {
    model.value = value[value.length - 1] ?? ''
  },
})
</script>

<template>
  <LookupMultiSelect
    v-model="many"
    single
    :list="list"
    :role-type="roleType"
    :narrowing="narrowing"
    :label="label"
    :hint="hint"
    :errors="errors"
    :disabled="disabled"
    :name="name"
  />
</template>

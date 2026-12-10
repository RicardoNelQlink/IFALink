import { computed, type ComputedRef } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'

function single(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}

/**
 * A report's filters held in the route query, so that a report can be linked to and the browser's Back returns to it as
 * it was; `apply` puts a set of filters there (an empty value removes its name).
 */
export function useReportFilters<T extends Record<string, string>>(names: readonly (keyof T & string)[]): { filters: ComputedRef<T>; apply: (next: T) => void } {
  const route = useRoute()
  const router = useRouter()
  const filters = computed(() => Object.fromEntries(names.map((name) => [name, single(route.query[name])])) as T)

  function apply(next: T): void {
    const merged: LocationQueryRaw = { ...route.query, ...next }
    void router.replace({ query: Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== '')) })
  }

  return { filters, apply }
}

import { computed, type ComputedRef } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import type { DashboardFilters } from './dashboardsApi'

function single(value: unknown): string {
  const first: unknown = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' ? first : ''
}

/** The dashboard filters held in the route query (E11-R01), and a change that puts a patch there. */
export function useDashboardFilters(): { filters: ComputedRef<DashboardFilters>; query: (name: string) => string; change: (patch: Record<string, string>) => void } {
  const route = useRoute()
  const router = useRouter()
  const query = (name: string): string => single(route.query[name])
  const filters = computed<DashboardFilters>(() => ({
    branchId: query('branchId'),
    productProviderId: query('productProviderId'),
    caseType: query('caseType'),
    status: query('status'),
    from: query('from'),
    to: query('to'),
    sort: query('sort'),
  }))

  function change(patch: Record<string, string>): void {
    const merged: LocationQueryRaw = { ...route.query, ...patch }
    void router.replace({ query: Object.fromEntries(Object.entries(merged).filter(([, value]) => value !== '')) })
  }

  return { filters, query, change }
}

import { computed, type ComputedRef } from 'vue'
import { useRoute } from 'vue-router'
import type { BreadcrumbItem } from '../../../components/PageHeader.vue'
import { useSessionStore } from '../../../stores/session'
import { findKind, isClosedReferenceList, referenceListLabel } from './kinds'
import type { KindConfig, KindContext } from './types'

export interface KindRoute {
  kind: ComputedRef<KindConfig>
  context: ComputedRef<KindContext>
  /** The user holds the kind's permission (presentation only; the API decides every request). */
  canManage: ComputedRef<boolean>
  /** A reference list closed to new values (E09-R15): no value is added, deactivated or reactivated. */
  closedList: ComputedRef<boolean>
  /** Plural title of the list page: the reference list's own name for its values. */
  listTitle: ComputedRef<string>
  /** The breadcrumb of the list page. */
  listCrumbs: ComputedRef<BreadcrumbItem[]>
  /** The breadcrumb of a record's page (or of the create page, with its own title). */
  recordCrumbs: (name: string) => BreadcrumbItem[]
  /** The route's `id` parameter, empty on a list or create page. */
  id: ComputedRef<string>
}

function param(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** What the generic master data pages share: the kind from the route, its context and what the user may do. */
export function useKindRoute(kindId: () => string): KindRoute {
  const route = useRoute()
  const session = useSessionStore()

  const kind = computed<KindConfig>(() => {
    const found = findKind(kindId())
    if (found === undefined) {
      throw new Error(`There is no master data kind ${kindId()}.`)
    }
    return found
  })
  const context = computed<KindContext>(() => Object.fromEntries(kind.value.params.map((name) => [name, param(route.params[name])])))
  const canManage = computed(() => session.hasAnyPermission(kind.value.permission))
  const closedList = computed(() => kind.value.id === 'reference-values' && isClosedReferenceList(context.value['list'] ?? ''))
  const listTitle = computed(() => (kind.value.id === 'reference-values' ? referenceListLabel(context.value['list'] ?? '') : kind.value.heading ?? capitalise(kind.value.plural)))
  /** Administration and any list above this kind's own list. */
  const trail = computed<BreadcrumbItem[]>(() => {
    const crumbs: BreadcrumbItem[] = [{ label: 'Administration', to: '/admin' }]
    if (kind.value.id === 'reference-values') {
      crumbs.push({ label: 'Reference lists', to: '/admin/reference-lists' })
    } else if (kind.value.id === 'products') {
      crumbs.push({ label: 'Product Providers and Products', to: '/admin/providers' })
    }
    return crumbs
  })
  const listCrumbs = computed<BreadcrumbItem[]>(() => [...trail.value, { label: listTitle.value }])
  function recordCrumbs(name: string): BreadcrumbItem[] {
    const own: BreadcrumbItem =
      kind.value.parent !== undefined && kind.value.id === 'products'
        ? { label: kind.value.parent.label, to: kind.value.parent.to(context.value) }
        : { label: listTitle.value, to: kind.value.uiPath(context.value) }
    return [...trail.value, own, { label: name }]
  }
  const id = computed(() => param(route.params['id']))

  return { kind, context, canManage, closedList, listTitle, listCrumbs, recordCrumbs, id }
}

export function capitalise(text: string): string {
  return text === '' ? text : `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}

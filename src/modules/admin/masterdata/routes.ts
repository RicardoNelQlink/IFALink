import type { RouteRecordRaw } from 'vue-router'
import { GUID_PARAM } from '../../../api/path'
import { KINDS, paramPattern } from './kinds'
import type { KindConfig } from './types'

/**
 * The master data routes, generated from the kind configuration: a list, an add page and a record
 * page for each kind (a nested kind has no list of its own: its list is a section of its owner).
 * Every route is lazy-loaded and shows to the holders of the kind's permission.
 */
function pattern(kind: KindConfig): string {
  if (kind.id === 'products') {
    return `/admin/providers/${paramPattern('providerId')}/products`
  }
  if (kind.id === 'reference-values') {
    return `/admin/reference-lists/${paramPattern('list')}`
  }
  return kind.uiPath({})
}

function routesOf(kind: KindConfig): RouteRecordRaw[] {
  const base = pattern(kind)
  const meta = (title: string) => ({ title, permission: [kind.permission] })
  const props = { kindId: kind.id }
  const routes: RouteRecordRaw[] = []
  if (kind.id !== 'products') {
    routes.push({ path: base, name: `md-${kind.id}`, component: () => import('./MasterDataListView.vue'), props, meta: meta(kind.heading ?? kind.plural) })
  }
  routes.push(
    { path: `${base}/new`, name: `md-${kind.id}-new`, component: () => import('./MasterDataCreateView.vue'), props, meta: meta(`Add ${kind.singular}`) },
    { path: `${base}/:id(${GUID_PARAM})`, name: `md-${kind.id}-record`, component: () => import('./MasterDataDetailView.vue'), props, meta: meta(kind.singular) },
  )
  return routes
}

export const masterDataRoutes: RouteRecordRaw[] = [
  ...KINDS.flatMap(routesOf),
  {
    path: '/admin/reference-lists',
    name: 'md-reference-lists',
    component: () => import('./ReferenceListsView.vue'),
    meta: { title: 'Reference lists', permission: ['config.masterdata.manage'] },
  },
]

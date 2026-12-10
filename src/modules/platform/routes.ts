import type { RouteRecordRaw } from 'vue-router'
import { GUID_PARAM } from '../../api/path'
import { TENANT_MANAGE } from './platformApi'

/** The Admin Portal routes (platform super user, `tenant.manage`); lazy-loaded, presentation only. */
export const platformRoutes: RouteRecordRaw[] = [
  {
    path: '/platform',
    name: 'platform',
    component: () => import('./TenantListView.vue'),
    meta: { title: 'Platform', permission: [TENANT_MANAGE] },
  },
  {
    path: '/platform/tenants/new',
    name: 'platform-tenant-new',
    component: () => import('./TenantOnboardView.vue'),
    meta: { title: 'Onboard tenant', permission: [TENANT_MANAGE] },
  },
  {
    path: `/platform/tenants/:id(${GUID_PARAM})`,
    name: 'platform-tenant',
    component: () => import('./TenantDetailView.vue'),
    meta: { title: 'Tenant', permission: [TENANT_MANAGE] },
  },
  {
    path: '/platform/tenants/:id/edit',
    name: 'platform-tenant-edit',
    component: () => import('./TenantEditView.vue'),
    meta: { title: 'Edit tenant', permission: [TENANT_MANAGE] },
  },
  {
    path: '/platform/tenants/:id/catalogue',
    name: 'platform-tenant-catalogue',
    component: () => import('./TenantCatalogueView.vue'),
    meta: { title: 'Tenant catalogue', permission: [TENANT_MANAGE] },
  },
]

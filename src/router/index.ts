import {
  createRouter,
  createWebHistory,
  type RouteLocationNormalized,
  type RouteRecordRaw,
  type RouterHistory,
  type RouterScrollBehavior,
} from 'vue-router'
import { GUID_PARAM } from '../api/path'
import { dashboardRoutes } from '../modules/dashboards/routes'
import { brokerRoutes } from '../modules/brokers/routes'
import { caseRoutes } from '../modules/cases/routes'
import { membershipRoutes } from '../modules/membership/routes'
import { policyRoutes } from '../modules/policies/routes'
import { platformRoutes } from '../modules/platform/routes'
import { reportRoutes } from '../modules/reports/routes'
import { notificationRoutes } from '../modules/notifications/routes'
import { taskRoutes } from '../modules/tasks/routes'
import { configRoutes } from '../modules/admin/config/routes'
import { masterDataRoutes } from '../modules/admin/masterdata/routes'
import { ADMINISTRATION_PERMISSIONS, mainMenu } from './navigation'

declare module 'vue-router' {
  interface RouteMeta {
    /** The page's title: the browser tab and history title ("<title> - IFALink"), the announcement after navigation, and the placeholder views' heading. Every route has one. */
    title?: string
    /** Open without a session: the sign-in landing, activation and not found. (The sign-in return address is rewritten before the router starts.) */
    public?: boolean
    /** Shown without the banner (the sign-in pages). */
    bare?: boolean
    /** The screen shows when the user holds any of these codes (presentation only; the API enforces). */
    permission?: readonly string[]
  }
}

/** The stand-in for a module's screen until the work item that builds it arrives; the menu test checks no menu link leads to it. */
export const placeholder = () => import('../views/SectionPlaceholderView.vue')

/** Every route is lazy-loaded; modules add their own routes here as they arrive. */
export const routes: RouteRecordRaw[] = [
  ...mainMenu
    .filter((item) => item.name !== 'administration' && item.name !== 'reports' && item.name !== 'dashboard' && item.name !== 'cases' && item.name !== 'tasks' && item.name !== 'policies' && item.name !== 'brokers' && item.name !== 'platform')
    .map(
      (item): RouteRecordRaw => ({
        path: item.to,
        name: item.name,
        component: placeholder,
        meta: { title: item.label, permission: item.permissions },
      }),
    ),
  {
    path: '/admin',
    name: 'administration',
    component: () => import('../modules/admin/AdminHomeView.vue'),
    meta: { title: 'Administration', permission: ADMINISTRATION_PERMISSIONS },
  },
  {
    path: '/admin/users',
    name: 'admin-users',
    component: () => import('../modules/admin/UserListView.vue'),
    meta: { title: 'Users', permission: ['admin.users'] },
  },
  {
    path: '/admin/users/new',
    name: 'admin-user-new',
    component: () => import('../modules/admin/UserCreateView.vue'),
    meta: { title: 'Invite user', permission: ['admin.users'] },
  },
  {
    path: `/admin/users/:id(${GUID_PARAM})`,
    name: 'admin-user',
    component: () => import('../modules/admin/UserDetailView.vue'),
    meta: { title: 'User', permission: ['admin.users'] },
  },
  ...dashboardRoutes,
  ...caseRoutes,
  ...brokerRoutes,
  ...membershipRoutes,
  ...taskRoutes,
  ...policyRoutes,
  ...notificationRoutes,
  ...reportRoutes,
  ...platformRoutes,
  ...masterDataRoutes,
  ...configRoutes,
  { path: '/account', name: 'account', component: placeholder, meta: { title: 'Account preferences' } },
  {
    path: '/sign-in',
    name: 'sign-in',
    component: () => import('../views/SignInView.vue'),
    meta: { title: 'Sign in', public: true, bare: true },
  },
  {
    path: '/activate',
    name: 'activate',
    component: () => import('../views/ActivationView.vue'),
    meta: { title: 'Activate your account', public: true, bare: true },
  },
  { path: '/not-permitted', name: 'not-permitted', component: () => import('../views/NotPermittedView.vue'), meta: { title: 'Not permitted' } },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('../views/NotFoundView.vue'),
    meta: { title: 'Page not found', public: true },
  },
]

/** Back and forward restore the saved position; any other navigation starts at the top (or the hash target). */
export const scrollBehavior: RouterScrollBehavior = (to: RouteLocationNormalized, _from, savedPosition) => {
  if (savedPosition !== null) {
    return savedPosition
  }
  return to.hash === '' ? { top: 0 } : { el: to.hash }
}

export function createAppRouter(history: RouterHistory = createWebHistory()) {
  return createRouter({ history, routes, scrollBehavior })
}

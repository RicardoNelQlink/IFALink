import type { RouteRecordRaw } from 'vue-router'

export const dashboardRoutes: RouteRecordRaw[] = [
  {
    path: '/',
    name: 'dashboard',
    component: () => import('./DashboardHomeView.vue'),
    meta: { title: 'Dashboard', permission: ['system.access'] },
  },
  {
    path: '/dashboards/case-task',
    name: 'dashboard-case-task',
    component: () => import('./CaseTaskDashboardView.vue'),
    meta: { title: 'Case/Task dashboard', permission: ['dashboard.progress.view'] },
  },
  {
    path: '/dashboards/executive',
    name: 'dashboard-executive',
    component: () => import('./ExecutiveDashboardView.vue'),
    meta: { title: 'Business Activity and Servicing dashboard', permission: ['dashboard.executive.view'] },
  },
]

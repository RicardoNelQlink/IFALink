import type { RouteRecordRaw } from 'vue-router'

/** The in-application reports (E12, ADR-0057): the menu, one screen per report and the datasets, each lazy-loaded. */
export const reportRoutes: RouteRecordRaw[] = [
  {
    path: '/reports',
    name: 'reports',
    component: () => import('./ReportsMenuView.vue'),
    meta: { title: 'Reports', permission: ['reports.view'] },
  },
  {
    path: '/reports/datasets',
    name: 'report-datasets',
    component: () => import('./DatasetsView.vue'),
    meta: { title: 'Datasets', permission: ['dataset.export'] },
  },
  {
    path: '/reports/ma-broker-contracts',
    name: 'report-ma-broker-contracts',
    component: () => import('./MaBrokerContractsReportView.vue'),
    meta: { title: 'Report 1: MA vs Broker Contracts vs Brokers', permission: ['reports.view'] },
  },
  {
    path: '/reports/tasks-new-business-servicing',
    name: 'report-tasks-new-business-servicing',
    component: () => import('./TasksNewBusinessReportView.vue'),
    meta: { title: 'Report 2: Tasks, New Business vs Servicing', permission: ['reports.view'] },
  },
  {
    path: '/reports/ma-bc-branch',
    name: 'report-ma-bc-branch',
    component: () => import('./MaBcBranchReportView.vue'),
    meta: { title: 'Report 3: MA vs BC vs Branch', permission: ['reports.view'] },
  },
  {
    path: '/reports/whtob',
    name: 'report-whtob',
    component: () => import('./WhtobReportView.vue'),
    meta: { title: 'Report 4: WHTOB', permission: ['reports.view'] },
  },
  {
    path: '/reports/task-completion',
    name: 'report-task-completion',
    component: () => import('./TaskCompletionReportView.vue'),
    meta: { title: 'Report 5: Task Completion', permission: ['reports.view'] },
  },
]

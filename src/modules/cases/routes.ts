import type { RouteRecordRaw } from 'vue-router'
import { GUID_PARAM } from '../../api/path'

export const caseRoutes: RouteRecordRaw[] = [
  {
    path: '/cases',
    name: 'cases',
    component: () => import('./CaseListView.vue'),
    meta: { title: 'Cases', permission: ['content.view'] },
  },
  {
    path: '/cases/new',
    name: 'case-new',
    component: () => import('./CaseCreateView.vue'),
    meta: { title: 'New case', permission: ['case.create'] },
  },
  {
    // E07-R03, OI-42: the New Business wizard, pre-filled from a Completed quote for new business.
    path: `/cases/:id(${GUID_PARAM})/new-business`,
    name: 'case-new-business',
    component: () => import('./CaseCreateView.vue'),
    meta: { title: 'New Business from quote', permission: ['case.create'] },
  },
  {
    path: `/cases/:id(${GUID_PARAM})`,
    name: 'case',
    component: () => import('./CaseDetailView.vue'),
    meta: { title: 'Case', permission: ['content.view'] },
  },
]

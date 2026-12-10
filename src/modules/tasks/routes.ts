import type { RouteRecordRaw } from 'vue-router'
import { GUID_PARAM } from '../../api/path'

export const taskRoutes: RouteRecordRaw[] = [
  {
    path: '/tasks',
    name: 'tasks',
    component: () => import('./TaskListView.vue'),
    meta: { title: 'Tasks', permission: ['content.view'] },
  },
  {
    // E05 section 7, E05-R16: the task detail screen (frames 13 and 13b).
    path: `/tasks/:id(${GUID_PARAM})`,
    name: 'task',
    component: () => import('./TaskDetailView.vue'),
    meta: { title: 'Task', permission: ['content.view'] },
  },
]

import type { RouteRecordRaw } from 'vue-router'

export const notificationRoutes: RouteRecordRaw[] = [
  {
    path: '/notifications',
    name: 'notifications',
    component: () => import('./NotificationCentreView.vue'),
    meta: { title: 'Notifications', permission: ['system.access'] },
  },
]

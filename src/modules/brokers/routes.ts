import type { RouteRecordRaw } from 'vue-router'
import { GUID_PARAM } from '../../api/path'

export const brokerRoutes: RouteRecordRaw[] = [
  {
    // IFALink-kao: the read-only broker search; the API limits it to the user's data scope.
    path: '/brokers',
    name: 'brokers',
    component: () => import('./BrokerSearchView.vue'),
    meta: { title: 'Brokers', permission: ['content.view'] },
  },
  {
    // E09-R01: the broker profile hub; the API scopes it (a broker outside the user's scope is not found, E09-AC06).
    path: `/brokers/:id(${GUID_PARAM})`,
    name: 'broker',
    component: () => import('./BrokerView.vue'),
    meta: { title: 'Broker', permission: ['content.view'] },
  },
]

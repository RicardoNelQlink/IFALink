import type { RouteRecordRaw } from 'vue-router'
import { GUID_PARAM } from '../../api/path'

export const membershipRoutes: RouteRecordRaw[] = [
  {
    path: `/cases/:id(${GUID_PARAM})/membership`,
    name: 'membership-capture',
    component: () => import('./MembershipCaptureView.vue'),
    meta: { title: 'Membership application', permission: ['content.view'] },
  },
  {
    // E08-R08: the Business Information Manager's review; without an identifier it shows the queue alone.
    path: `/membership/review/:id(${GUID_PARAM})?`,
    name: 'membership-review',
    component: () => import('./MembershipReviewView.vue'),
    meta: { title: 'Membership review', permission: ['membership.review'] },
  },
]

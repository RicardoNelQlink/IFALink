import type { RouteRecordRaw } from 'vue-router'
import { GUID_PARAM } from '../../api/path'

export const policyRoutes: RouteRecordRaw[] = [
  {
    path: '/policies',
    name: 'policies',
    component: () => import('./PolicyListView.vue'),
    meta: { title: 'Policies', permission: ['content.view'] },
  },
  {
    // OI-31: the System Administrator's direct creation for a migration correction.
    path: '/policies/new',
    name: 'policy-create',
    component: () => import('./PolicyCreateView.vue'),
    meta: { title: 'Create policy', permission: ['config.masterdata.manage'] },
  },
  {
    path: `/policies/:id(${GUID_PARAM})`,
    name: 'policy',
    component: () => import('./PolicyView.vue'),
    meta: { title: 'Policy', permission: ['content.view'] },
  },
  {
    path: `/policies/:id(${GUID_PARAM})/edit`,
    name: 'policy-edit',
    component: () => import('./PolicyEditView.vue'),
    meta: { title: 'Edit policy', permission: ['policy.update'] },
  },
  {
    // E03-R14: Add a Payment Update to a Policy, opened from the policy.
    path: `/policies/:id(${GUID_PARAM})/payments/new`,
    name: 'policy-payment-new',
    component: () => import('./PaymentUpdateCreateView.vue'),
    meta: { title: 'Add payment update', permission: ['payment.update'] },
  },
  {
    // E03-R16: edit the payment fields of a payment update.
    path: `/policies/:id(${GUID_PARAM})/payments/:paymentId(${GUID_PARAM})/edit`,
    name: 'policy-payment-edit',
    component: () => import('./PaymentUpdateEditView.vue'),
    meta: { title: 'Edit payment update', permission: ['payment.update'] },
  },
  {
    // E16-R14: the Commissions Calculator linked to the selected policy.
    path: `/policies/:id(${GUID_PARAM})/commission-calculator`,
    name: 'policy-commission-calculator',
    component: () => import('./CommissionCalculatorView.vue'),
    meta: { title: 'Commissions Calculator', permission: ['commission.calculate'] },
  },
]

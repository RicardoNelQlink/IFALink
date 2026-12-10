import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ToastMessage from './ToastMessage.vue'

describe('ToastMessage', () => {
  it('ToastMessage_Success_IsPoliteStatus', () => {
    const wrapper = mount(ToastMessage, { slots: { default: 'Saved.' } })

    expect(wrapper.attributes('role')).toBe('status')
    expect(wrapper.text()).toContain('Saved.')
  })

  it('ToastMessage_Danger_IsAlert', () => {
    const wrapper = mount(ToastMessage, { props: { tone: 'danger' }, slots: { default: 'Refused.' } })

    expect(wrapper.attributes('role')).toBe('alert')
  })

  it('ToastMessage_DismissClicked_EmitsDismiss', async () => {
    const wrapper = mount(ToastMessage, { slots: { default: 'Saved.' } })

    await wrapper.get('button').trigger('click')

    expect(wrapper.emitted('dismiss')).toHaveLength(1)
  })

  it('ToastMessage_NotDismissible_HasNoButton', () => {
    const wrapper = mount(ToastMessage, { props: { dismissible: false }, slots: { default: 'Saved.' } })

    expect(wrapper.find('button').exists()).toBe(false)
  })
})

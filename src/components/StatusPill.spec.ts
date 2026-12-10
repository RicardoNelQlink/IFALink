import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import StatusPill from './StatusPill.vue'

describe('StatusPill', () => {
  it.each([
    ['Active', 'success'],
    ['Invited', 'info'],
    ['Expired', 'warning'],
    ['Inactive', 'neutral'],
    ['Unheard-of', 'neutral'],
  ])('StatusPill_Status_%s_UsesTone_%s', (status, tone) => {
    const wrapper = mount(StatusPill, { props: { status } })

    expect(wrapper.classes()).toContain(`status-pill--${tone}`)
    expect(wrapper.text()).toBe(status)
  })

  it('StatusPill_ToneAndLabelGiven_OverrideStatusName', () => {
    const wrapper = mount(StatusPill, { props: { status: 'Active', tone: 'danger', label: 'Blocked' } })

    expect(wrapper.classes()).toContain('status-pill--danger')
    expect(wrapper.text()).toBe('Blocked')
  })
})

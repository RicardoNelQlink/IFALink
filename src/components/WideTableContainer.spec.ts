import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import WideTableContainer from './WideTableContainer.vue'

describe('WideTableContainer', () => {
  it('WideTableContainer_Rendered_IsAFocusableNamedRegionHoldingTheTable', () => {
    const wrapper = mount(WideTableContainer, {
      props: { label: 'Cases' },
      slots: { default: '<table><tbody><tr><td>Row</td></tr></tbody></table>' },
    })

    const region = wrapper.get('[role="region"]')
    expect(region.attributes('aria-label')).toBe('Cases')
    expect(region.attributes('tabindex')).toBe('0')
    expect(region.find('table').exists()).toBe(true)
  })

  it('WideTableContainer_Default_IsBorderedAndNotBoundToTheWindow', () => {
    const wrapper = mount(WideTableContainer, { props: { label: 'Trends' }, slots: { default: '<table></table>' } })

    const classes = wrapper.get('[role="region"]').classes()
    expect(classes).toContain('wide-table')
    expect(classes).not.toContain('wide-table--fit')
    expect(classes).not.toContain('wide-table--plain')
  })

  it('KH5_WideTableContainer_FitViewport_ScrollsBothWaysInsideTheWindow', () => {
    const wrapper = mount(WideTableContainer, { props: { label: 'Cases', fitViewport: true }, slots: { default: '<table></table>' } })

    expect(wrapper.get('[role="region"]').classes()).toContain('wide-table--fit')
  })

  it('KH5_WideTableContainer_Plain_DrawsNoFrameOfItsOwn', () => {
    const wrapper = mount(WideTableContainer, { props: { label: 'Tasks by branch and provider', plain: true }, slots: { default: '<table></table>' } })

    const region = wrapper.get('[role="region"]')
    expect(region.classes()).toContain('wide-table--plain')
    expect(region.attributes('aria-label')).toBe('Tasks by branch and provider')
  })
})

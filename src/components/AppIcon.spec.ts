import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import AppIcon from './AppIcon.vue'

describe('AppIcon', () => {
  it('AppIcon_Rendered_IsDecorativeSvgOfRequestedSize', () => {
    const wrapper = mount(AppIcon, { props: { name: 'bell', size: 24 } })

    const svg = wrapper.get('svg')
    expect(svg.attributes('aria-hidden')).toBe('true')
    expect(svg.attributes('width')).toBe('24')
    expect(svg.findAll('path').length).toBeGreaterThan(0)
  })
})

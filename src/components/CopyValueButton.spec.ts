import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CopyValueButton from './CopyValueButton.vue'

describe('CopyValueButton', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('CopyValueButton_Clicked_WritesTheValueAndAnnouncesIt', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const wrapper = mount(CopyValueButton, { props: { value: 'MEM0007', label: 'Copy membership number' } })

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith('MEM0007')
    expect(wrapper.get('[role="status"]').text()).toBe('Copied')
  })

  it('CopyValueButton_ClipboardRefused_SaysSo', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error('denied')) } })
    const wrapper = mount(CopyValueButton, { props: { value: 'MEM0007', label: 'Copy membership number' } })

    await wrapper.get('button').trigger('click')
    await flushPromises()

    expect(wrapper.get('[role="status"]').text()).toContain('Could not copy')
  })
})

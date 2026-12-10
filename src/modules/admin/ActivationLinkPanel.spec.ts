import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ActivationLinkPanel from './ActivationLinkPanel.vue'

const LINK = 'https://admin.example.test/activate#token-0001'

describe('ActivationLinkPanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  function mountPanel() {
    return mount(ActivationLinkPanel, { props: { link: LINK, expiresAt: '2026-11-03T08:00:00Z' } })
  }

  it('FR01_1c_29e_ActivationLinkPanel_Shown_IsAModalDialogExplainingOnceOnlyWithReadOnlyLink', () => {
    const wrapper = mountPanel()

    expect(wrapper.get('dialog').attributes('aria-labelledby')).toBeDefined()
    expect(wrapper.text()).toContain('It is shown only now')
    expect(wrapper.text()).toContain('It can be used once')
    expect(wrapper.text()).toContain('use Resend invitation')
    const input = wrapper.get('input')
    expect((input.element as HTMLInputElement).value).toBe(LINK)
    expect(input.attributes('readonly')).toBeDefined()
    expect(wrapper.get('label').attributes('for')).toBe(input.attributes('id'))
    expect(wrapper.get('label').text()).toBe('Activation link (shown once)')
    expect(wrapper.findAll('dialog button').map((button) => button.text())).toEqual(['Copy link', 'Done'])
  })

  it('FR01_1c_29e_ActivationLinkPanel_TitleAndRecipient_AreNamed', () => {
    const wrapper = mount(ActivationLinkPanel, {
      props: { link: LINK, expiresAt: '2026-11-03T08:00:00Z', title: 'Invitation sent to Nomsa Zulu', recipient: 'Nomsa Zulu' },
    })

    expect(wrapper.get('h2').text()).toBe('Invitation sent to Nomsa Zulu')
    expect(wrapper.text()).toContain('Pass this activation link to Nomsa Zulu yourself, outside IFALink.')
  })

  it('ActivationLinkPanel_Escape_DoesNotCloseTheDialog', async () => {
    const wrapper = mountPanel()

    const cancel = new Event('cancel', { cancelable: true })
    wrapper.get('dialog').element.dispatchEvent(cancel)
    await flushPromises()

    expect(cancel.defaultPrevented).toBe(true)
    expect(wrapper.emitted('dismiss')).toBeUndefined()
  })

  it('ActivationLinkPanel_CopyClicked_WritesToClipboardAndConfirms', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const wrapper = mountPanel()

    await wrapper.findAll('button').find((button) => button.text() === 'Copy link')?.trigger('click')
    await flushPromises()

    expect(writeText).toHaveBeenCalledWith(LINK)
    expect(wrapper.text()).toContain('Link copied.')
  })

  it('ActivationLinkPanel_ClipboardRefuses_SaysToCopyByHand', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error('denied')) } })
    const wrapper = mountPanel()

    await wrapper.findAll('button').find((button) => button.text() === 'Copy link')?.trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('copy it by hand')
  })

  it('ActivationLinkPanel_Done_Emits', async () => {
    const wrapper = mountPanel()

    await wrapper.findAll('button').find((button) => button.text() === 'Done')?.trigger('click')

    expect(wrapper.emitted('dismiss')).toHaveLength(1)
  })
})

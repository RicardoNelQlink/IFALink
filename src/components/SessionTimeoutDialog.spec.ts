import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SessionTimeoutDialog from './SessionTimeoutDialog.vue'

describe('SessionTimeoutDialog', () => {
  let before: HTMLButtonElement

  beforeEach(() => {
    vi.useFakeTimers()
    before = document.createElement('button')
    before.textContent = 'Page button'
    document.body.append(before)
    before.focus()
  })

  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  function mountDialog(endsInMs = 120_000) {
    return mount(SessionTimeoutDialog, { props: { endsAt: Date.now() + endsInMs }, attachTo: document.body })
  }

  it('Dialog_Opened_IsAnnouncedNativeModalAlertDialogWithNameAndDescription', async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    const wrapper = mountDialog()
    await flushPromises()

    const dialog = wrapper.get('dialog[role="alertdialog"]')
    expect((dialog.element as HTMLDialogElement).open).toBe(true)
    expect(showModal.mock.contexts).toEqual([dialog.element])
    showModal.mockRestore()
    expect(dialog.attributes('aria-modal')).toBeUndefined()
    expect(document.getElementById(dialog.attributes('aria-labelledby') ?? '')?.textContent).toContain('Are you still there?')
    expect(document.getElementById(dialog.attributes('aria-describedby') ?? '')?.textContent).toContain('signed out soon')
    wrapper.unmount()
  })

  it('Dialog_Opened_MovesFocusToStaySignedIn', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    expect((document.activeElement as HTMLElement | null)?.innerText ?? document.activeElement?.textContent).toContain('Stay signed in')
    wrapper.unmount()
  })

  it('Dialog_EscapeOrStay_EmitsStay', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    await wrapper.get('[role="alertdialog"]').trigger('keydown', { key: 'Escape' })
    await wrapper.findAll('button')[0]?.trigger('click')

    expect(wrapper.emitted('stay')).toHaveLength(2)
    wrapper.unmount()
  })

  it('Dialog_SignOutNow_EmitsSignOut', async () => {
    const wrapper = mountDialog()

    await wrapper.findAll('button')[1]?.trigger('click')

    expect(wrapper.emitted('signOut')).toHaveLength(1)
    wrapper.unmount()
  })

  it('Dialog_CountsDown', async () => {
    const wrapper = mountDialog(65_000)
    expect(wrapper.text()).toContain('Signing out in 1 minute 5 seconds')

    vi.advanceTimersByTime(5000)
    await flushPromises()

    expect(wrapper.text()).toContain('Signing out in 1 minute')
    expect(wrapper.text()).not.toContain('seconds')
    wrapper.unmount()
  })

  it('Dialog_Closed_ReturnsFocus', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    wrapper.unmount()

    expect(document.activeElement).toBe(before)
  })
})

import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConfirmDialog from './ConfirmDialog.vue'

describe('ConfirmDialog', () => {
  let before: HTMLButtonElement

  beforeEach(() => {
    before = document.createElement('button')
    before.textContent = 'Page button'
    document.body.append(before)
    before.focus()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  function mountDialog(props: Partial<InstanceType<typeof ConfirmDialog>['$props']> = {}, slot?: string) {
    return mount(ConfirmDialog, {
      props: { title: 'Deactivate this user?', message: 'They can no longer sign in.', confirmLabel: 'Deactivate', ...props },
      ...(slot === undefined ? {} : { slots: { default: slot } }),
      attachTo: document.body,
    })
  }

  function discardQuestion(wrapper: ReturnType<typeof mountDialog>) {
    return wrapper.get('.confirm-dialog__discard')
  }

  function buttonNamed(wrapper: ReturnType<typeof mountDialog>, label: string) {
    return wrapper.findAll('button').find((item) => item.text() === label)
  }

  it('ConfirmDialog_Opened_IsNativeModalDialogNamedAndDescribed', async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    const wrapper = mountDialog()
    await flushPromises()

    const dialog = wrapper.get('dialog')
    expect((dialog.element as HTMLDialogElement).open).toBe(true)
    expect(showModal.mock.contexts).toEqual([dialog.element])
    showModal.mockRestore()
    expect(dialog.attributes('role')).toBeUndefined()
    expect(dialog.attributes('aria-modal')).toBeUndefined()
    expect(document.getElementById(dialog.attributes('aria-labelledby') ?? '')?.textContent).toContain('Deactivate this user?')
    expect(document.getElementById(dialog.attributes('aria-describedby') ?? '')?.textContent).toContain('no longer sign in')
    wrapper.unmount()
  })

  it('ConfirmDialog_Opened_FocusesFirstControl_WhichIsCancel', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    expect(document.activeElement?.textContent).toContain('Cancel')
    wrapper.unmount()
  })

  it('ConfirmDialog_Escape_Cancels', async () => {
    const wrapper = mountDialog()

    await wrapper.get('dialog').trigger('keydown', { key: 'Escape' })

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    wrapper.unmount()
  })

  it('ScreenAudit6_ConfirmDialog_ActionsAreCancelThenTheConfirmingButton', () => {
    const wrapper = mountDialog()

    expect(wrapper.findAll('.confirm-dialog__actions button').map((button) => button.text())).toEqual(['Cancel', 'Deactivate'])
    wrapper.unmount()
  })

  it('ConfirmDialog_Escape_KeepsTheDialogOpenForTheParentToRemove', () => {
    const wrapper = mountDialog()
    const cancel = new Event('cancel', { cancelable: true })

    wrapper.get('dialog').element.dispatchEvent(cancel)

    expect(cancel.defaultPrevented).toBe(true)
    expect((wrapper.get('dialog').element as HTMLDialogElement).open).toBe(true)
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    wrapper.unmount()
  })

  it('ConfirmDialog_DangerWithoutField_FocusesCancel', async () => {
    const wrapper = mountDialog({ danger: true })
    await flushPromises()

    expect(document.activeElement).toBe(buttonNamed(wrapper, 'Cancel')?.element)
    wrapper.unmount()
  })

  it('ConfirmDialog_DangerWithReason_FocusesTheReason', async () => {
    const wrapper = mountDialog({ danger: true, requireReason: true })
    await flushPromises()

    expect(document.activeElement).toBe(wrapper.get('textarea').element)
    wrapper.unmount()
  })

  it('ConfirmDialog_FieldInSlot_IsFocusedFirst', async () => {
    const wrapper = mountDialog({ danger: true, requireReason: true }, '<label for="note">Note</label><input id="note">')
    await flushPromises()

    expect(document.activeElement).toBe(wrapper.get('#note').element)
    wrapper.unmount()
  })

  it('ConfirmDialog_EscapeAfterTyping_AsksToDiscardInsideTheDialog', async () => {
    const wrapper = mountDialog({ requireReason: true })
    await flushPromises()
    expect(discardQuestion(wrapper).classes()).not.toContain('confirm-dialog__discard--shown')

    await wrapper.get('textarea').setValue('Left the company')
    await wrapper.get('textarea').trigger('keydown', { key: 'Escape' })
    await flushPromises()

    expect(wrapper.emitted('cancel')).toBeUndefined()
    expect((wrapper.get('dialog').element as HTMLDialogElement).open).toBe(true)
    expect(discardQuestion(wrapper).classes()).toContain('confirm-dialog__discard--shown')
    const keepEditing = buttonNamed(wrapper, 'Keep editing')
    expect(document.activeElement).toBe(keepEditing?.element)
    expect(document.getElementById(keepEditing?.attributes('aria-describedby') ?? '')?.textContent).toContain('Discard what you typed?')
    wrapper.unmount()
  })

  it('ConfirmDialog_CancelAfterTypingInSlotField_AsksToDiscard', async () => {
    const wrapper = mountDialog({}, '<label for="note">Note</label><input id="note">')
    await flushPromises()

    await wrapper.get('#note').setValue('Call back on Monday')
    await buttonNamed(wrapper, 'Cancel')?.trigger('click')
    await flushPromises()

    expect(wrapper.emitted('cancel')).toBeUndefined()
    expect(discardQuestion(wrapper).classes()).toContain('confirm-dialog__discard--shown')
    expect(document.activeElement).toBe(buttonNamed(wrapper, 'Keep editing')?.element)
    wrapper.unmount()
  })

  it('ConfirmDialog_Discard_Cancels', async () => {
    const wrapper = mountDialog({ requireReason: true })
    await wrapper.get('textarea').setValue('Left the company')
    await buttonNamed(wrapper, 'Cancel')?.trigger('click')

    await buttonNamed(wrapper, 'Discard')?.trigger('click')

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    wrapper.unmount()
  })

  it('ConfirmDialog_KeepEditing_HidesTheQuestionAndReturnsToTheField', async () => {
    const wrapper = mountDialog({ requireReason: true }, '<label for="note">Note</label><input id="note">')
    await flushPromises()
    await wrapper.get('textarea').setValue('Left the company')
    ;(wrapper.get('textarea').element as HTMLTextAreaElement).focus()
    await wrapper.get('textarea').trigger('keydown', { key: 'Escape' })
    await flushPromises()

    await buttonNamed(wrapper, 'Keep editing')?.trigger('click')
    await flushPromises()

    expect(discardQuestion(wrapper).classes()).not.toContain('confirm-dialog__discard--shown')
    expect(document.activeElement).toBe(wrapper.get('textarea').element)
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('Left the company')
    expect(wrapper.emitted('cancel')).toBeUndefined()
    wrapper.unmount()
  })

  it('ScreenAudit6_ConfirmDialog_DiscardQuestion_IsKeepEditingThenDiscard', async () => {
    const wrapper = mountDialog({ requireReason: true })
    await flushPromises()

    expect(discardQuestion(wrapper).findAll('button').map((button) => button.text())).toEqual(['Keep editing', 'Discard'])
    wrapper.unmount()
  })

  it('ConfirmDialog_NoField_HasNoDiscardQuestion', () => {
    const wrapper = mountDialog()

    expect(wrapper.find('.confirm-dialog__discard').exists()).toBe(false)
    wrapper.unmount()
  })

  it('ConfirmDialog_ConfirmClicked_EmitsConfirmWithoutReason', async () => {
    const wrapper = mountDialog()

    await wrapper.findAll('button')[1]?.trigger('click')

    expect(wrapper.emitted('confirm')).toEqual([[undefined]])
    wrapper.unmount()
  })

  it('ConfirmDialog_ReasonRequired_DisablesConfirmUntilReasonWritten', async () => {
    const wrapper = mountDialog({ requireReason: true, reasonLabel: 'Reason for deactivation' })
    const confirm = wrapper.findAll('button')[1]
    expect(confirm?.attributes('disabled')).toBeDefined()
    expect(wrapper.get('label').text()).toContain('Reason for deactivation')
    // A disabled button says why (audit step 6).
    const why = document.getElementById(confirm?.attributes('aria-describedby') ?? '')
    expect(why?.textContent.trim()).toBe('Write the reason for deactivation to continue.')

    await wrapper.get('textarea').setValue('  Left the company  ')
    await confirm?.trigger('click')

    expect(confirm?.attributes('disabled')).toBeUndefined()
    expect(confirm?.attributes('aria-describedby')).toBeUndefined()
    expect(wrapper.find('.confirm-dialog__why').exists()).toBe(false)
    expect(wrapper.emitted('confirm')).toEqual([['Left the company']])
    wrapper.unmount()
  })

  it('ScreenAudit6_ConfirmDialog_ConfirmDisabledByTheForm_SaysWhy', () => {
    const wrapper = mountDialog({ confirmDisabled: true, confirmDisabledReason: 'Choose the new assignee.' })

    const confirm = wrapper.findAll('button')[1]
    expect(confirm?.attributes('disabled')).toBeDefined()
    expect(document.getElementById(confirm?.attributes('aria-describedby') ?? '')?.textContent.trim()).toBe('Choose the new assignee.')
    wrapper.unmount()
  })

  it('ScreenAudit6_ConfirmDialog_ConfirmDisabledWithoutAReasonGiven_SaysWhatToDoInGeneral', () => {
    const wrapper = mountDialog({ confirmDisabled: true })

    expect(wrapper.get('.confirm-dialog__why').text()).toBe('Complete the details above to continue.')
    wrapper.unmount()
  })

  it('ConfirmDialog_Busy_DisablesButtonsAndIgnoresEscape', async () => {
    const wrapper = mountDialog({ busy: true })

    await wrapper.get('dialog').trigger('keydown', { key: 'Escape' })

    expect(wrapper.findAll('button').every((button) => button.attributes('disabled') !== undefined)).toBe(true)
    expect(wrapper.emitted('cancel')).toBeUndefined()
    wrapper.unmount()
  })

  it('ConfirmDialog_ErrorMessage_IsAnnouncedInside', () => {
    const wrapper = mountDialog({ errorMessage: 'The user cannot be deactivated.' })

    expect(wrapper.get('[role="alert"]').text()).toBe('The user cannot be deactivated.')
    wrapper.unmount()
  })

  it('ConfirmDialog_Closed_ReturnsFocusToWhereItWas', async () => {
    const wrapper = mountDialog()
    await flushPromises()

    wrapper.unmount()

    expect(document.activeElement).toBe(before)
  })
})

import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sampleMe, seedSession } from '../test/session'
import { useSessionStore } from '../stores/session'
import {
  availableShortcuts,
  keyLabel,
  requestFormSubmit,
  setShortcutsOff,
  SHORTCUTS_OFF_KEY,
  shortcutsOff,
  useShortcuts,
  type ShortcutDefinition,
} from './useShortcuts'

const mounted: VueWrapper[] = []

function host(definitions: ShortcutDefinition[]): VueWrapper {
  const wrapper = mount(
    defineComponent({
      setup() {
        useShortcuts(definitions)
        return () => h('div')
      },
    }),
    { attachTo: document.body },
  )
  mounted.push(wrapper)
  return wrapper
}

function press(init: KeyboardEventInit, target: EventTarget = document.body): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

const ALT_SHIFT_N: KeyboardEventInit = { code: 'KeyN', key: 'N', altKey: true, shiftKey: true }
const CTRL_S: KeyboardEventInit = { code: 'KeyS', key: 's', ctrlKey: true }

describe('useShortcuts', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    window.sessionStorage.clear()
    setShortcutsOff(false)
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('Shortcut_PressedWithItsModifiers_CallsTheHandlerAndPreventsTheDefault', () => {
    const handler = vi.fn()
    host([{ keys: 'Alt+Shift+N', description: 'New case', handler }])

    const event = press(ALT_SHIFT_N)

    expect(handler).toHaveBeenCalledTimes(1)
    expect(event.defaultPrevented).toBe(true)
  })

  it('Shortcut_TheLetterAloneOrWithAShiftOnly_IsNeverDispatched', () => {
    const handler = vi.fn()
    host([{ keys: 'Alt+Shift+N', description: 'New case', handler }])

    press({ code: 'KeyN', key: 'n' })
    press({ code: 'KeyN', key: 'N', shiftKey: true })
    press({ code: 'KeyN', key: 'n', altKey: true })
    press({ code: 'KeyN', key: 'n', ctrlKey: true, altKey: true, shiftKey: true })

    expect(handler).not.toHaveBeenCalled()
  })

  it('Shortcut_TypedInATextField_DoesNotFireWithoutItsModifiers', () => {
    const handler = vi.fn()
    host([{ keys: 'Alt+Shift+N', description: 'New case', handler }])
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()

    press({ code: 'KeyN', key: 'n' }, field)

    expect(handler).not.toHaveBeenCalled()
  })

  it('Shortcut_ShortcutsOff_IsSkippedAndTheChoiceIsKeptInSessionStorage', () => {
    const handler = vi.fn()
    host([{ keys: 'Alt+Shift+N', description: 'New case', handler }])

    setShortcutsOff(true)
    const event = press(ALT_SHIFT_N)

    expect(handler).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
    expect(window.sessionStorage.getItem(SHORTCUTS_OFF_KEY)).toBe('1')
    expect(shortcutsOff.value).toBe(true)

    setShortcutsOff(false)
    press(ALT_SHIFT_N)

    expect(handler).toHaveBeenCalledTimes(1)
    expect(window.sessionStorage.getItem(SHORTCUTS_OFF_KEY)).toBeNull()
  })

  it('Shortcut_ModalDialogOpen_IsSkippedUnlessItBelongsToThatDialog', () => {
    const outside = vi.fn()
    const inside = vi.fn()
    const dialog = document.createElement('dialog')
    document.body.append(dialog)
    host([
      { keys: 'Alt+Shift+N', description: 'New case', handler: outside },
      { keys: 'Alt+Shift+K', description: 'Close', handler: inside, dialog: () => dialog },
    ])

    dialog.showModal()
    press(ALT_SHIFT_N)
    press({ code: 'KeyK', key: 'K', altKey: true, shiftKey: true })

    expect(outside).not.toHaveBeenCalled()
    expect(inside).toHaveBeenCalledTimes(1)

    dialog.close()
    press(ALT_SHIFT_N)

    expect(outside).toHaveBeenCalledTimes(1)
  })

  it('Shortcut_WhenGuardSaysNo_IsSkippedAndListedNowhere', () => {
    seedSession(sampleMe({ permissions: ['content.view'] }))
    const session = useSessionStore()
    const handler = vi.fn()
    host([{ keys: 'Alt+Shift+N', description: 'New case', handler, when: () => session.hasAnyPermission('case.create') }])

    const event = press(ALT_SHIFT_N)

    expect(handler).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
    expect(availableShortcuts.value.map((item) => item.description)).not.toContain('New case')

    seedSession(sampleMe({ permissions: ['content.view', 'case.create'] }))
    press(ALT_SHIFT_N)

    expect(handler).toHaveBeenCalledTimes(1)
    expect(availableShortcuts.value.map((item) => item.description)).toContain('New case')
  })

  it('Save_CtrlOrCommandS_CallsTheRegisteredSaveAndPreventsTheDefaultOnlyThen', () => {
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()

    const withoutForm = press(CTRL_S, field)
    expect(withoutForm.defaultPrevented).toBe(false)

    const save = vi.fn()
    host([{ keys: 'Mod+S', description: 'Save', handler: save }])
    const withCtrl = press(CTRL_S, field)
    const withCommand = press({ code: 'KeyS', key: 's', metaKey: true }, field)

    expect(save).toHaveBeenCalledTimes(2)
    expect(withCtrl.defaultPrevented).toBe(true)
    expect(withCommand.defaultPrevented).toBe(true)
  })

  it('Save_TheFormIsNotInASavableState_LeavesTheBrowserDefault', () => {
    const save = vi.fn()
    host([{ keys: 'Mod+S', description: 'Save', handler: save, when: () => false }])

    const event = press(CTRL_S)

    expect(save).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
  })

  it('Shortcut_ComponentUnmounted_IsUnregistered', () => {
    const handler = vi.fn()
    const wrapper = host([{ keys: 'Alt+Shift+N', description: 'New case', handler }])
    expect(availableShortcuts.value.map((item) => item.description)).toContain('New case')

    wrapper.unmount()
    const event = press(ALT_SHIFT_N)

    expect(handler).not.toHaveBeenCalled()
    expect(event.defaultPrevented).toBe(false)
    expect(availableShortcuts.value).toHaveLength(0)
  })

  it('Shortcut_RegisteredLast_WinsOverAGlobalOneOnTheSameKeys', () => {
    const global = vi.fn()
    const local = vi.fn()
    host([{ keys: 'Alt+Shift+F', description: 'Global', handler: global }])
    host([{ keys: 'Alt+Shift+F', description: 'Local', handler: local }])

    press({ code: 'KeyF', key: 'F', altKey: true, shiftKey: true })

    expect(local).toHaveBeenCalledTimes(1)
    expect(global).not.toHaveBeenCalled()
  })

  it('KeyLabel_ByPlatform_NamesTheSaveModifier', () => {
    expect(keyLabel('Mod+S', false)).toBe('Ctrl+S')
    expect(keyLabel('Mod+S', true)).toBe('Cmd+S')
    expect(keyLabel('Alt+Shift+N', true)).toBe('Alt+Shift+N')
  })

  it('RequestFormSubmit_SubmitButtonDisabled_DoesNothing', () => {
    document.body.innerHTML = '<form id="f"><button type="submit" disabled>Save</button></form>'
    const form = document.getElementById('f') as HTMLFormElement
    const submitted = vi.fn((event: Event) => {
      event.preventDefault()
    })
    form.addEventListener('submit', submitted)

    requestFormSubmit(form)
    expect(submitted).not.toHaveBeenCalled()

    form.querySelector('button')?.removeAttribute('disabled')
    requestFormSubmit(form)
    expect(submitted).toHaveBeenCalledTimes(1)
  })
})

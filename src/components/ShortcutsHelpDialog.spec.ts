import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sampleMe, seedSession } from '../test/session'
import { useSessionStore } from '../stores/session'
import { setShortcutsOff, SHORTCUTS_OFF_KEY, shortcutsHelpOpen, shortcutsOff, useShortcuts } from '../composables/useShortcuts'
import ShortcutsHelpDialog from './ShortcutsHelpDialog.vue'

const mounted: VueWrapper[] = []

/** A screen that registers the shortcuts, with the dialog beside it, as the application shell does. */
function mountPanel(permissions: string[]): VueWrapper {
  seedSession(sampleMe({ permissions }))
  const session = useSessionStore()
  const wrapper = mount(
    defineComponent({
      setup() {
        useShortcuts([
          { keys: 'Alt+Shift+N', description: 'New case', handler: () => undefined, when: () => session.hasAnyPermission('case.create') },
          { keys: 'Alt+Shift+F', description: 'Search this list', handler: () => undefined },
          { keys: 'Mod+S', description: 'Save', handler: () => undefined, when: () => false },
        ])
        return () => h(ShortcutsHelpDialog)
      },
    }),
    { attachTo: document.body },
  )
  mounted.push(wrapper)
  return wrapper
}

describe('ShortcutsHelpDialog', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    window.sessionStorage.clear()
    setShortcutsOff(false)
    shortcutsHelpOpen.value = false
  })

  afterEach(() => {
    for (const wrapper of mounted.splice(0)) {
      wrapper.unmount()
    }
    document.body.innerHTML = ''
  })

  it('ShortcutsHelpDialog_Closed_RendersNothing', async () => {
    const wrapper = mountPanel(['content.view'])
    await flushPromises()

    expect(wrapper.find('dialog').exists()).toBe(false)
  })

  it('ShortcutsHelpDialog_Opened_ListsOnlyTheShortcutsTheUserMayUse', async () => {
    const wrapper = mountPanel(['content.view'])
    shortcutsHelpOpen.value = true
    await flushPromises()

    const dialog = wrapper.get('dialog')
    expect(dialog.get('h2').text()).toBe('Keyboard shortcuts')
    const rows = dialog.findAll('li').map((row) => row.text())
    expect(rows).toHaveLength(1)
    expect(rows[0]).toContain('Search this list')
    expect(rows[0]).toContain('Alt+Shift+F')
    expect(dialog.text()).not.toContain('New case')
    expect(dialog.text()).not.toContain('Save')
  })

  it('ShortcutsHelpDialog_UserMayCreateCases_ListsNewCase', async () => {
    const wrapper = mountPanel(['content.view', 'case.create'])
    shortcutsHelpOpen.value = true
    await flushPromises()

    expect(wrapper.get('dialog').text()).toContain('New case')
    expect(wrapper.get('dialog').text()).toContain('Alt+Shift+N')
  })

  it('ShortcutsHelpDialog_Toggle_TurnsShortcutsOffThenOnAndKeepsTheChoiceInSessionStorage', async () => {
    const wrapper = mountPanel(['content.view'])
    shortcutsHelpOpen.value = true
    await flushPromises()

    await wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Turn shortcuts off')?.trigger('click')

    expect(shortcutsOff.value).toBe(true)
    expect(window.sessionStorage.getItem(SHORTCUTS_OFF_KEY)).toBe('1')
    expect(wrapper.get('dialog').text()).toContain('Shortcuts are off')

    await wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Turn shortcuts on')?.trigger('click')

    expect(shortcutsOff.value).toBe(false)
    expect(window.sessionStorage.getItem(SHORTCUTS_OFF_KEY)).toBeNull()
  })

  it('ShortcutsHelpDialog_Close_ClosesThePanelAndKeepsTheChoice', async () => {
    const wrapper = mountPanel(['content.view'])
    shortcutsHelpOpen.value = true
    await flushPromises()

    await wrapper.get('dialog').findAll('button').find((item) => item.text() === 'Close')?.trigger('click')
    await flushPromises()

    expect(shortcutsHelpOpen.value).toBe(false)
    expect(wrapper.find('dialog').exists()).toBe(false)
  })
})

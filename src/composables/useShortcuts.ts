import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'

/**
 * IFALink-qe07: the one registry of keyboard shortcuts. A screen registers its shortcuts while it is mounted; one
 * document-level `keydown` listener dispatches them. Every shortcut carries a modifier (Alt+Shift+<letter>, or Ctrl/Cmd+S),
 * so none is a single-character shortcut: nothing fires while a letter is typed, and WCAG 2.1.4 (character key shortcuts)
 * does not apply. The user can still turn them all off, in the help panel; the choice is kept for the browser tab in
 * `sessionStorage` (never `localStorage`).
 * <p>
 * Keys are written `Alt+Shift+N` or `Mod+S` (Mod is Ctrl, or Cmd on a Mac) and matched on the physical key (`event.code`), so
 * Option on a Mac, which types another character, does not change the match.
 * <p>
 * Clash check for the chosen combinations (from the vendors' published shortcut lists; not run against each product):
 * NVDA, JAWS and Narrator use Insert or Caps Lock as their key, VoiceOver uses Control+Option or Caps Lock: none uses
 * Alt+Shift+letter. Chrome and Edge use Alt+Shift+T (toolbar), +A, +B and +I, Firefox uses Alt+Shift+letter only for a page's
 * own access keys (the application sets none): N, M, F and K are not among them. Alt+Shift pressed and released on its own
 * switches the keyboard layout on Windows; with a letter it does not. Ctrl/Cmd+S is the browser's Save page, which the
 * shortcut replaces only on a screen with a form to save.
 */

/** The key under which the choice to turn the shortcuts off is kept for the tab. */
export const SHORTCUTS_OFF_KEY = 'ifalink.shortcuts.off'

export interface ShortcutDefinition {
  /** `Alt+Shift+<letter>` or `Mod+S`. */
  keys: string
  /** Short, as the help panel lists it. */
  description: string
  handler: () => void
  /** The shortcut applies only while this is true (a permission, a form open): otherwise it is skipped and not listed. */
  when?: () => boolean
  /** The shortcut belongs to this open dialog: it is the one shortcut set that still works while that dialog is open. */
  dialog?: () => Element | null
}

interface Entry {
  id: number
  definition: ShortcutDefinition
}

function readOff(): boolean {
  try {
    return window.sessionStorage.getItem(SHORTCUTS_OFF_KEY) === '1'
  } catch {
    return false
  }
}

const off = ref(readOff())
/** True while the user has turned the shortcuts off. */
export const shortcutsOff = computed(() => off.value)

export function setShortcutsOff(value: boolean): void {
  off.value = value
  try {
    if (value) {
      window.sessionStorage.setItem(SHORTCUTS_OFF_KEY, '1')
    } else {
      window.sessionStorage.removeItem(SHORTCUTS_OFF_KEY)
    }
  } catch {
    // The choice then lasts for the page only.
  }
}

/** The help panel is open. */
export const shortcutsHelpOpen = ref(false)

const entries = shallowRef<readonly Entry[]>([])
let nextId = 1

/** The shortcuts the user may use now: registered and not ruled out by their own guard. */
export const availableShortcuts = computed(() => entries.value.map((entry) => entry.definition).filter((definition) => definition.when?.() !== false))

interface Combination {
  mod: boolean
  code: string
}

function parse(keys: string): Combination {
  const parts = keys.split('+')
  const letter = (parts[parts.length - 1] ?? '').toUpperCase()
  return { mod: parts[0] === 'Mod', code: `Key${letter}` }
}

function matches(event: KeyboardEvent, keys: string): boolean {
  const combination = parse(keys)
  if (event.code !== combination.code) {
    return false
  }
  if (combination.mod) {
    return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey
  }
  return event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey
}

/** Whether the keys are shown with Cmd (a Mac). */
export function isMacPlatform(): boolean {
  return /mac|iphone|ipad/i.test(navigator.platform)
}

/** The combination as the help panel shows it. */
export function keyLabel(keys: string, mac: boolean = isMacPlatform()): string {
  return keys.replace('Mod', mac ? 'Cmd' : 'Ctrl')
}

function onKeydown(event: KeyboardEvent): void {
  if (off.value || event.defaultPrevented || event.isComposing || event.repeat) {
    return
  }
  const open = document.querySelector('dialog[open]')
  // The latest registration wins, so a screen's shortcut overrides a global one on the same keys.
  for (let index = entries.value.length - 1; index >= 0; index -= 1) {
    const definition = entries.value[index]?.definition
    if (definition === undefined || !matches(event, definition.keys) || definition.when?.() === false) {
      continue
    }
    if (open !== null && open !== (definition.dialog?.() ?? null)) {
      continue
    }
    event.preventDefault()
    definition.handler()
    return
  }
}

function setEntries(next: readonly Entry[]): void {
  const before = entries.value.length
  entries.value = next
  if (before === 0 && next.length > 0) {
    document.addEventListener('keydown', onKeydown)
  } else if (before > 0 && next.length === 0) {
    document.removeEventListener('keydown', onKeydown)
  }
}

/** Registers the shortcuts while the calling component is mounted. */
export function useShortcuts(definitions: readonly ShortcutDefinition[]): void {
  const added = definitions.map((definition): Entry => ({ id: nextId++, definition }))
  onMounted(() => {
    setEntries([...entries.value, ...added])
  })
  onBeforeUnmount(() => {
    setEntries(entries.value.filter((entry) => !added.includes(entry)))
  })
}

/**
 * Submits a page form through its own submit handler (so its checks run), unless its submit button is disabled because
 * the save is already running.
 */
export function requestFormSubmit(form: HTMLFormElement | null | undefined): void {
  if (form === null || form === undefined) {
    return
  }
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[type="submit"]')).filter((button) => button.form === form)
  if (buttons.some((button) => button.disabled) && !buttons.some((button) => !button.disabled)) {
    return
  }
  form.requestSubmit()
}

/** Moves focus to the search box of the list on the page. */
export function focusListSearch(): void {
  document.querySelector<HTMLInputElement>('main input[type="search"], main form[role="search"] input:not([type="hidden"])')?.focus()
}

import { nextTick, watch, type WatchSource } from 'vue'

/**
 * Keeps a combobox's active option visible (UX-03). The pickers keep focus on their input and point at the active option
 * with aria-activedescendant, so the browser does not scroll the list when the arrow keys move: without this, Arrow Down past
 * the visible options made an option active that the user could not see, and Enter chose it.
 *
 * Whenever the active option changes, its listbox is scrolled by the least amount that shows it whole. Only the listbox
 * scrolls, never the page, and focus stays on the input. The listbox is the scrolling element (not a panel around it), which
 * also keeps the scrollable region inside the widget for axe's scrollable-region-focusable rule.
 */
export function useActiveOptionInView(activeOptionId: WatchSource<string | undefined>): void {
  watch(activeOptionId, async (id) => {
    if (id === undefined) {
      return
    }
    await nextTick()
    revealOption(id)
  })
}

/** Scrolls the listbox holding the option with this id so that the option is fully visible. */
export function revealOption(id: string): void {
  const option = document.getElementById(id)
  const list = option?.closest<HTMLElement>('[role="listbox"]')
  if (option === null || list === null || list === undefined) {
    return
  }
  const shown = list.getBoundingClientRect()
  const wanted = option.getBoundingClientRect()
  if (wanted.top < shown.top) {
    list.scrollTop -= shown.top - wanted.top
  } else if (wanted.bottom > shown.bottom) {
    list.scrollTop += wanted.bottom - shown.bottom
  }
}

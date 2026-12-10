import { beforeEach } from 'vitest'
import { setApiClient } from '../api/client'
import { setAuth } from '../auth/auth'
import { stubMatchMedia } from './matchMedia'

// jsdom does not implement the modal <dialog>. A stand-in with what the dialogs rely on: showModal() sets `open`
// and remembers the focused element; close() removes `open`, gives focus back and fires `close`; Escape on an open
// modal dialog, or inside it, fires a cancelable `cancel` and closes the dialog unless that is prevented.
if (!Reflect.has(HTMLDialogElement.prototype, 'showModal')) {
  const returnFocusTo = new WeakMap<HTMLDialogElement, Element | null>()
  const onEscape = function (this: HTMLDialogElement, event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.open && event.target instanceof Element && event.target.closest('dialog') === this) {
      if (this.dispatchEvent(new Event('cancel', { cancelable: true }))) {
        this.close()
      }
    }
  }
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement): void {
    if (!returnFocusTo.has(this)) {
      this.addEventListener('keydown', onEscape)
    }
    returnFocusTo.set(this, document.activeElement)
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement): void {
    if (!this.open) {
      return
    }
    this.removeAttribute('open')
    const element = returnFocusTo.get(this)
    if (element instanceof HTMLElement && element.isConnected) {
      element.focus()
    }
    this.dispatchEvent(new Event('close'))
  }
}

beforeEach(() => {
  // jsdom does not implement scrolling; the router's scrollBehavior calls it.
  window.scrollTo = () => undefined
  // Nor scrolling an element into view; the form error summary calls it.
  Element.prototype.scrollIntoView = () => undefined
  stubMatchMedia(false)
  window.localStorage.clear()
  window.sessionStorage.clear()
  delete document.documentElement.dataset['theme']
  document.documentElement.removeAttribute('style')
  setAuth(null)
  setApiClient(null)
})

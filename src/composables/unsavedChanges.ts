import { onBeforeUnmount, ref, type Ref } from 'vue'
import type { NavigationGuardReturn, Router } from 'vue-router'

/**
 * The warning on unsaved changes when the user navigates away (docs/standards/frontend.md, Forms and validation). An edit form
 * registers a function that says whether it holds changes not yet saved; while any does, a navigation inside the application
 * waits for the user's answer to a dialog (`UnsavedChangesDialog` in the application shell), and closing or reloading the tab
 * shows the browser's own warning. A form is registered while it is mounted, so a screen that is left, or a tab that is
 * changed, takes its form's registration with it.
 */
const checks = new Set<() => boolean>()

/** The answer to the dialog that is open: true to leave and lose the changes, false to stay. Null when none is open. */
const pending: Ref<((leave: boolean) => void) | null> = ref(null)

/** The dialog's state, for the application shell. */
export const unsavedChangesPrompt: Readonly<Ref<((leave: boolean) => void) | null>> = pending

export function hasUnsavedChanges(): boolean {
  return Array.from(checks).some((isDirty) => isDirty())
}

function warnOnUnload(event: BeforeUnloadEvent): void {
  if (hasUnsavedChanges()) {
    event.preventDefault()
  }
}

/** Registers a form for as long as the component that calls this is mounted. */
export function useUnsavedChanges(isDirty: () => boolean): void {
  checks.add(isDirty)
  if (checks.size === 1) {
    window.addEventListener('beforeunload', warnOnUnload)
  }
  onBeforeUnmount(() => {
    checks.delete(isDirty)
    if (checks.size === 0) {
      window.removeEventListener('beforeunload', warnOnUnload)
    }
  })
}

/** Holds a navigation while a form has unsaved changes and the user has not said to leave. One dialog, however many forms are dirty. */
export function unsavedChangesGuard(): () => NavigationGuardReturn | Promise<NavigationGuardReturn> {
  return () => {
    if (!hasUnsavedChanges()) {
      return true
    }
    pending.value?.(false)
    return new Promise<boolean>((resolve) => {
      pending.value = (leave) => {
        pending.value = null
        resolve(leave)
      }
    })
  }
}

export function installUnsavedChangesGuard(router: Router): void {
  router.beforeEach(unsavedChangesGuard())
}

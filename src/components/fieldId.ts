/**
 * The element id of a form field from its name (the key of its errors in the problem details `errors`
 * dictionary, such as `administrator.email`): what `FormField` gives the control, and what the error
 * summary links to. Characters other than letters, digits, hyphens and underscores become hyphens.
 */
export function fieldId(name: string): string {
  return `field-${name.replace(/[^A-Za-z0-9_-]/g, '-')}`
}

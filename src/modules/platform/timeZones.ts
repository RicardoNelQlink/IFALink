import type { SelectOption } from '../../components/SelectInput.vue'

/** The time zone a new tenant starts with (domain model 2.1: `Africa/Johannesburg` for IFALink). */
export const DEFAULT_TIME_ZONE = 'Africa/Johannesburg'

/**
 * The IANA time zones the tenant screens offer, as the browser knows them (`Intl.supportedValuesOf`), sorted, with
 * the default first. The API checks the chosen zone again against the zones the server knows. A zone the tenant
 * already has is always offered, so that editing a tenant never changes its zone by itself.
 */
export function timeZoneOptions(current?: string): SelectOption[] {
  const known = supportedTimeZones()
  const zones = new Set<string>(known)
  if (current !== undefined && current.trim() !== '') {
    zones.add(current)
  }
  zones.delete(DEFAULT_TIME_ZONE)
  const sorted = [...zones].sort((a, b) => a.localeCompare(b, 'en'))
  return [DEFAULT_TIME_ZONE, ...sorted].map((zone) => ({ value: zone, label: zone.replaceAll('_', ' ') }))
}

/** The browser's zones; a browser without `Intl.supportedValuesOf` offers the default alone, and the API checks the value. */
function supportedTimeZones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone')
  } catch {
    return [DEFAULT_TIME_ZONE]
  }
}

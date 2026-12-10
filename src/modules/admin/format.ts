import { shallowRef } from 'vue'

/**
 * The fallback time zone, used until `GET /api/me` has loaded and for a profile that carries none (a platform session): the
 * organisation works in South African time (OI-58). Once the profile is loaded the session store sets the tenant's own zone
 * with {@link setTenantTimeZone}, and every formatter below follows it.
 */
export const TENANT_TIME_ZONE = 'Africa/Johannesburg'

/** The zone in force. A ref, so a screen drawn before the profile loaded is drawn again with the tenant's zone. */
const zone = shallowRef(TENANT_TIME_ZONE)

/** True when the runtime knows the IANA zone name. */
function isKnownZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-ZA', { timeZone: value })
    return true
  } catch {
    return false
  }
}

/** Sets the tenant's IANA time zone from the profile; a missing or unknown name falls back to {@link TENANT_TIME_ZONE}. */
export function setTenantTimeZone(value: string | null | undefined): void {
  zone.value = value !== undefined && value !== null && value !== '' && isKnownZone(value) ? value : TENANT_TIME_ZONE
}

/** The zone in force, as an IANA name. */
export function currentTenantTimeZone(): string {
  return zone.value
}

const formatters = new Map<string, Intl.DateTimeFormat>()

/** The formatter for the locale and options in the zone in force, built once per zone. */
function formatter(locale: string, options: Intl.DateTimeFormatOptions, fixedZone?: string): Intl.DateTimeFormat {
  const timeZone = fixedZone ?? zone.value
  const key = `${locale}|${timeZone}|${JSON.stringify(options)}`
  let found = formatters.get(key)
  if (found === undefined) {
    found = new Intl.DateTimeFormat(locale, { ...options, timeZone })
    formatters.set(key, found)
  }
  return found
}

const dateTime = (): Intl.DateTimeFormat => formatter('en-ZA', { dateStyle: 'medium', timeStyle: 'short' })

/** A moment (an instant from the API) in the tenant's time zone, or a dash when there is none. */
export function formatDateTime(value: string | null): string {
  if (value === null) {
    return '–'
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '–' : dateTime().format(date)
}

const clockFormat = (): Intl.DateTimeFormat => formatter('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false })

/** The time of day of a moment (an instant from the API) in the tenant's time zone, as `HH:mm`, or a dash when there is none. */
export function formatClockTime(value: string | null): string {
  if (value === null) {
    return '–'
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '–' : clockFormat().format(date)
}

const dayOptions: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric' }
const dayFormat = (): Intl.DateTimeFormat => formatter('en-ZA', dayOptions)
/** For a calendar date read at noon UTC: UTC itself, since a zone more than 12 hours ahead (Auckland in summer) would move it to the next day. */
const calendarDayFormat = (): Intl.DateTimeFormat => formatter('en-ZA', dayOptions, 'UTC')
const auditFormat = (): Intl.DateTimeFormat =>
  formatter('en-ZA', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZoneName: 'short' })

/** A calendar date (a date of birth, a submission date, a holiday: `yyyy-MM-dd`, not an instant) as `dd MMM yyyy`. It is read at noon UTC and shown in UTC, so no zone moves it to another day; use {@link formatInstantDay} for a timestamp. */
export function formatDay(value: string): string {
  const date = new Date(`${value.slice(0, 10)}T12:00:00Z`)
  return Number.isNaN(date.getTime()) ? value : calendarDayFormat().format(date)
}

/** The date of an instant (a UTC timestamp from the API) as `dd MMM yyyy` in the tenant's time zone: 23:30 UTC is already the next day in South Africa. */
export function formatInstantDay(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : dayFormat().format(date)
}

const dayText = (): Intl.DateTimeFormat => formatter('en-CA', {})

/** Today as `yyyy-MM-dd` in the tenant's time zone, not the browser's, for "not in the future" checks and "due today". */
export function todayInTenantZone(now: Date = new Date()): string {
  return dayText().format(now)
}

/** A UTC timestamp from the API in the tenant's time zone, with the seconds an audit trail needs and the zone's short name (SAST in South Africa). */
export function formatAuditTime(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '–' : auditFormat().format(date)
}

const minuteFormat = (): Intl.DateTimeFormat => formatter('en-ZA', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

/** A UTC timestamp from the API in the tenant's time zone to the minute, for a list (the detail shows the seconds). */
export function formatAuditMinute(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '–' : minuteFormat().format(date)
}

/** The short name of the tenant's zone for a label: SAST in South Africa, a GMT offset elsewhere where the runtime has no abbreviation. */
export function tenantZoneShortName(now: Date = new Date()): string {
  return formatter('en-ZA', { timeZoneName: 'short' }).formatToParts(now).find((part) => part.type === 'timeZoneName')?.value ?? zone.value
}

/** The offset of the zone in force at an instant, in minutes east of UTC. */
function offsetMinutes(at: number): number {
  const name = formatter('en-US', { timeZoneName: 'longOffset' }).formatToParts(new Date(at)).find((part) => part.type === 'timeZoneName')?.value ?? 'GMT'
  const found = /^GMT(?:([+-])(\d{2}):(\d{2}))?$/.exec(name)
  if (found?.[1] === undefined) {
    return 0
  }
  return (found[1] === '-' ? -1 : 1) * (Number(found[2]) * 60 + Number(found[3]))
}

/**
 * The first or last moment of a calendar day (`yyyy-MM-dd`) in the tenant's time zone as an ISO 8601 text with that zone's offset on
 * that day, for the API's date-time filters: the whole tenant day, whatever the offset or daylight saving.
 */
export function tenantDayBound(day: string, bound: 'start' | 'end'): string {
  const time = bound === 'start' ? '00:00:00' : '23:59:59.999'
  const local = Date.parse(`${day}T${time}Z`)
  if (Number.isNaN(local)) {
    return `${day}T${time}Z`
  }
  // The offset at the local time, found from the instant the first guess of it gives, so a day on which the clocks change is right.
  const offset = offsetMinutes(local - offsetMinutes(local) * 60000)
  const sign = offset < 0 ? '-' : '+'
  const abs = Math.abs(offset)
  return `${day}T${time}${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

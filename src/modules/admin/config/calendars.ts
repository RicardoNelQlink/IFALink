import { useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'

export interface BusinessCalendar {
  id: string
  name: string
  isDefault: boolean
  workingDays: string[]
  version: number
}

export interface Holiday {
  id: string
  calendarId: string
  /** `yyyy-MM-dd` */
  date: string
  name: string
}

export const WEEK_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

export const HOLIDAY_EXISTS = 'calendar.holiday-exists'

function options(signal?: AbortSignal): { signal: AbortSignal } | undefined {
  return signal === undefined ? undefined : { signal }
}

export function loadCalendars(signal?: AbortSignal): Promise<{ items: BusinessCalendar[] }> {
  return useApi().get('/api/admin/calendars', options(signal))
}

export function loadCalendar(id: string, signal?: AbortSignal): Promise<BusinessCalendar> {
  return useApi().get(apiPath('/api/admin/calendars', id), options(signal))
}

/** Every change of a calendar or its holidays carries the reason for it (BA ruling 2 November 2026, IFALink-k7b). */
export function saveCalendar(calendar: BusinessCalendar, name: string, workingDays: readonly string[], isDefault: boolean, reason: string): Promise<BusinessCalendar> {
  return useApi().put(apiPath('/api/admin/calendars', calendar.id), {
    version: calendar.version,
    name: name.trim(),
    workingDays: WEEK_DAYS.filter((day) => workingDays.includes(day)),
    isDefault,
    reason: reason.trim(),
  })
}

export function loadHolidays(id: string, year: number, signal?: AbortSignal): Promise<{ items: Holiday[] }> {
  return useApi().get(`${apiPath('/api/admin/calendars', id, 'holidays')}?year=${String(year)}`, options(signal))
}

export function addHoliday(id: string, date: string, name: string, reason: string): Promise<Holiday> {
  return useApi().post(apiPath('/api/admin/calendars', id, 'holidays'), { date, name: name.trim(), reason: reason.trim() })
}

/** The removal is an action of the holiday, POST .../remove, and the reason for it travels in the body (BA ruling 3 November 2026, IFALink-kau). */
export function removeHoliday(id: string, holidayId: string, reason: string): Promise<void> {
  return useApi().post(apiPath('/api/admin/calendars', id, 'holidays', holidayId, 'remove'), { reason: reason.trim() })
}

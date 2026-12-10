import { afterEach, describe, expect, it, vi } from 'vitest'
import { currentTenantTimeZone, formatAuditMinute, formatAuditTime, formatDateTime, formatDay, formatInstantDay, setTenantTimeZone, TENANT_TIME_ZONE, todayInTenantZone } from './format'

/** Zones far from South Africa (UTC+2): one far ahead, one behind. */
const BROWSER_ZONES = ['Pacific/Auckland', 'America/Los_Angeles'] as const

afterEach(() => {
  vi.unstubAllEnvs()
  setTenantTimeZone(null)
})

describe.each(BROWSER_ZONES)('formatters with the browser in %s', (zone) => {
  function browserIsIn(): void {
    vi.stubEnv('TZ', zone)
    // Guards the test itself: the process really is in another zone than the tenant's.
    expect(new Date(2026, 5, 15).getTimezoneOffset()).not.toBe(-120)
  }

  it('Format_TenantZone_IsSouthAfrica', () => {
    expect(TENANT_TIME_ZONE).toBe('Africa/Johannesburg')
  })

  it('FormatDateTime_AnInstantNearMidnightUtc_ShowsTheSouthAfricanDayAndTime', () => {
    browserIsIn()

    expect(formatDateTime('2026-03-01T22:30:00Z')).toMatch(/^0?2 Mar 2026,? 00:30$/)
    expect(formatDateTime('2026-03-01T21:59:00Z')).toMatch(/^0?1 Mar 2026,? 23:59$/)
    expect(formatDateTime(null)).toBe('–')
    expect(formatDateTime('not a date')).toBe('–')
  })

  it('FormatDay_ADateOnlyValue_IsNeverShifted', () => {
    browserIsIn()

    expect(formatDay('2026-03-01')).toBe('01 Mar 2026')
    expect(formatDay('1980-12-31')).toBe('31 Dec 1980')
    expect(formatDay('2026-03-01T00:00:00')).toBe('01 Mar 2026')
  })

  it('FormatInstantDay_ATimestamp_IsCutInTheTenantZone', () => {
    browserIsIn()

    expect(formatInstantDay('2026-03-01T22:30:00Z')).toBe('02 Mar 2026')
    expect(formatInstantDay('2026-03-01T21:59:59Z')).toBe('01 Mar 2026')
    expect(formatInstantDay('2026-03-01T00:30:00Z')).toBe('01 Mar 2026')
    expect(formatInstantDay('oops')).toBe('oops')
  })

  it('TodayInTenantZone_EitherSideOfMidnightInSouthAfrica_ChangesDayAtTheTenantsMidnight', () => {
    browserIsIn()

    expect(todayInTenantZone(new Date('2026-03-01T21:59:59Z'))).toBe('2026-03-01')
    expect(todayInTenantZone(new Date('2026-03-01T22:00:00Z'))).toBe('2026-03-02')
  })

  it('FormatAuditMinute_AnInstant_IsInTheTenantZone', () => {
    browserIsIn()

    expect(formatAuditMinute('2026-03-01T22:30:00Z')).toMatch(/^0?2 Mar 2026,? 00:30$/)
  })
})

describe('the tenant zone from the profile', () => {
  it('SetTenantTimeZone_AZoneFromTheProfile_MovesEveryFormatter', () => {
    expect(formatDateTime('2026-03-01T22:30:00Z')).toMatch(/^0?2 Mar 2026,? 00:30$/)

    setTenantTimeZone('Pacific/Auckland')

    expect(currentTenantTimeZone()).toBe('Pacific/Auckland')
    expect(formatDateTime('2026-03-01T22:30:00Z')).toMatch(/^0?2 Mar 2026,? 11:30$/)
    expect(formatInstantDay('2026-03-01T11:30:00Z')).toBe('02 Mar 2026')
    expect(formatAuditMinute('2026-03-01T22:30:00Z')).toMatch(/^0?2 Mar 2026,? 11:30$/)
    expect(todayInTenantZone(new Date('2026-03-01T10:59:59Z'))).toBe('2026-03-01')
    expect(todayInTenantZone(new Date('2026-03-01T11:00:00Z'))).toBe('2026-03-02')
    // A calendar date is never shifted by any zone.
    expect(formatDay('2026-03-01')).toBe('01 Mar 2026')
  })

  it('FormatAuditTime_AZoneOtherThanSouthAfrica_NamesThatZoneNotSast', () => {
    expect(formatAuditTime('2026-03-01T22:30:00Z')).toMatch(/00:30:00 SAST$/)

    setTenantTimeZone('America/Los_Angeles')

    expect(formatAuditTime('2026-03-01T22:30:00Z')).toMatch(/14:30:00 (GMT-8|PST)$/)
  })

  it.each([[undefined], [null], [''], ['Not/AZone']])('SetTenantTimeZone_%s_FallsBackToTheConstant', (value) => {
    setTenantTimeZone('Pacific/Auckland')

    setTenantTimeZone(value)

    expect(currentTenantTimeZone()).toBe(TENANT_TIME_ZONE)
  })
})

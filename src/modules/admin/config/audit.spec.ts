import { afterEach, describe, expect, it } from 'vitest'
import { setTenantTimeZone } from '../format'
import { auditExportPath, auditPath, diffValues, isGuid, type AuditFilters } from './audit'

const NONE: AuditFilters = { entityType: '', entityId: '', actor: '', actorName: '', action: '', from: '', to: '', crossTenant: false }

afterEach(() => {
  setTenantTimeZone(null)
})

describe('auditPath', () => {
  it('AuditPath_ATenantZoneOtherThanSouthAfrica_BuildsTheDayBoundsInThatZone', () => {
    setTenantTimeZone('Pacific/Auckland')

    const params = new URL(auditPath({ ...NONE, from: '2026-10-01', to: '2026-10-31' }, null), 'https://example.test').searchParams

    expect(params.get('from')).toBe('2026-10-01T00:00:00+13:00')
    expect(params.get('to')).toBe('2026-10-31T23:59:59.999+13:00')
  })

  it('AuditPath_ADayTheClocksChange_TakesTheOffsetOfEachBound', () => {
    setTenantTimeZone('America/Los_Angeles')

    const params = new URL(auditPath({ ...NONE, from: '2026-11-01', to: '2026-11-01' }, null), 'https://example.test').searchParams

    expect(params.get('from')).toBe('2026-11-01T00:00:00-07:00')
    expect(params.get('to')).toBe('2026-11-01T23:59:59.999-08:00')
  })

  it('AuditPath_NoFilters_AsksForTheFirstPage', () => {
    expect(auditPath(NONE, null)).toBe('/api/admin/audit?limit=50&includeTotal=true')
  })

  it('AuditPath_LaterPages_DoNotAskForTheTotalAgain', () => {
    expect(auditPath(NONE, 'abc=')).toBe('/api/admin/audit?limit=50&cursor=abc%3D')
  })

  it('AuditPath_AllFilters_UsesTheApiNamesAndSouthAfricanDayBounds', () => {
    const path = auditPath({ ...NONE, entityType: ' Branch ', entityId: '00000000-0000-4000-8000-000000000502', actor: '00000000-0000-4000-8000-000000000503', action: 'Updated', from: '2026-10-01', to: '2026-10-31' }, 'abc=')

    const params = new URL(path, 'https://example.test').searchParams
    expect(params.get('entityType')).toBe('Branch')
    expect(params.get('actorUserId')).toBe('00000000-0000-4000-8000-000000000503')
    expect(params.get('action')).toBe('Updated')
    expect(params.get('from')).toBe('2026-10-01T00:00:00+02:00')
    expect(params.get('to')).toBe('2026-10-31T23:59:59.999+02:00')
    expect(params.get('cursor')).toBe('abc=')
  })

  it('AuditPath_CrossTenant_UsesTheReportAndOnlyTheDateRange', () => {
    const path = auditPath({ ...NONE, crossTenant: true, entityType: 'Branch', from: '2026-10-01' }, null)

    expect(path.startsWith('/api/admin/audit/cross-tenant-actions?')).toBe(true)
    expect(path).not.toContain('entityType')
    expect(path).not.toContain('includeTotal')
    expect(path).toContain('from=')
  })
})

describe('auditExportPath', () => {
  it('AuditExportPath_NoFilters_ExportsEverythingWithoutPaging', () => {
    expect(auditExportPath(NONE)).toBe('/api/admin/audit/export')
  })

  it('AuditExportPath_Filters_AreTheListFiltersWithoutLimitOrCursor', () => {
    const path = auditExportPath({ ...NONE, entityType: 'Branch', actor: '00000000-0000-4000-8000-000000000503', actorName: 'Example User', to: '2026-10-31' })

    const params = new URL(path, 'https://example.test').searchParams
    expect(path.startsWith('/api/admin/audit/export?')).toBe(true)
    expect(params.get('entityType')).toBe('Branch')
    expect(params.get('actorUserId')).toBe('00000000-0000-4000-8000-000000000503')
    expect(params.get('to')).toBe('2026-10-31T23:59:59.999+02:00')
    expect(params.has('limit')).toBe(false)
    expect(params.has('actorName')).toBe(false)
  })
})

describe('diffValues', () => {
  it('DiffValues_ChangedAddedRemovedAndSame_ListsChangesFirst', () => {
    const rows = diffValues('{"a":"1","b":"same","c":"gone"}', '{"a":"2","b":"same","d":true}')

    expect(rows?.map((row) => [row.field, row.kind])).toEqual([
      ['a', 'changed'],
      ['c', 'removed'],
      ['d', 'added'],
      ['b', 'same'],
    ])
    expect(rows?.find((row) => row.field === 'd')?.after).toBe('true')
  })

  it('DiffValues_NoBeforeValues_TreatsEveryFieldAsAdded', () => {
    expect(diffValues(null, '{"name":"X"}')?.map((row) => row.kind)).toEqual(['added'])
  })

  it('DiffValues_NotAnObject_ReturnsNullSoTheRawTextIsShown', () => {
    expect(diffValues('not json', '{}')).toBeNull()
    expect(diffValues('[1]', '{}')).toBeNull()
  })
})

describe('isGuid', () => {
  it('IsGuid_RecognisesIdentifiers', () => {
    expect(isGuid('00000000-0000-4000-8000-000000000502')).toBe(true)
    expect(isGuid('12345')).toBe(false)
  })
})

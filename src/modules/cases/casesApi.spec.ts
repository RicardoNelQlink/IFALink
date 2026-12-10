import { describe, expect, it } from 'vitest'
import { installFakeApi } from '../../test/api'
import { CASE_STATUS_OPTIONS, caseListPath, fetchCreationCandidates, fetchReassignmentCandidates, statusLabel, type CaseFilters } from './casesApi'

const EMPTY: CaseFilters = {
  caseType: '',
  status: '',
  productProviderId: '',
  branchId: '',
  brokerConsultantStaffId: '',
  marketingAssistantStaffId: '',
  createdFrom: '',
  createdTo: '',
  completedFrom: '',
  completedTo: '',
  closedAsNtu: false,
  slaBreached: '',
  mine: false,
  due: '',
  initiatedByMe: false,
  membershipOutcome: '',
  search: '',
  sort: '',
}

describe('case statuses', () => {
  it('E04_R02_CaseStatuses_IncludeCancelled_AsAFilterAndALabel', () => {
    expect(CASE_STATUS_OPTIONS.map((option) => option.value)).toEqual(['', 'NotYetStarted', 'InProgress', 'Completed', 'Cancelled'])
    expect(statusLabel('Cancelled')).toBe('Cancelled')
    expect(caseListPath({ ...EMPTY, status: 'Cancelled' }, null)).toContain('status=Cancelled')
  })
})

describe('caseListPath', () => {
  it('CaseListPath_NoFilters_AsksOnlyForThePageSize', () => {
    expect(caseListPath(EMPTY, null)).toBe('/api/cases?limit=50')
  })

  it('CaseListPath_EveryFilter_NamesEachApiParameter', () => {
    const path = caseListPath(
      { ...EMPTY, caseType: 'Servicing', status: 'InProgress', branchId: 'b1', brokerConsultantStaffId: 'bc1', marketingAssistantStaffId: 'ma1', createdFrom: '2026-10-01', closedAsNtu: true, slaBreached: 'true', mine: true, sort: '-slaBreach' },
      'next-1',
    )
    const params = new URLSearchParams(path.split('?')[1])
    expect(Object.fromEntries(params)).toEqual({
      limit: '50',
      caseType: 'Servicing',
      status: 'InProgress',
      branchId: 'b1',
      brokerConsultantStaffId: 'bc1',
      marketingAssistantStaffId: 'ma1',
      createdFrom: '2026-10-01',
      sort: '-slaBreach',
      slaBreached: 'true',
      assignee: 'me',
      closedAsNtu: 'true',
      cursor: 'next-1',
    })
  })
})

describe('caseListPath search', () => {
  it('E04_R03_CaseListPath_Search_NamesTheApiParameter_Encoded', () => {
    expect(caseListPath({ ...EMPTY, search: 'van Wyk & Co' }, null)).toBe('/api/cases?limit=50&search=van+Wyk+%26+Co')
  })
})

describe('caseListPath membership outcome', () => {
  it('K5b_CaseListPath_MembershipOutcome_NamesTheApiParameter', () => {
    expect(caseListPath({ ...EMPTY, membershipOutcome: 'Approved' }, null)).toBe('/api/cases?limit=50&membershipOutcome=Approved')
    expect(caseListPath({ ...EMPTY, caseType: 'Membership', membershipOutcome: 'Rejected' }, null)).toContain('membershipOutcome=Rejected')
  })
})

describe('assignee candidates', () => {
  const page = { items: [{ userId: 'u1', displayName: 'Ada Example', role: 'OperationalAdministrator' }], nextCursor: null, queues: [] }

  it('FetchReassignmentCandidates_SearchAndCursor_AsksTheCaseEndpoint', async () => {
    const api = installFakeApi(() => page)

    await expect(fetchReassignmentCandidates('c1', { search: ' ada ', cursor: 'next-1' })).resolves.toEqual(page)

    const [path] = api.get.mock.calls[0] ?? ['']
    const [route, query] = path.split('?')
    expect(route).toBe('/api/cases/c1/assignee-candidates')
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ limit: '25', search: 'ada', cursor: 'next-1' })
  })

  it('FetchCreationCandidates_TypeAndLinks_NamesEachApiParameter', async () => {
    const api = installFakeApi(() => page)

    await fetchCreationCandidates({ caseType: 'Servicing', brokerId: 'b1', productProviderId: 'p1', policyId: '', limit: 10 })

    const [path] = api.get.mock.calls[0] ?? ['']
    const [route, query] = path.split('?')
    expect(route).toBe('/api/cases/assignee-candidates')
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ limit: '10', caseType: 'Servicing', brokerId: 'b1', productProviderId: 'p1' })
  })
})

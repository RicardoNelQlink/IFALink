import { installFakeApi, type FakeApi } from '../../../test/api'
import type { MasterRecord } from './types'

/** Obviously fake identifiers and records for tests: low-entropy GUIDs and example names. */
export const REGION_ID = '00000000-0000-4000-8000-000000000c01'
export const BRANCH_ID = '00000000-0000-4000-8000-000000000b01'
export const BRANCH_2_ID = '00000000-0000-4000-8000-000000000b02'
export const BROKERAGE_ID = '00000000-0000-4000-8000-000000000d01'
export const CLASSIFICATION_ID = '00000000-0000-4000-8000-000000000e01'
export const BROKER_STATUS_ID = '00000000-0000-4000-8000-000000000e11'
export const PROVIDER_ID = '00000000-0000-4000-8000-000000000f01'
export const PRODUCT_ID = '00000000-0000-4000-8000-000000000f11'
export const VALUE_ID = '00000000-0000-4000-8000-000000000a11'
export const NEW_ID = '00000000-0000-4000-8000-0000000000f9'

export function record(fields: Record<string, string | number | boolean | null>, base: Partial<MasterRecord> = {}): MasterRecord {
  return { id: NEW_ID, code: 'X0001', isActive: true, version: 3, ...base, ...fields }
}

export const REGION = record({ name: 'Example Region', legacyReference: null }, { id: REGION_ID, code: 'RG0001' })
export const BRANCH = record({ name: 'Example Branch', regionId: REGION_ID, legacyReference: 'CPT01' }, { id: BRANCH_ID, code: 'BR0001' })
export const BRANCH_INACTIVE = record({ name: 'Closed Branch', regionId: null, legacyReference: null }, { id: BRANCH_2_ID, code: 'BR0002', isActive: false, version: 7 })
export const BROKERAGE = record(
  {
    name: 'Example Brokerage',
    fspRegistrationNo: '12345',
    businessEntityType: 'Other',
    businessEntityOther: 'Trust',
    telephone: null,
    fax: null,
    physicalAddress: null,
    physicalCode: null,
    postalAddress: null,
    postalCode: null,
    branchId: BRANCH_ID,
    legacyReference: null,
  },
  { id: BROKERAGE_ID, code: 'BK0001' },
)
export const BROKER_CONSULTANT_ID = '00000000-0000-4000-8000-000000000a21'
export const MARKETING_ASSISTANT_ID = '00000000-0000-4000-8000-000000000a22'
export const BROKER = record(
  {
    brokerageId: BROKERAGE_ID,
    branchId: BRANCH_ID,
    firstNames: 'Ada',
    surname: 'Example',
    knownAs: null,
    statusInFsp: 'KeyIndividualPrincipal',
    email: 'ada.example@example.org',
    cellPhone: null,
    telephone: null,
    classificationId: CLASSIFICATION_ID,
    statusId: BROKER_STATUS_ID,
    brokerConsultantStaffId: BROKER_CONSULTANT_ID,
    marketingAssistantStaffId: MARKETING_ASSISTANT_ID,
    legacyReference: null,
  },
  { id: '00000000-0000-4000-8000-000000000d11', code: 'BR-1' },
)
export const STAFF = record(
  { fullName: 'Sam Example', roleType: 'BrokerConsultant', email: null, phone: null, branchId: BRANCH_ID, legacyReference: null },
  { id: '00000000-0000-4000-8000-000000000a21', code: 'SF0001' },
)
export const PROVIDER = record({ name: 'Example Provider', ppAbbr: 'EXP', submissionMode: 'Manual', allowsPmcmContracts: false, legacyReference: null }, { id: PROVIDER_ID, code: 'PP0001' })
export const PRODUCT = record({ providerId: PROVIDER_ID, name: 'Example Cover', productTypeCode: 'L', legacyReference: null }, { id: PRODUCT_ID, code: 'PD0001' })
export const VALUE = record({ name: 'Normal', sortOrder: 2 }, { id: VALUE_ID, code: 'NORMAL' })

const LOOKUPS: Record<string, { id: string; code: string; name: string }[]> = {
  regions: [{ id: REGION_ID, code: 'RG0001', name: 'Example Region' }],
  branches: [
    { id: BRANCH_ID, code: 'BR0001', name: 'Example Branch' },
    { id: '00000000-0000-4000-8000-000000000b03', code: 'BR0003', name: 'Sample Office' },
  ],
  brokerages: [{ id: BROKERAGE_ID, code: 'BK0001', name: 'Example Brokerage' }],
  'broker-classifications': [{ id: CLASSIFICATION_ID, code: 'A', name: 'A (+R1 000 000)' }],
  'broker-statuses': [{ id: BROKER_STATUS_ID, code: 'ACTIVE', name: 'Active' }],
}

const STAFF_LOOKUPS = [
  { id: BROKER_CONSULTANT_ID, code: 'SF0001', name: 'Sam Example', roleType: 'BrokerConsultant' },
  { id: MARKETING_ASSISTANT_ID, code: 'SF0002', name: 'Max Example', roleType: 'MarketingAssistant' },
]

/** Like installFakeApi, and answers the pickers every master data page reads. */
export function fakeMasterDataApi(handler: (path: string, body?: unknown) => unknown): FakeApi {
  return installFakeApi((path, body) => {
    if (path.startsWith('/api/lookups/')) {
      const list = path.slice('/api/lookups/'.length).split('?')[0] ?? ''
      const query = new URLSearchParams(path.split('?')[1] ?? '')
      const term = query.get('search')?.toLowerCase() ?? ''
      const roleType = query.get('roleType')
      const source = list === 'staff' ? STAFF_LOOKUPS.filter((item) => roleType === null || item.roleType === roleType) : (LOOKUPS[list] ?? [])
      return { items: source.filter((item) => item.name.toLowerCase().includes(term)), nextCursor: null }
    }
    return handler(path, body)
  })
}

export function page(...items: MasterRecord[]): { items: MasterRecord[]; nextCursor: null } {
  return { items, nextCursor: null }
}

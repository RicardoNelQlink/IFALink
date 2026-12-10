import { useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'
import type { KeysetPage } from '../../../composables/useKeysetList'
import { recordedValue, type ConfigurationChange } from '../config/history'

/** A rate set version as the rate set versions screen shows it (E16-R15); `version` is the row version sent back on publish. */
export interface RateSetVersion {
  id: string
  versionNo: number
  /** `Draft` or `Published`; there is no approval state (E16-R09 withdrawn). */
  status: string
  /** `yyyy-MM-dd`; null until it is published. */
  effectiveFrom: string | null
  createdByUserId: string | null
  /** The display name of the user who created the version; null for the version seeded at onboarding or a user no longer found. */
  createdByName: string | null
  publishedByUserId: string | null
  /** The display name of the user who published the version; null while it is a draft, for the seeded version, or a user no longer found. */
  publishedByName: string | null
  publishedAt: string | null
  createdAt: string
  version: number
}

export const DRAFT = 'Draft'
export const PUBLISHED = 'Published'

/** The problem codes the rate set endpoints give that a screen words itself. */
export const OPEN_VERSION_EXISTS = 'rateset.open-version-exists'
export const NO_PUBLISHED_VERSION = 'rateset.no-published-version'
export const NOT_DRAFT = 'rateset.not-draft'

const PAGE_SIZE = 50
const ROUTE = '/api/commissions/rate-sets'

function options(signal?: AbortSignal): { signal: AbortSignal } | undefined {
  return signal === undefined ? undefined : { signal }
}

export function isDraft(rateSet: RateSetVersion): boolean {
  return rateSet.status === DRAFT
}

export function loadRateSets(cursor: string | null, signal?: AbortSignal): Promise<KeysetPage<RateSetVersion>> {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE) })
  if (cursor !== null) {
    params.set('cursor', cursor)
  }
  return useApi().get<KeysetPage<RateSetVersion>>(`${ROUTE}?${params.toString()}`, options(signal))
}

export function loadRateSet(id: string, signal?: AbortSignal): Promise<RateSetVersion> {
  return useApi().get<RateSetVersion>(apiPath(ROUTE, id), options(signal))
}

/** Creates a draft holding a copy of the current published version's tables; refused while another draft exists. */
export function createDraft(): Promise<RateSetVersion> {
  return useApi().post<RateSetVersion>(ROUTE)
}

/** E16-R15: publishes a draft from the date given; there is no approval step. */
export function publishRateSet(rateSet: RateSetVersion, effectiveFrom: string): Promise<RateSetVersion> {
  return useApi().post<RateSetVersion>(apiPath(ROUTE, rateSet.id, 'publish'), { effectiveFrom, version: rateSet.version })
}

/** The change history of the rate set versions, their tables and the revenue per case (IFALink-kc12). */
export const RATE_SET_HISTORY_PATH = `${ROUTE}/history`

/** The change history of one version: the version itself and the entries of its tables (Figma frame 60f). */
export function rateSetVersionHistoryPath(id: string): string {
  return apiPath(ROUTE, id, 'history')
}

/**
 * Who created or published a version, by name: the user's display name, "Unknown user" for an identifier the API could not
 * name, and a dash when there is no user (the version seeded at onboarding, or a draft not yet published).
 */
export function userName(name: string | null, id: string | null): string {
  if (name !== null) {
    return name
  }
  return id === null ? '–' : 'Unknown user'
}

/** The records of the rate set history, as the rate set screens name them. */
const HISTORY_RECORDS: Readonly<Record<string, string>> = {
  RateSetVersion: 'Rate set version',
  ProductType: 'Product type',
  FormulaAssignment: 'Formula assignment',
  RateLookupEntry: 'Rate lookup entry',
  EntryType: 'Entry type',
  BcCommissionRate: 'BC commission rate',
  RevenuePerCase: 'Revenue per case',
  PpRate: 'PP rate',
  OvationTier: 'Ovation tier',
  SanlamAdSubtype: 'Sanlam AD subtype',
  SanlamAhSubtype: 'Sanlam AH subtype',
  CadizAhSubtype: 'Cadiz AH subtype',
}

/** A change's record in the rate set history: the table's name, with the version number or the code the change recorded. */
export function rateSetRecordLabel(change: ConfigurationChange): string | undefined {
  const record = HISTORY_RECORDS[change.entityType]
  if (record === undefined) {
    return undefined
  }
  const name = change.entityType === 'RateSetVersion' ? recordedValue(change, 'version_no') : (recordedValue(change, 'code') ?? recordedValue(change, 'provider_abbreviation'))
  return name === undefined ? record : `${record}: ${name}`
}

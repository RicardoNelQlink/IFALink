import { useApi } from '../../../api/client'
import { humanise } from './common'

/** The end action of one record type as `GET /api/admin/retention/record-types` serves it (E10-R12, ADR-0030). */
export interface RecordTypeRetention {
  recordType: string
  endAction: string
  anchor: string
  isDefault: boolean
  /** Null while the seeded default applies and no action has been stored for the type. */
  version: number | null
}

export interface RecordRetentionSettings {
  /** The tenant's retention setting (ADR-0056); null while it is Indefinite. */
  periodYears: number | null
  endActions: string[]
  recordTypes: RecordTypeRetention[]
  /** FR08.4: false until the tenant enables automatic deletion; no end action is taken while it is false. */
  automaticDeletionEnabled?: boolean
}

export interface RecordRetentionChange {
  recordType: string
  version: number | null
  endAction: string
}

const RECORD_TYPE_LABELS: Readonly<Record<string, string>> = {
  Client: 'Client',
  Policy: 'Policy',
  Case: 'Case (its tasks follow the case)',
  BrokerRelationship: 'Broker relationship information',
}

const ANCHOR_LABELS: Readonly<Record<string, string>> = {
  PolicyTerminatedOrCaseClosedWithoutPolicy: 'Policy lapsed or cancelled, or its cases closed when no policy was issued',
  CaseClosed: 'Case closed or cancelled',
  LastActiveContractTerminated: 'Last active contract terminated',
}

export function recordTypeLabel(recordType: string): string {
  return RECORD_TYPE_LABELS[recordType] ?? humanise(recordType)
}

export function anchorLabel(anchor: string): string {
  return ANCHOR_LABELS[anchor] ?? humanise(anchor)
}

export function loadRecordRetention(signal?: AbortSignal): Promise<RecordRetentionSettings> {
  return useApi().get('/api/admin/retention/record-types', signal === undefined ? undefined : { signal })
}

/** Every write of the retention configuration carries the reason for the change. */
export function saveRecordRetention(recordTypes: RecordRetentionChange[], reason: string): Promise<RecordRetentionSettings> {
  return useApi().put('/api/admin/retention/record-types', { recordTypes, reason: reason.trim() })
}

/** The rows whose chosen end action differs from the stored one, with the version each was read at. */
export function changedEndActions(types: readonly RecordTypeRetention[], drafts: Readonly<Record<string, string>>): RecordRetentionChange[] {
  return types
    .filter((item) => (drafts[item.recordType] ?? item.endAction) !== item.endAction)
    .map((item) => ({ recordType: item.recordType, version: item.version, endAction: drafts[item.recordType] ?? item.endAction }))
}

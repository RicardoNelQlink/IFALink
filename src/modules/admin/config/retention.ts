import { useApi } from '../../../api/client'

export interface RetentionDocumentType {
  documentTypeId: string
  code: string
  name: string
  isActive: boolean
  periodYears: number
  isDefault: boolean
  /** Null while the default applies and no period has been stored for the type. */
  version: number | null
}

/** The tenant's retention periods as `GET /api/admin/retention` serves them (E10-R09). */
export interface RetentionSettings {
  defaultPeriodYears: number
  minimumPeriodYears: number
  maximumPeriodYears: number
  anchors: string[]
  documentTypes: RetentionDocumentType[]
  /** FR08.4: false until the tenant enables automatic deletion; nothing is deleted while it is false. */
  automaticDeletionEnabled?: boolean
  /** ADR-0056: true while the tenant's retention setting is Indefinite; then no document is deleted, whatever its period. */
  retentionIndefinite?: boolean
}

export interface RetentionChange {
  documentTypeId: string
  version: number | null
  periodYears: number
}

export interface FolderPattern {
  pattern: string
  isDefault: boolean
  version: number | null
  tokens: string[]
}

export function loadRetention(signal?: AbortSignal): Promise<RetentionSettings> {
  return useApi().get('/api/admin/retention', signal === undefined ? undefined : { signal })
}

/** Every write of the document configuration carries the reason for the change (BA ruling 2 November 2026, IFALink-k8a). */
export function saveRetention(documentTypes: RetentionChange[], reason: string): Promise<RetentionSettings> {
  return useApi().put('/api/admin/retention', { documentTypes, reason: reason.trim() })
}

export function loadFolderPattern(signal?: AbortSignal): Promise<FolderPattern> {
  return useApi().get('/api/admin/document-folder-pattern', signal === undefined ? undefined : { signal })
}

export function saveFolderPattern(version: number | null, pattern: string, reason: string): Promise<FolderPattern> {
  return useApi().put('/api/admin/document-folder-pattern', { version, pattern: pattern.trim(), reason: reason.trim() })
}

/** A whole number of years, or null when the text is not one. */
export function parseYears(text: string): number | null {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : null
}

/** What is wrong with a typed period, or undefined when it is acceptable. */
export function periodProblem(text: string, minimum: number, maximum: number): string | undefined {
  const years = parseYears(text)
  if (years === null || years < minimum || years > maximum) {
    return `Enter a whole number of years from ${String(minimum)} to ${String(maximum)}.`
  }
  return undefined
}

/** The rows whose typed period differs from the stored one, with the version each was read at. */
export function changedRows(types: readonly RetentionDocumentType[], drafts: Readonly<Record<string, string>>): RetentionChange[] {
  const changes: RetentionChange[] = []
  for (const item of types) {
    const years = parseYears(drafts[item.documentTypeId] ?? String(item.periodYears))
    if (years !== null && years !== item.periodYears) {
      changes.push({ documentTypeId: item.documentTypeId, version: item.version, periodYears: years })
    }
  }
  return changes
}

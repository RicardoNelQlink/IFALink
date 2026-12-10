import { useApi, type DownloadedFile } from '../../../api/client'

export type SubjectType = 'Broker' | 'Client'

/** The body of `POST /api/admin/data-subject-export` (`audit.view`, E10-R13): a broker by identifier, or a client by surname, initials and optionally date of birth. */
export interface DataSubjectRequest {
  subjectType: SubjectType
  brokerId?: string
  surname?: string
  initials?: string
  dateOfBirth?: string
}

export const SUBJECT_OPTIONS = [
  { value: 'Broker', label: 'Broker' },
  { value: 'Client', label: 'Client' },
] as const

/** Asks for the export and returns the file the API serves, byte for byte, with the file name it suggests. */
export function requestDataSubjectExport(request: DataSubjectRequest): Promise<DownloadedFile> {
  return useApi().downloadPost('/api/admin/data-subject-export', request)
}

/** The name used when the API suggests none; it is built as the API builds its own, from the time of the export. */
export function exportFileName(now: Date): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  return `data-subject-export-${stamp}.json`
}

import { useApi } from '../../../api/client'
import { apiPath } from '../../../api/path'

/**
 * A provider-specific field of the New Business and Increase capture screen (E02-R17, docs/spec/01-domain-model.md 5.4),
 * as `/api/admin/providers/{id}/capture-fields` serves it.
 */
export interface CaptureField {
  id: string
  productProviderId: string
  /** The section heading the field shows under, for example "Sanlam and FMI". */
  sectionCode: string
  /** The policy field. */
  fieldCode: string
  isRequired: boolean
  isActive: boolean
  version: number
}

/** The policy fields a provider section may hold, with the label the screen gives them (E03-R19). */
export const CAPTURE_FIELD_OPTIONS: readonly { value: string; label: string }[] = [{ value: 'escalation_pct', label: 'Escalation %' }]

/** The label of a field code; the code itself for one this screen does not know. */
export function captureFieldLabel(code: string): string {
  return CAPTURE_FIELD_OPTIONS.find((option) => option.value === code)?.label ?? code
}

function path(providerId: string, ...rest: string[]): string {
  return apiPath('/api/admin/providers', providerId, 'capture-fields', ...rest)
}

export async function listCaptureFields(providerId: string, signal?: AbortSignal): Promise<CaptureField[]> {
  const page = await useApi().get<{ items: CaptureField[] }>(path(providerId), signal === undefined ? undefined : { signal })
  return page.items
}

/** Every write of the capture fields carries the reason for the change (BA ruling 2 November 2026); the API refuses one without. */
export function addCaptureField(providerId: string, sectionCode: string, fieldCode: string, isRequired: boolean, reason: string): Promise<CaptureField> {
  return useApi().post<CaptureField>(path(providerId), { sectionCode: sectionCode.trim(), fieldCode, isRequired, reason: reason.trim() })
}

export function setCaptureFieldRequired(field: CaptureField, isRequired: boolean, reason: string): Promise<CaptureField> {
  return useApi().put<CaptureField>(path(field.productProviderId, field.id), { isRequired, version: field.version, reason: reason.trim() })
}

export function setCaptureFieldActive(field: CaptureField, active: boolean, reason: string): Promise<CaptureField> {
  return useApi().post<CaptureField>(`${path(field.productProviderId, field.id)}/${active ? 'reactivate' : 'deactivate'}`, { reason: reason.trim() })
}

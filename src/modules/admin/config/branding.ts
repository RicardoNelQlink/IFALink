import { useApi } from '../../../api/client'
import { contrastRatio, textOn } from '../../../stores/tenantBranding'

/** The tenant branding as `GET /api/admin/branding` serves it. */
export interface BrandingRecord {
  productName: string
  primaryColour: string
  accentColour: string
  hasLogo: boolean
  hasFavicon: boolean
  version: number
}

/**
 * The light-theme surfaces a tenant colour sits on: `--bg-surface`, `--bg-app` and `--bg-subtle`
 * in styles/tokens.css, repeated here because a contrast ratio needs the numbers. Tenant colours
 * apply to the light theme only (stores/tenantBranding.ts), so these are the surfaces that matter.
 */
export const LIGHT_SURFACES = [
  { token: 'bg-surface', value: '#ffffff' },
  { token: 'bg-app', value: '#f3f5f9' },
  { token: 'bg-subtle', value: '#eef2f8' },
] as const

/** WCAG 2.1 AA: 4.5:1 for text, 3:1 for the boundary of a control or an icon. */
export const TEXT_CONTRAST = 4.5
export const GRAPHIC_CONTRAST = 3

const HEX = /^#[0-9a-fA-F]{6}$/

export function isHexColour(value: string): boolean {
  return HEX.test(value.trim())
}

export interface ContrastCheck {
  label: string
  ratio: number
  required: number
  passes: boolean
}

function check(label: string, first: string, second: string, required: number): ContrastCheck {
  const ratio = Math.round(contrastRatio(first, second) * 100) / 100
  return { label, ratio, required, passes: ratio >= required }
}

/**
 * The contrast of a chosen colour: the text the application puts on it (white or black, whichever
 * reads better) and, for the accent, the accent against each light surface (buttons and focus
 * rings sit on them). An invalid colour has no checks.
 */
export function bannerChecks(primary: string): ContrastCheck[] {
  const colour = primary.trim().toLowerCase()
  return isHexColour(colour) ? [check('Banner text on the primary colour', textOn(colour), colour, TEXT_CONTRAST)] : []
}

export function accentChecks(accent: string): ContrastCheck[] {
  const colour = accent.trim().toLowerCase()
  if (!isHexColour(colour)) {
    return []
  }
  return [
    check('Button text on the accent colour', textOn(colour), colour, TEXT_CONTRAST),
    ...LIGHT_SURFACES.map((surface) => check(`Accent colour on ${surface.token}`, colour, surface.value, GRAPHIC_CONTRAST)),
  ]
}

export function loadBranding(signal?: AbortSignal): Promise<BrandingRecord> {
  return useApi().get<BrandingRecord>('/api/admin/branding', signal === undefined ? undefined : { signal })
}

/** Every change carries the reason for it (BA ruling 2 November 2026, IFALink-k7b); the API refuses one without. */
export function saveBranding(version: number, productName: string, primaryColour: string, accentColour: string, reason: string): Promise<BrandingRecord> {
  return useApi().put<BrandingRecord>('/api/admin/branding', {
    version,
    productName: productName.trim(),
    primaryColour: primaryColour.trim().toLowerCase(),
    accentColour: accentColour.trim().toLowerCase(),
    reason: reason.trim(),
  })
}

/**
 * Uploads the logo or favicon (a PNG or SVG; the favicon may also be an ICO) with the reason for the change in the form
 * field `reason`. The API checks type and size again.
 */
export function uploadBrandingImage(kind: 'logo' | 'favicon', file: File, reason: string): Promise<BrandingRecord> {
  const form = new FormData()
  form.append('file', file)
  form.append('reason', reason.trim())
  return useApi().postForm<BrandingRecord>(`/api/admin/branding/${kind}`, form)
}

export const MAX_LOGO_BYTES = 512 * 1024
export const MAX_FAVICON_BYTES = 128 * 1024

/** The browser-side check before upload; null when the file is acceptable. */
export function imageProblem(kind: 'logo' | 'favicon', file: File): string | null {
  const limit = kind === 'logo' ? MAX_LOGO_BYTES : MAX_FAVICON_BYTES
  const types = kind === 'logo' ? ['image/png', 'image/svg+xml'] : ['image/png', 'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon']
  if (!types.includes(file.type)) {
    return kind === 'logo' ? 'Choose a PNG or SVG image.' : 'Choose a PNG, SVG or ICO image.'
  }
  return file.size > limit ? `The file must be at most ${String(limit / 1024)} KB.` : null
}

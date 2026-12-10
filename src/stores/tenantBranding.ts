import type { Branding, BrandingColours } from './branding'

/**
 * The tenant branding the API returns: `GET /api/me` (`branding`, after sign-in, from the user's
 * tenant) and the anonymous `GET /api/branding?hostname=` for the sign-in page (OI-23), which has
 * the same name and colours without the logo flags and version.
 */
export interface TenantBrandingView {
  productName: string
  primaryColour: string
  accentColour: string
  hasLogo?: boolean
  hasFavicon?: boolean
  version?: number
}

const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/

/** Black or white text on a tenant colour: one of the two always reaches at least 4.58:1. */
const DARK_TEXT = '#000000'
const LIGHT_TEXT = '#ffffff'

function channels(hex: string): [number, number, number] {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)) as [number, number, number]
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = channels(hex).map((value) => {
    const c = value / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first)
  const b = relativeLuminance(second)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** White or dark text, whichever reads better on the background (WCAG 2.1 AA needs 4.5:1). */
export function textOn(background: string): string {
  return contrastRatio(LIGHT_TEXT, background) >= contrastRatio(DARK_TEXT, background) ? LIGHT_TEXT : DARK_TEXT
}

/** Moves a colour towards another by the given fraction. */
function mix(from: string, to: string, fraction: number): string {
  const a = channels(from)
  const b = channels(to)
  return `#${a.map((value, index) => Math.round(value + ((b[index] ?? value) - value) * fraction).toString(16).padStart(2, '0')).join('')}`
}

/**
 * Maps the tenant's two colours onto the allow-listed tokens (E01-R07): the primary colour is the
 * banner (as the IFAnet banner in its brand guide), the accent colour the accent. The text colours
 * on them are chosen for contrast rather than taken from the tenant. Applied to the light theme
 * only: the signed-off dark theme keeps its own palette, so contrast there never depends on a
 * tenant's choice. A colour that is not `#rrggbb` is ignored.
 */
export function brandingFromTenant(view: TenantBrandingView | null | undefined): Branding {
  if (view === null || view === undefined) {
    return {}
  }
  const colours: BrandingColours = {}
  if (HEX_COLOUR.test(view.primaryColour)) {
    const nav = view.primaryColour.toLowerCase()
    const onNav = textOn(nav)
    colours['bg-nav'] = nav
    colours['text-on-nav'] = onNav
    colours['text-on-nav-muted'] = onNav
    // The active item moves away from the text colour, so its text keeps at least the banner's contrast.
    colours['nav-active'] = mix(nav, onNav === LIGHT_TEXT ? DARK_TEXT : LIGHT_TEXT, 0.25)
  }
  if (HEX_COLOUR.test(view.accentColour)) {
    const accent = view.accentColour.toLowerCase()
    colours['accent-primary'] = accent
    colours['text-on-accent'] = textOn(accent)
  }
  return { name: view.productName, productLabel: view.productName, colours }
}

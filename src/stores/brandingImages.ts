import { useApi } from '../api/client'
import { useBrandingStore } from './branding'
import type { TenantBrandingView } from './tenantBranding'

/**
 * Serves the tenant's logo and favicon to the page (E01-R07). The API sends the images only to signed-in users of
 * the tenant, so they are fetched with the user's token and shown from object addresses made here; a plain image
 * address could not carry the token. A failed fetch leaves the default mark and icon: branding never blocks the page.
 */
let logoObjectUrl: string | null = null
let faviconObjectUrl: string | null = null
let generation = 0

function release(url: string | null): void {
  if (url !== null) {
    URL.revokeObjectURL(url)
  }
}

function faviconLink(): HTMLLinkElement {
  const existing = document.head.querySelector<HTMLLinkElement>('link[rel~="icon"]')
  if (existing !== null) {
    return existing
  }
  const link = document.createElement('link')
  link.rel = 'icon'
  document.head.appendChild(link)
  return link
}

/** Fetches and applies the logo and favicon the branding says are set; the earlier ones are released first. */
export async function applyBrandingImages(view: TenantBrandingView | null | undefined): Promise<void> {
  generation += 1
  const mine = generation
  const store = useBrandingStore()
  release(logoObjectUrl)
  release(faviconObjectUrl)
  logoObjectUrl = null
  faviconObjectUrl = null
  store.setLogoUrl(null)
  if (view === null || view === undefined) {
    return
  }
  if (view.hasLogo !== true && view.hasFavicon !== true) {
    return
  }
  const api = useApi()
  const [logo, favicon] = await Promise.all([
    view.hasLogo === true ? api.getBlob('/api/branding/logo').catch(() => null) : Promise.resolve(null),
    view.hasFavicon === true ? api.getBlob('/api/branding/favicon').catch(() => null) : Promise.resolve(null),
  ])
  if (mine !== generation) {
    return
  }
  if (logo !== null) {
    logoObjectUrl = URL.createObjectURL(logo)
    store.setLogoUrl(logoObjectUrl)
  }
  if (favicon !== null) {
    faviconObjectUrl = URL.createObjectURL(favicon)
    faviconLink().href = faviconObjectUrl
  }
}

/** Forgets the images (sign-out) and removes the icon it set. */
export function clearBrandingImages(): void {
  generation += 1
  release(logoObjectUrl)
  release(faviconObjectUrl)
  logoObjectUrl = null
  faviconObjectUrl = null
  useBrandingStore().setLogoUrl(null)
  const link = document.head.querySelector<HTMLLinkElement>('link[rel~="icon"]')
  if (link !== null && link.href.startsWith('blob:')) {
    link.remove()
  }
}

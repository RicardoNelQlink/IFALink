import { useBrandingStore } from './branding'
import { useSessionStore } from './session'
import { brandingFromTenant, type TenantBrandingView } from './tenantBranding'

/** ADR-0070: the longest start-up waits for the host name branding after the sign-in handling has ended. */
export const STARTUP_BRANDING_WAIT_MS = 500

/** The anonymous read of the branding of the tenant a host name belongs to (OI-23), shared with the sign-in page. */
export function hostBrandingPath(hostname: string): string {
  return `/api/branding?hostname=${encodeURIComponent(hostname)}`
}

/**
 * Reads the branding of this host name before anything else exists: a plain `fetch`, because the API client is made
 * after the sign-in handling and this read must run alongside it; it sends no token and no cookie. Resolves to null,
 * and never rejects, when the read fails, answers with an error, is not JSON, or finds no tenant for the host.
 */
export async function readHostBranding(apiBaseUrl: string): Promise<TenantBrandingView | null> {
  try {
    const response = await fetch(`${apiBaseUrl}${hostBrandingPath(window.location.hostname)}`, {
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) {
      return null
    }
    const view = (await response.json()) as unknown
    return typeof view === 'object' && view !== null ? (view as TenantBrandingView) : null
  } catch {
    return null
  }
}

/** Applies the host name branding unless `/api/me` has already answered or the session is a platform session. */
function applyIfStillWanted(view: TenantBrandingView | null): void {
  if (view === null) {
    return
  }
  const session = useSessionStore()
  if (session.profileBrandingApplied || session.isPlatform) {
    return
  }
  useBrandingStore().apply(brandingFromTenant(view))
}

/**
 * Waits for the read for at most `waitMs`, so the application never mounts later than that, and applies the answer.
 * An answer that comes after the wait is applied when it arrives, unless `/api/me` has answered by then.
 */
export async function applyStartupBranding(
  pending: Promise<TenantBrandingView | null>,
  waitMs: number = STARTUP_BRANDING_WAIT_MS,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const cap = new Promise<'late'>((resolve) => {
    timer = setTimeout(() => {
      resolve('late')
    }, waitMs)
  })
  const first = await Promise.race([pending, cap])
  clearTimeout(timer)
  if (first === 'late') {
    void pending.then((view) => {
      applyIfStillWanted(view)
    })
    return
  }
  applyIfStillWanted(first)
}

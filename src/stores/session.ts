import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { ApiError, useApi } from '../api/client'
import { setTenantTimeZone } from '../modules/admin/format'
import { useBrandingStore } from './branding'
import { clearFormDrafts, formDraftOwner, keepFormDraftsOnlyFor } from './formDrafts'
import { listCacheIdentity, useListCacheStore } from './listCache'
import { useNoticeStore } from './notices'
import { applyBrandingImages, clearBrandingImages } from './brandingImages'
import { brandingFromTenant, type TenantBrandingView } from './tenantBranding'

/** The data scope summary of `GET /api/me`, for labelling and filtering screens. */
export interface ScopeSummary {
  tenantWide: boolean
  tenantWideForAdministration: boolean
  national: boolean
  tenantWideForReporting: boolean
  branchIds: string[]
  regionIds: string[]
  brokerageIds: string[]
  providerIds: string[]
  teamBranchIds: string[]
}

/**
 * ADR-0037: the tenant a Super User selected to view read-only, from `GET /api/me`: the selection, the tenant, when
 * the selection expires (it is not renewed by use), and whether the tenant is Suspended, in which the Super User may also
 * place and release a legal hold (the amendment of 18 November 2026).
 */
export interface CrossTenantSession {
  selectionId: string
  tenantId: string
  tenantCode: string
  tenantName: string
  expiresAt: string
  tenantSuspended?: boolean
}

/** `GET /api/me` (E01-R19): who the signed-in user is and what the browser may show them. */
export interface MeView {
  userId: string
  tenantId: string
  email: string
  displayName: string
  roles: string[]
  permissions: string[]
  scope: ScopeSummary
  landingScreen: string
  landingScreenPreference: string | null
  landingScreenOptions: string[]
  branding: TenantBrandingView | null
  /** The tenant's IANA time zone, in which times are shown; absent for a platform session, which uses the fallback. */
  timeZone?: string
  /** ADR-0037: true for a Super User viewing the tenant they selected; their permissions are the Read codes only. */
  isCrossTenant?: boolean
  crossTenant?: CrossTenantSession | null
}

/**
 * `GET /api/platform/me`: the platform super user's profile, answered instead of `/api/me` for an
 * identity that is no tenant user. It has no tenant, roles, scope, branding, display name or e-mail address.
 */
export interface PlatformMeView {
  userId: string
  permissions: string[]
  isPlatformUser: boolean
  landingScreen: string
}

/** What the account menu calls a platform super user: the profile read returns no name. */
export const PLATFORM_DISPLAY_NAME = 'Platform administrator'

/** The landing route of a platform session. */
export const PLATFORM_LANDING_ROUTE = '/platform'

/** ADR-0037: why a Super User's view of a tenant ends. */
export type CrossTenantEndReason = 'Ended' | 'SignedOut'

/** ADR-0037: ends the Super User's open tenant selection (`tenant.manage`). Ending when none is open succeeds. */
export async function endTenantSelection(reason: CrossTenantEndReason): Promise<unknown> {
  // ADR-0064: the lists kept for the tenant go at once, before the API acts for no tenant, and again once it has.
  const lists = useListCacheStore()
  lists.clear()
  // ADR-0067: and every unsaved form draft, kept for the tenant whose view ends.
  clearFormDrafts()
  try {
    return await useApi().post('/api/platform/tenant-selection/end', { reason })
  } finally {
    lists.clear()
    clearFormDrafts()
  }
}

/**
 * The route each resolved landing screen opens (02-roles-and-permissions section 6, FR01.3 of 27 October 2026):
 * the Admin Portal for the Super User, My cases dashboard for the System Administrator, Operational Administrator
 * and Executive Assistant, My team's cases dashboard for the Operational Manager, and Reporting for the Executive
 * Viewer, General Manager and General User. My cases dashboard is the own-work view of the Case/Task dashboard and My
 * team's cases dashboard its Operational Manager view (E11-R06).
 */
export const LANDING_ROUTES: Readonly<Record<string, string>> = {
  platform: PLATFORM_LANDING_ROUTE,
  'my-cases-dashboard': '/dashboards/case-task?view=own',
  'team-cases-dashboard': '/dashboards/case-task?view=manager',
  reporting: '/reports',
  home: '/',
}

export type SessionStatus = 'signed-out' | 'loading' | 'ready' | 'error'

/** Initials for the banner avatar: first and last word of the name, else the e-mail address. */
export function initialsOf(displayName: string, email: string): string {
  const words = displayName.trim().split(/\s+/).filter((word) => word !== '')
  const first = words[0]
  const last = words.length > 1 ? words[words.length - 1] : undefined
  if (first !== undefined) {
    return `${first.charAt(0)}${last?.charAt(0) ?? ''}`.toUpperCase()
  }
  return email.trim().charAt(0).toUpperCase()
}

/**
 * The signed-in user (frontend standard: shared by every screen, cleared on sign-out). Permissions
 * here only decide what the browser shows; the API checks every request again.
 */
/** A platform profile in the shape the shell reads: no tenant, roles, scope or branding. */
function platformProfile(view: PlatformMeView): MeView {
  if (!view.isPlatformUser) {
    throw new Error('Not a platform profile.')
  }
  return {
    userId: view.userId,
    tenantId: '',
    email: '',
    displayName: PLATFORM_DISPLAY_NAME,
    roles: [],
    permissions: view.permissions,
    scope: {
      tenantWide: false,
      tenantWideForAdministration: false,
      national: false,
      tenantWideForReporting: false,
      branchIds: [],
      regionIds: [],
      brokerageIds: [],
      providerIds: [],
      teamBranchIds: [],
    },
    landingScreen: view.landingScreen,
    landingScreenPreference: null,
    landingScreenOptions: [],
    branding: null,
  }
}

export const useSessionStore = defineStore('session', () => {
  const status = ref<SessionStatus>('signed-out')
  const me = shallowRef<MeView | null>(null)
  const error = shallowRef<ApiError | null>(null)
  /** Set when a sign-in (or an activation) has just completed: the next arrival at `/` opens the landing screen. */
  const landingPending = ref(false)
  /** True for a platform super user's session: no tenant, no tenant branding, no tenant-only features. */
  const isPlatform = ref(false)
  /**
   * True once `GET /api/me` has answered and its branding has been applied (ADR-0070): the branding read by host name at
   * start-up is never applied after that. Not reset on sign-out, because that read happens once, at start-up.
   */
  const profileBrandingApplied = ref(false)
  /** Set when neither profile could be read because access was refused; the guard shows the not-permitted view. */
  const accessRefused = ref(false)
  /** ADR-0037: the tenant a platform super user is viewing read-only, or null. */
  const crossTenant = computed<CrossTenantSession | null>(() => (me.value?.isCrossTenant === true ? (me.value.crossTenant ?? null) : null))

  const permissions = computed(() => new Set(me.value?.permissions ?? []))
  const displayName = computed(() => me.value?.displayName ?? '')
  const email = computed(() => me.value?.email ?? '')
  const initials = computed(() => (me.value === null ? '' : initialsOf(me.value.displayName, me.value.email)))
  const scope = computed(() => me.value?.scope ?? null)
  const landingRoute = computed(() =>
    isPlatform.value ? PLATFORM_LANDING_ROUTE : (LANDING_ROUTES[me.value?.landingScreen ?? 'home'] ?? '/'),
  )

  /** True when any of the codes is granted; an empty list means no permission is needed. */
  function hasAnyPermission(codes: readonly string[] | string | undefined): boolean {
    if (codes === undefined) {
      return true
    }
    const list = typeof codes === 'string' ? [codes] : codes
    return list.length === 0 || list.some((code) => permissions.value.has(code))
  }

  let pending: Promise<void> | null = null
  /** Bumped by clear(), so a profile that arrives after sign-out is dropped. */
  let generation = 0

  /** Loads the profile and applies the tenant's branding. Concurrent calls share one request. */
  function load(): Promise<void> {
    if (pending !== null) {
      return pending
    }
    const started = generation
    const wasCrossTenant = crossTenant.value !== null
    const run = (async () => {
      status.value = 'loading'
      error.value = null
      try {
        isPlatform.value = false
        accessRefused.value = false
        let view: MeView
        let platform = false
        try {
          view = await useApi().get<MeView>('/api/me')
          if (view.isCrossTenant === true) {
            // ADR-0037: a Super User viewing a tenant keeps the Admin Portal; the tenant's screens show from the Read codes.
            const platformView = await useApi().get<PlatformMeView>('/api/platform/me')
            view = { ...view, displayName: PLATFORM_DISPLAY_NAME, permissions: [...new Set([...view.permissions, ...platformView.permissions])] }
            platform = true
          }
        } catch (refused) {
          // A permission refusal may be a platform super user, who is no tenant user (ADR-0021).
          if (!(refused instanceof ApiError) || refused.status !== 403 || refused.handled) {
            throw refused
          }
          try {
            view = platformProfile(await useApi().get<PlatformMeView>('/api/platform/me'))
            platform = true
          } catch {
            if (started === generation) {
              accessRefused.value = true
              refused.handled = true
            }
            throw refused
          }
        }
        if (started !== generation) {
          return
        }
        if (listCacheIdentity(view) !== listCacheIdentity(me.value)) {
          // ADR-0064: another user or tenant; nothing kept for the one before is shown, even if it returns.
          useListCacheStore().clear()
        }
        // ADR-0067: drafts kept for another user or tenant than the profile names go, compared with the owner each was kept for.
        keepFormDraftsOnlyFor(formDraftOwner(view))
        me.value = view
        profileBrandingApplied.value = true
        setTenantTimeZone(view.timeZone)
        isPlatform.value = platform
        if (!platform || view.isCrossTenant === true) {
          useBrandingStore().apply(brandingFromTenant(view.branding))
          void applyBrandingImages(view.branding)
        } else if (wasCrossTenant) {
          // The view ended: the tenant's branding goes with it.
          useBrandingStore().clear()
          clearBrandingImages()
        }
        status.value = 'ready'
      } catch (caught) {
        if (started !== generation) {
          return
        }
        me.value = null
        useListCacheStore().clear()
        setTenantTimeZone(null)
        error.value =
          caught instanceof ApiError
            ? caught
            : new ApiError({ status: 0, code: '', title: 'Your profile could not be loaded.', correlationId: null })
        status.value = 'error'
      }
    })()
    pending = run
    void run.finally(() => {
      if (pending === run) {
        pending = null
      }
    })
    return run
  }

  /** Loads the profile unless it is already loaded. */
  async function ensureLoaded(): Promise<void> {
    if (status.value !== 'ready' && !accessRefused.value) {
      await load()
    }
  }

  /** Called when a sign-in has just completed, so the user starts on their landing screen. */
  function expectLanding(): void {
    landingPending.value = true
  }

  /**
   * The landing screen, once per sign-in, when the profile is loaded; later visits to `/` (and
   * reloads) open the Dashboard as the user asked.
   */
  function takeLanding(): string | null {
    if (!landingPending.value || status.value !== 'ready') {
      return null
    }
    landingPending.value = false
    return landingRoute.value
  }

  /** Forgets the user and returns to the default branding (sign-out). */
  function clear(): void {
    generation += 1
    pending = null
    me.value = null
    setTenantTimeZone(null)
    error.value = null
    landingPending.value = false
    isPlatform.value = false
    accessRefused.value = false
    status.value = 'signed-out'
    useListCacheStore().clear()
    clearFormDrafts()
    useBrandingStore().clear()
    clearBrandingImages()
    useNoticeStore().clear()
  }

  return {
    status,
    me,
    error,
    permissions,
    displayName,
    email,
    initials,
    scope,
    isPlatform,
    profileBrandingApplied,
    accessRefused,
    crossTenant,
    landingRoute,
    hasAnyPermission,
    load,
    ensureLoaded,
    expectLanding,
    takeLanding,
    clear,
  }
})

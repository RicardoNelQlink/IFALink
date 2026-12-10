import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useThemeStore } from './theme'

/**
 * Tenant branding (E01-R07). Branding changes the name, logo and the accent and navigation colours
 * only; layout and status colours are never overridable. The allow-list holds token names without
 * the leading dashes.
 */
export const BRANDING_TOKEN_NAMES = [
  'accent-primary',
  'accent-soft',
  'accent-text',
  'text-on-accent',
  'bg-nav',
  'nav-active',
  'text-on-nav',
  'text-on-nav-muted',
] as const

export type BrandingTokenName = (typeof BRANDING_TOKEN_NAMES)[number]

export type BrandingColours = Partial<Record<BrandingTokenName, string>>

/** The shape `GET /api/me` will supply; every part is optional. */
export interface Branding {
  name?: string | null
  productLabel?: string | null
  logoUrl?: string | null
  /** Overrides for light mode. */
  colours?: Record<string, string>
  /** Overrides for dark mode. */
  darkColours?: Record<string, string>
}

export const DEFAULT_PRODUCT_LABEL = 'IFALink'

const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/

function isAllowedToken(name: string): name is BrandingTokenName {
  return (BRANDING_TOKEN_NAMES as readonly string[]).includes(name)
}

/** Keeps only allow-listed token names with a #rrggbb value; everything else is dropped. */
function sanitiseColours(input: Record<string, string> | undefined): BrandingColours {
  const result: BrandingColours = {}
  if (input === undefined) {
    return result
  }
  for (const [name, value] of Object.entries(input)) {
    if (isAllowedToken(name) && HEX_COLOUR.test(value)) {
      result[name] = value.toLowerCase()
    }
  }
  return result
}

function cleanText(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

/** A logo is shown only from an https address or a path on this site. */
function cleanLogoUrl(value: string | null | undefined): string | null {
  const text = cleanText(value)
  if (text === null) {
    return null
  }
  if (text.startsWith('/') && !text.startsWith('//')) {
    return text
  }
  // An object address the application made itself from the logo it fetched with the user's token.
  if (text.startsWith('blob:')) {
    return text
  }
  try {
    return new URL(text).protocol === 'https:' ? text : null
  } catch {
    return null
  }
}

export const useBrandingStore = defineStore('branding', () => {
  const theme = useThemeStore()

  const name = ref<string | null>(null)
  const productLabelValue = ref<string | null>(null)
  const logoUrl = ref<string | null>(null)
  const lightColours = ref<BrandingColours>({})
  const darkColours = ref<BrandingColours>({})

  const productLabel = computed(() => productLabelValue.value ?? DEFAULT_PRODUCT_LABEL)
  const activeColours = computed(() => (theme.effective === 'dark' ? darkColours.value : lightColours.value))

  let applied: BrandingTokenName[] = []

  function writeColours(colours: BrandingColours): void {
    const style = document.documentElement.style
    for (const token of applied) {
      style.removeProperty(`--${token}`)
    }
    applied = []
    for (const token of BRANDING_TOKEN_NAMES) {
      const value = colours[token]
      if (value !== undefined) {
        style.setProperty(`--${token}`, value)
        applied.push(token)
      }
    }
  }

  /** Replaces the branding wholesale; a missing part returns to the default. */
  function apply(branding: Branding): void {
    name.value = cleanText(branding.name)
    productLabelValue.value = cleanText(branding.productLabel)
    logoUrl.value = cleanLogoUrl(branding.logoUrl)
    lightColours.value = sanitiseColours(branding.colours)
    darkColours.value = sanitiseColours(branding.darkColours)
  }

  /** Sets only the logo address, once the logo has been fetched. */
  function setLogoUrl(value: string | null): void {
    logoUrl.value = cleanLogoUrl(value)
  }

  /** Returns to the default branding, for example on sign-out. */
  function clear(): void {
    apply({})
  }

  watch(activeColours, writeColours, { immediate: true })

  return { name, productLabel, logoUrl, lightColours, darkColours, apply, setLogoUrl, clear }
})

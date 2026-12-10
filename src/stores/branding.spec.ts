import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { stubMatchMedia } from '../test/matchMedia'
import { DEFAULT_PRODUCT_LABEL, useBrandingStore } from './branding'
import { useThemeStore } from './theme'

function rootValue(name: string): string {
  return document.documentElement.style.getPropertyValue(`--${name}`)
}

describe('useBrandingStore', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('style')
    setActivePinia(createPinia())
  })

  it('BrandingStore_Empty_UsesDefaultsAndSetsNoProperties', () => {
    const store = useBrandingStore()

    expect(store.productLabel).toBe(DEFAULT_PRODUCT_LABEL)
    expect(store.name).toBeNull()
    expect(store.logoUrl).toBeNull()
    expect(document.documentElement.getAttribute('style') ?? '').toBe('')
  })

  it('BrandingStore_Apply_SetsNameLabelLogoAndLightColours', async () => {
    const store = useBrandingStore()

    store.apply({
      name: ' Example Brokers ',
      productLabel: 'Example Admin',
      logoUrl: 'https://example.org/logo.svg',
      colours: { 'accent-primary': '#112233', 'bg-nav': '#AABBCC' },
    })
    await Promise.resolve()

    expect(store.name).toBe('Example Brokers')
    expect(store.productLabel).toBe('Example Admin')
    expect(store.logoUrl).toBe('https://example.org/logo.svg')
    expect(rootValue('accent-primary')).toBe('#112233')
    expect(rootValue('bg-nav')).toBe('#aabbcc')
  })

  it('BrandingStore_ColourOutsideAllowList_IsIgnored', async () => {
    const store = useBrandingStore()

    store.apply({ colours: { 'status-danger': '#112233', 'bg-surface': '#112233', 'accent-text': '#223344' } })
    await Promise.resolve()

    expect(rootValue('status-danger')).toBe('')
    expect(rootValue('bg-surface')).toBe('')
    expect(rootValue('accent-text')).toBe('#223344')
  })

  it('BrandingStore_ValueNotSixDigitHex_IsIgnored', async () => {
    const store = useBrandingStore()

    store.apply({
      colours: {
        'accent-primary': 'red',
        'accent-soft': '#123',
        'accent-text': 'url(https://example.org/x)',
        'bg-nav': '#12345g',
        'nav-active': '#1234567',
        'text-on-nav': 'rgb(1,2,3)',
      },
    })
    await Promise.resolve()

    for (const name of ['accent-primary', 'accent-soft', 'accent-text', 'bg-nav', 'nav-active', 'text-on-nav']) {
      expect(rootValue(name), name).toBe('')
    }
  })

  it('BrandingStore_LogoNotHttpsOrLocalPath_IsIgnored', () => {
    const store = useBrandingStore()

    for (const logo of ['http://example.org/a.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '//example.org/a.png', 'not a url']) {
      store.apply({ logoUrl: logo })
      expect(store.logoUrl, logo).toBeNull()
    }
    store.apply({ logoUrl: '/branding/logo.svg' })
    expect(store.logoUrl).toBe('/branding/logo.svg')
  })

  it('BrandingStore_ModeSwitched_AppliesOnlyThatModesColours', async () => {
    const store = useBrandingStore()
    const theme = useThemeStore()
    store.apply({
      colours: { 'accent-primary': '#112233' },
      darkColours: { 'accent-primary': '#445566', 'bg-nav': '#000011' },
    })
    await Promise.resolve()
    expect(rootValue('accent-primary')).toBe('#112233')
    expect(rootValue('bg-nav')).toBe('')

    theme.set('dark')
    await Promise.resolve()

    expect(rootValue('accent-primary')).toBe('#445566')
    expect(rootValue('bg-nav')).toBe('#000011')

    theme.set('light')
    await Promise.resolve()

    expect(rootValue('accent-primary')).toBe('#112233')
    expect(rootValue('bg-nav')).toBe('')
  })

  it('BrandingStore_DarkSystemWithNoChoice_AppliesDarkColours', async () => {
    stubMatchMedia(true)
    const store = useBrandingStore()

    store.apply({ colours: { 'accent-primary': '#112233' }, darkColours: { 'accent-primary': '#445566' } })
    await Promise.resolve()

    expect(rootValue('accent-primary')).toBe('#445566')
  })

  it('BrandingStore_Clear_RemovesPropertiesAndRestoresDefaults', async () => {
    const store = useBrandingStore()
    store.apply({ productLabel: 'Example Admin', colours: { 'accent-primary': '#112233' } })
    await Promise.resolve()

    store.clear()
    await Promise.resolve()

    expect(rootValue('accent-primary')).toBe('')
    expect(store.productLabel).toBe(DEFAULT_PRODUCT_LABEL)
  })

  it('BrandingStore_ReapplyWithFewerColours_RemovesThoseNoLongerSet', async () => {
    const store = useBrandingStore()
    store.apply({ colours: { 'accent-primary': '#112233', 'bg-nav': '#223344' } })
    await Promise.resolve()

    store.apply({ colours: { 'accent-primary': '#112233' } })
    await Promise.resolve()

    expect(rootValue('bg-nav')).toBe('')
    expect(rootValue('accent-primary')).toBe('#112233')
  })
})

import { describe, expect, it } from 'vitest'
import { brandingFromTenant, contrastRatio, textOn } from './tenantBranding'

describe('tenant branding', () => {
  it('FromTenant_MapsPrimaryToBannerAndAccentToAccent', () => {
    const branding = brandingFromTenant({ productName: 'IFAnet Admin', primaryColour: '#000099', accentColour: '#FFCC00' })

    expect(branding.productLabel).toBe('IFAnet Admin')
    expect(branding.colours).toMatchObject({
      'bg-nav': '#000099',
      'text-on-nav': '#ffffff',
      'accent-primary': '#ffcc00',
      'text-on-accent': '#000000',
    })
    expect(branding.darkColours).toBeUndefined()
  })

  it('FromTenant_TextOnTenantColours_AlwaysMeetsAa', () => {
    for (const colour of ['#777777', '#2f5aa8', '#ffff00', '#000099', '#ff0000', '#808080']) {
      const branding = brandingFromTenant({ productName: 'x', primaryColour: colour, accentColour: colour })
      const colours = branding.colours ?? {}

      expect(contrastRatio(colours['text-on-nav'] ?? '', colour), colour).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(colours['text-on-nav'] ?? '', colours['nav-active'] ?? ''), colour).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(colours['text-on-accent'] ?? '', colour), colour).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('FromTenant_InvalidColours_AreIgnored', () => {
    expect(brandingFromTenant({ productName: 'x', primaryColour: 'red', accentColour: 'url(x)' }).colours).toEqual({})
  })

  it('FromTenant_None_IsDefault', () => {
    expect(brandingFromTenant(null)).toEqual({})
  })

  it('TextOn_PicksReadableText', () => {
    expect(textOn('#000000')).toBe('#ffffff')
    expect(textOn('#ffffff')).toBe('#000000')
  })
})

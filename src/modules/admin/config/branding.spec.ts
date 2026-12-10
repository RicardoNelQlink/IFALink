import { describe, expect, it } from 'vitest'
import { accentChecks, bannerChecks, isHexColour } from './branding'

describe('branding contrast', () => {
  it('BannerChecks_DarkNavy_PassesWithWhiteText', () => {
    const [check] = bannerChecks('#1f3864')

    expect(check?.passes).toBe(true)
    expect(check?.ratio).toBeGreaterThan(10)
  })

  it('AccentChecks_PaleYellow_FailsAgainstTheLightSurfaces', () => {
    const checks = accentChecks('#ffff99')

    expect(checks.filter((item) => !item.passes).map((item) => item.label)).toContain('Accent colour on bg-surface')
    expect(checks[0]?.passes).toBe(true)
  })

  it('AccentChecks_InvalidColour_HasNoChecks', () => {
    expect(accentChecks('blue')).toEqual([])
    expect(bannerChecks('#12')).toEqual([])
  })

  it('IsHexColour_RequiresSixDigits', () => {
    expect(isHexColour('#1f3864')).toBe(true)
    expect(isHexColour('#fff')).toBe(false)
  })
})

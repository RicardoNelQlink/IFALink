import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { meView, mockBackend, signIn } from './support/backend'

/** ADR-0070: the tenant's colours are on the banner before `/api/me` answers, and the logo arriving moves nothing. */
const TENANT = { productName: 'Example Brokers', primaryColour: '#336699', accentColour: '#cc6600' }
const TENANT_NAV = 'rgb(51, 102, 153)'
const ME_DELAY_MS = 2000
const LOGO_DELAY_MS = 1500
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="32"><rect width="128" height="32" fill="#cc6600"/></svg>'

async function chooseTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem('ifalink.theme', value)
  }, theme)
}

async function bannerBackground(page: Page): Promise<string> {
  return page.getByRole('banner').evaluate((element) => getComputedStyle(element).backgroundColor)
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`branding first paint (${theme})`, () => {
    test(`ADR0070_${theme}_TheBannerHasTheTenantColourBeforeTheProfileAnswers`, async ({ page }) => {
      await chooseTheme(page, theme)
      await mockBackend(page, {
        hostBranding: TENANT,
        me: { branding: TENANT },
      })
      await signIn(page)

      // The profile answers late on this load: the first paint can only have the colour read by host name.
      let release: () => void = () => undefined
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      await page.route('**/api/me', async (route) => {
        await Promise.race([gate, new Promise((resolve) => setTimeout(resolve, ME_DELAY_MS))])
        await route.fallback()
      })
      await page.reload()

      const banner = page.getByRole('banner')
      await expect(banner).toBeVisible()
      await expect(banner.getByText('Example Brokers', { exact: true })).toBeVisible()
      if (theme === 'light') {
        expect(await bannerBackground(page)).toBe(TENANT_NAV)
      } else {
        // The signed-off dark theme keeps its own palette (E01-R07): the tenant's name arrives, its colour does not.
        expect(await bannerBackground(page)).not.toBe(TENANT_NAV)
      }
      release()
    })

    test(`ADR0070_${theme}_TheMenuDoesNotMoveWhenTheLogoArrives`, async ({ page }) => {
      await chooseTheme(page, theme)
      await mockBackend(page, {
        hostBranding: TENANT,
        meHandler: () => ({ status: 200, body: { ...meView({ branding: TENANT }), branding: { ...TENANT, hasLogo: true, hasFavicon: false, version: 1 } } }),
        api: ({ path }) => (path === '/api/branding/logo' ? { status: 200, file: { contentType: 'image/svg+xml', fileName: 'logo.svg', content: LOGO } } : undefined),
      })
      await signIn(page)
      // The profile answers at once; the logo, fetched with the user's token after it, arrives late.
      await page.route('**/api/branding/logo', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, LOGO_DELAY_MS))
        await route.fallback()
      })
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.reload()

      const banner = page.getByRole('banner')
      const menu = banner.getByRole('navigation', { name: 'Main' })
      await expect(menu).toBeVisible()
      await expect(banner.locator('.banner__mark')).toBeVisible()
      const before = await menu.boundingBox()

      await expect(banner.locator('img.banner__logo')).toBeVisible()
      const after = await menu.boundingBox()

      expect(before).not.toBeNull()
      expect(after?.x).toBe(before?.x)
      const slot = await banner.locator('.banner__slot').boundingBox()
      const rem = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))
      expect(slot?.width).toBe(8 * rem)
      expect(slot?.height).toBe(2 * rem)

      const result = await new AxeBuilder({ page }).include('header').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect(result.violations).toEqual([])
    })
  })
}

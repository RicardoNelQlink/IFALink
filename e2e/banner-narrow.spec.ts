import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

/** UX-04: the banner's home link keeps its accessible name at the narrowest width, where the titles are not shown. */
test.describe('banner at 320 px', () => {
  test.use({ viewport: { width: 320, height: 640 } })

  for (const theme of ['light', 'dark'] as const) {
    test(`UX04_${theme}_TheHomeLink_KeepsItsName_WhenTheTitlesAreHidden`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await mockBackend(page)
      await signIn(page)

      const home = page.getByRole('banner').locator('a[href="/"]').first()
      await expect(home).toBeVisible()
      await expect(home).toHaveAccessibleName(/\S/)
      const result = await new AxeBuilder({ page }).include('header').withRules(['link-name']).analyze()
      expect(result.violations).toEqual([])
    })
  }
})

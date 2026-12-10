import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, type TestInfo } from '@playwright/test'

/**
 * Evidence for the test report (plan, section 9): a named full-page screenshot of the step, attached to the result so the pack
 * writer (report-pack.mjs) files it under the case's identifier.
 */
export async function capture(page: Page, testInfo: TestInfo, step: string): Promise<void> {
  const body = await page.screenshot({ fullPage: true })
  await testInfo.attach(`evidence: ${step}`, { body, contentType: 'image/png' })
}

/**
 * The accessibility scan of the screen on show (A11Y-01): WCAG 2.1 A and AA rules. A serious or critical violation fails the
 * case; every violation found is attached to the result.
 */
export async function scanAccessibility(page: Page, testInfo: TestInfo, screen: string): Promise<void> {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const violations = result.violations.map((item) => ({
    id: item.id,
    impact: item.impact,
    help: item.help,
    helpUrl: item.helpUrl,
    targets: item.nodes.map((node) => node.target.join(' ')),
  }))
  await testInfo.attach(`a11y: ${screen}`, { body: JSON.stringify(violations, null, 2), contentType: 'application/json' })
  const blocking = violations.filter((item) => item.impact === 'serious' || item.impact === 'critical')
  expect(blocking, `serious or critical accessibility violations on ${screen}`).toEqual([])
}

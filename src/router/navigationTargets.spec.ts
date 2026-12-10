import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createMemoryHistory } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { createAppRouter, placeholder } from './index'
import { mainMenu } from './navigation'

/**
 * UX-02: every link the menus show leads to a built screen, not to the "not built yet" placeholder. A link that must stay
 * while its screen is pending is listed here with its reason, and removed from the list as soon as the screen exists (or
 * the link is taken out of the menu); a new placeholder link fails this test.
 */
const PLACEHOLDER_LINKS_ALLOWED: Readonly<Record<string, string>> = {
  '/commissions': 'UX-02: the owner decides whether Commissions is hidden or points at the calculator and rate sets',
  '/account': 'UX-02: the owner decides whether the landing preference screen is built or the link hidden',
}

/** The `to` targets written in a component's template (static ones only; the banner's menu comes from mainMenu). */
function staticLinks(file: string): string[] {
  const source = readFileSync(resolve(__dirname, '..', file), 'utf8')
  return [...source.matchAll(/\sto="([^"]+)"/g)].map((match) => match[1] ?? '')
}

const LINKS = [...mainMenu.map((item) => item.to), ...staticLinks('components/AccountMenu.vue'), ...staticLinks('components/AppBanner.vue')]

describe('navigation targets', () => {
  it.each(LINKS)('UX02_TheLink_%s_LeadsToABuiltScreen_OrIsListedAsPending', (to) => {
    const router = createAppRouter(createMemoryHistory())
    const target = router.resolve(to).matched.at(-1)?.components?.['default']
    const placeholderShown = target === placeholder

    if (to in PLACEHOLDER_LINKS_ALLOWED) {
      // A pending link that has since been built must leave the list, so the list never hides a finished screen.
      expect(placeholderShown, `${to} is built now: remove it from PLACEHOLDER_LINKS_ALLOWED`).toBe(true)
    } else {
      expect(placeholderShown, `${to} leads to the "not built yet" placeholder`).toBe(false)
    }
  })

  it('UX02_TheMenusLinks_AreFound', () => {
    expect(LINKS).toContain('/account')
    expect(LINKS).toContain('/cases')
  })
})

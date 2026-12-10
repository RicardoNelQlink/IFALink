import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

/**
 * UX-03: a combobox keeps its active option visible as the arrow keys move it, in a real browser (the unit tests cannot
 * measure layout). Thirty providers, more than the list shows at once, on the provider configuration form.
 */
const PROVIDERS = Array.from({ length: 30 }, (_, index) => ({ id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`, name: `Provider ${String(index + 1).padStart(2, '0')}` }))

async function openProviderLookup(page: Page) {
  await mockBackend(page, {
    me: { permissions: ['system.access', 'config.masterdata.manage'] },
    api: ({ path }) => {
      if (path === '/api/lookups/providers') {
        return { status: 200, body: { items: PROVIDERS, nextCursor: null } }
      }
      if (path.startsWith('/api/lookups/') || path.startsWith('/api/admin/')) {
        return { status: 200, body: { items: [], nextCursor: null } }
      }
      return undefined
    },
  })
  await signIn(page, '/admin/provider-configurations/new')
  const input = page.getByRole('combobox', { name: 'Provider' })
  await input.focus()
  await expect(page.getByRole('option', { name: 'Provider 30' })).toBeAttached()
  return input
}

/** Whether the option is fully inside the visible part of the nearest element that scrolls it, whichever that is. */
async function fullyVisibleInList(page: Page, optionName: string): Promise<boolean> {
  return page.getByRole('option', { name: optionName }).evaluate((option) => {
    let scroller = option.parentElement
    while (scroller !== null && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement
    }
    if (scroller === null) {
      return false
    }
    const shown = scroller.getBoundingClientRect()
    const box = option.getBoundingClientRect()
    return box.top >= shown.top - 0.5 && box.bottom <= shown.bottom + 0.5
  })
}

test.describe('lookup keyboard', () => {
  test('UX03_ArrowDownPastTheVisibleOptions_KeepsTheActiveOptionVisible_AndEnterChoosesIt', async ({ page }) => {
    const input = await openProviderLookup(page)

    for (let press = 0; press < 20; press += 1) {
      await input.press('ArrowDown')
    }

    const activeId = await input.getAttribute('aria-activedescendant')
    expect(activeId).not.toBeNull()
    await expect(page.locator(`[id="${activeId ?? ''}"]`)).toHaveText('Provider 20')
    expect(await fullyVisibleInList(page, 'Provider 20')).toBe(true)
    await expect(input).toBeFocused()

    for (let press = 0; press < 18; press += 1) {
      await input.press('ArrowUp')
    }
    expect(await fullyVisibleInList(page, 'Provider 02')).toBe(true)

    await input.press('Enter')
    await expect(page.getByRole('button', { name: 'Remove Provider 02' })).toBeVisible()
  })

  test('UX03_TheOpenList_HasNoScrollableRegionAxeViolation', async ({ page }) => {
    await openProviderLookup(page)

    const result = await new AxeBuilder({ page }).withRules(['scrollable-region-focusable']).analyze()
    expect(result.violations).toEqual([])
  })
})

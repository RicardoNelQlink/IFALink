import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn } from './support/backend'

const routes = [
  { path: '/', heading: 'Dashboard' },
  { path: '/cases', heading: 'Cases' },
  { path: '/admin', heading: 'Administration' },
  { path: '/not-permitted', heading: 'Not permitted' },
  { path: '/no/such/page', heading: 'Page not found' },
] as const

const menuLabels = ['Dashboard', 'Cases', 'Tasks', 'Policies', 'Brokers', 'Commissions', 'Reports', 'Administration']

const themes = ['light', 'dark'] as const

const wide = { width: 1440, height: 900 }
const narrow = { width: 390, height: 800 }

async function chooseTheme(page: Page, theme: (typeof themes)[number]): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem('ifalink.theme', value)
  }, theme)
}

async function hasHorizontalPageScroll(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
}

async function scanForViolations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('shell', () => {
  test.use({ viewport: wide })

  // Every shell page needs a session: sign in through the mocked Entra and API first. The tab keeps
  // the session (session storage) across the page loads each test then makes.
  test.beforeEach(async ({ page }) => {
    await mockBackend(page)
    await signIn(page)
  })

  test('Banner_Loaded_ShowsProductNameSubtitleAndMainRegion', async ({ page }) => {
    await page.goto('/')

    const banner = page.getByRole('banner')
    await expect(banner.getByText('IFALink', { exact: true })).toBeVisible()
    await expect(banner.getByText('Unified Admin')).toBeVisible()
    await expect(page.getByRole('main')).toBeVisible()
  })

  test('Menu_Wide_ShowsEveryItemAndNoMenuButton', async ({ page }) => {
    await page.goto('/')

    const menu = page.getByRole('navigation', { name: 'Main' })
    for (const label of menuLabels) {
      await expect(menu.getByRole('link', { name: label })).toBeVisible()
    }
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden()
    await expect(page.getByRole('button', { name: /^Notifications/ })).toBeVisible()
    await expect(page.getByRole('button', { name: /account/i })).toBeVisible()
  })

  test('Menu_ItemClicked_OpensRouteAndMarksItCurrent', async ({ page }) => {
    await page.goto('/')

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()

    await expect(page).toHaveURL(/\/cases$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Cases' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Cases', exact: true })).toHaveAttribute('aria-current', 'page')
  })

  test('Menu_ItemClicked_ChangesTheTitle_AnnouncesThePage_AndMovesFocusToMain', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle('Dashboard - IFALink')

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' }).click()
    await expect(page).toHaveTitle('Cases - IFALink')
    await expect(page.locator('.route-announcer').filter({ hasText: 'Cases - IFALink' })).toBeAttached()
    await expect(page.getByRole('main')).toBeFocused()

    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tasks' }).click()
    await expect(page).toHaveTitle('Tasks - IFALink')
    await expect(page.locator('.route-announcer').filter({ hasText: 'Tasks - IFALink' })).toBeAttached()
    await expect(page.getByRole('main')).toBeFocused()
  })

  test('Banner_PageScrolled_StaysFixedAtTopAndContentStartsBelowIt', async ({ page }) => {
    await page.goto('/')
    const banner = page.getByRole('banner')
    const bannerBox = await banner.boundingBox()
    const headingBox = await page.getByRole('heading', { level: 1 }).boundingBox()
    expect(headingBox?.y ?? 0).toBeGreaterThanOrEqual((bannerBox?.y ?? 0) + (bannerBox?.height ?? 0))

    await page.evaluate(() => {
      const filler = document.createElement('div')
      filler.style.height = '3000px'
      document.querySelector('main')?.append(filler)
      window.scrollTo(0, 1500)
    })

    await expect(banner).toBeInViewport({ ratio: 1 })
    expect((await banner.boundingBox())?.y).toBe(0)
  })

  test('HomeRoute_Opened_ShowsDashboardHeadingWithEmptyState', async ({ page }) => {
    // A user with neither dashboard permission: the home page is reachable and says that no dashboard is available.
    await mockBackend(page, { me: { permissions: ['system.access', 'content.view'] } })
    await page.goto('/')

    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
    await expect(page.getByText('No dashboards are available to you yet')).toBeVisible()
  })

  test('NotFoundView_UnknownRoute_ShowsNotFoundHeading', async ({ page }) => {
    await page.goto('/no/such/page')

    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  })

  test('ThemeToggle_Clicked_SwitchesDataThemeBothWays', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.goto('/')

    await page.getByRole('button', { name: 'Switch to dark mode' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.getByRole('button', { name: 'Switch to light mode' })).toHaveText('Light mode')

    await page.getByRole('button', { name: 'Switch to light mode' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
    await expect(page.getByRole('button', { name: 'Switch to dark mode' })).toHaveText('Dark mode')
  })

  test('ThemeToggle_Reloaded_KeepsChoice', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Switch to dark mode' }).click()

    await page.reload()

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  })

  test('BackButton_NoHistory_GoesToParentRoute', async ({ page }) => {
    await page.goto('/not-permitted')

    await page.getByRole('button', { name: 'Back' }).click()

    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible()
  })

  test.describe('collapsed menu', () => {
    test.use({ viewport: narrow })

    test('Menu_Narrow_CollapsesIntoButtonThatOpensAndClosesWithKeyboard', async ({ page }) => {
      await page.goto('/')
      const menuButton = page.getByRole('button', { name: 'Open menu' })
      const casesLink = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cases' })

      await expect(menuButton).toBeVisible()
      await expect(casesLink).toBeHidden()

      await menuButton.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true')
      await expect(casesLink).toBeVisible()

      await page.keyboard.press('Escape')
      await expect(casesLink).toBeHidden()
      await expect(menuButton).toBeFocused()

      await menuButton.click()
      await casesLink.click()
      await expect(page).toHaveURL(/\/cases$/)
      await expect(page.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
    })

    test('Layout_Narrow_HasNoHorizontalPageScroll', async ({ page }) => {
      for (const route of routes) {
        await page.goto(route.path)
        await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible()

        expect(await hasHorizontalPageScroll(page), route.path).toBe(false)
      }
    })
  })

  for (const theme of themes) {
    for (const route of routes) {
      test(`Accessibility_${route.heading}In${theme}Mode_HasNoWcagViolations`, async ({ page }) => {
        await chooseTheme(page, theme)
        await page.goto(route.path)
        await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible()
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme)

        expect(await scanForViolations(page)).toEqual([])
      })
    }

    test(`Accessibility_CollapsedMenuOpenIn${theme}Mode_HasNoWcagViolations`, async ({ page }) => {
      await page.setViewportSize(narrow)
      await chooseTheme(page, theme)
      await page.goto('/cases')
      // The case list loads after the shell; open the menu once the page has settled.
      await expect(page.getByRole('heading', { level: 1, name: 'Cases' })).toBeVisible()
      await page.getByRole('button', { name: 'Open menu' }).click()
      await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Tasks' })).toBeVisible()

      expect(await scanForViolations(page)).toEqual([])
    })
  }
})

test.describe('notification panel (frame 32)', () => {
  test.use({ viewport: wide })

  const CASE_ID = '00000000-0000-4000-8000-000000000c01'
  const items = [
    { id: '00000000-0000-4000-8000-000000000b01', type: 'SlaBreached', title: 'SLA breached', body: 'Initial underwriting on NB-26-00409 was due Mon 2 Nov.', linkEntityType: 'Case', linkEntityId: CASE_ID, createdAt: '2026-11-04T05:00:00Z', readAt: null },
    { id: '00000000-0000-4000-8000-000000000b02', type: 'CaseReassigned', title: 'Case reassigned to you', body: 'SV-26-01169 from Riaan Pretorius: leave cover', linkEntityType: 'Case', linkEntityId: CASE_ID, createdAt: '2026-11-02T14:10:00Z', readAt: '2026-11-02T15:00:00Z' },
  ]

  for (const theme of themes) {
    test(`NotificationPanel_${theme}_OpensUnderTheBell_HasNoAxeViolations_AndClosesOnEscape`, async ({ page }) => {
      await chooseTheme(page, theme)
      await mockBackend(page, {
        api: ({ method, path, search }) => {
          if (path === '/api/notifications' && method === 'GET') {
            return { status: 200, body: { items: search.includes('unread=true') ? items.slice(0, 1) : items, nextCursor: null } }
          }
          return undefined
        },
      })
      await signIn(page)
      await page.goto('/')

      const bell = page.getByRole('button', { name: 'Notifications, 1 unread' })
      await expect(bell).toBeVisible()
      await bell.click()
      const panel = page.locator('#notifications-panel')
      await expect(panel.getByRole('heading', { level: 2, name: 'Notifications' })).toBeVisible()
      await expect(panel.getByText('SLA breached')).toBeVisible()
      await expect(panel.getByText('never by email or SMS')).toBeVisible()
      await expect(panel.getByRole('button', { name: 'Mark all as read' })).toBeVisible()
      expect(await scanForViolations(page)).toEqual([])

      await page.keyboard.press('Escape')
      await expect(panel).toBeHidden()
      await expect(bell).toBeFocused()
    })
  }

  test('NotificationPanel_MarkAllRead_PostsOnceAndClearsTheBadge', async ({ page }) => {
    const posts: string[] = []
    let unread = true
    await mockBackend(page, {
      api: ({ method, path, search }) => {
        if (path === '/api/notifications/read-all' && method === 'POST') {
          posts.push(path)
          unread = false
          return { status: 200, body: { marked: 1 } }
        }
        if (path === '/api/notifications' && method === 'GET') {
          const rows = unread ? items : items.map((item) => ({ ...item, readAt: '2026-11-04T06:00:00Z' }))
          return { status: 200, body: { items: search.includes('unread=true') ? rows.filter((item) => item.readAt === null) : rows, nextCursor: null } }
        }
        return undefined
      },
    })
    await signIn(page)
    await page.goto('/')

    await page.getByRole('button', { name: 'Notifications, 1 unread' }).click()
    await page.locator('#notifications-panel').getByRole('button', { name: 'Mark all as read' }).click()

    await expect(page.getByRole('button', { name: 'Notifications', exact: true })).toBeVisible()
    expect(posts).toEqual(['/api/notifications/read-all'])
  })
})

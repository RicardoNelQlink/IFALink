import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

type User = {
  id: string
  email: string
  firstName: string
  surname: string
  displayName: string
  status: string
  roles: string[]
  isNational: boolean
  scopes: { scopeType: string; scopeTargetId: string }[]
  version: number
  lastSignInAt: string | null
  createdAt: string
  invitation: { state: string; expiresAt: string } | null
}

const ADA_ID = '00000000-0000-4000-8000-0000000000a1'
const BEN_ID = '00000000-0000-4000-8000-0000000000a2'
const NEW_ID = '00000000-0000-4000-8000-0000000000a9'
const BRANCH = '00000000-0000-4000-8000-000000000b01'
const BRANCH_2 = '00000000-0000-4000-8000-000000000b02'
const DEACTIVATION_REASON = 'Left the firm'
const LINK = 'https://admin.example.test/activate#token-0001'

function user(id: string, first: string, status: string, roles: string[]): User {
  return {
    id,
    email: `${first.toLowerCase()}.example@example.org`,
    firstName: first,
    surname: 'Example',
    displayName: `${first} Example`,
    status,
    roles,
    isNational: false,
    scopes: [{ scopeType: 'Branch', scopeTargetId: BRANCH }],
    version: 1,
    lastSignInAt: status === 'Active' ? '2026-10-26T08:00:00Z' : null,
    createdAt: '2026-10-01T08:00:00Z',
    invitation: status === 'Invited' ? { state: 'Pending', expiresAt: '2026-11-03T08:00:00Z' } : null,
  }
}

/** A small in-memory user administration API for the mocked browser session. */
function usersApi(): NonNullable<BackendOptions['api']> {
  const users: User[] = [user(ADA_ID, 'Ada', 'Active', ['GeneralUser']), user(BEN_ID, 'Ben', 'Invited', ['OperationalManager'])]
  return ({ method, path, search, body }) => {
    if (path.startsWith('/api/lookups/') && method === 'GET') {
      const term = new URLSearchParams(search).get('search')?.toLowerCase() ?? ''
      const items = path === '/api/lookups/branches' ? [{ id: BRANCH, code: 'B1', name: 'Example Branch' }, { id: BRANCH_2, code: 'B2', name: 'Sample Office' }] : []
      return { status: 200, body: { items: items.filter((item) => item.name.toLowerCase().includes(term)), nextCursor: null } }
    }
    if (path === '/api/admin/users' && method === 'GET') {
      const status = new URLSearchParams(search).get('status')
      return { status: 200, body: { items: users.filter((item) => status === null || item.status === status), nextCursor: null } }
    }
    if (path === '/api/admin/users' && method === 'POST') {
      const request = body as { email: string; firstName: string; surname: string; displayName: string; roles: string[] }
      if (request.roles.length === 0) {
        return { status: 400, body: { status: 400, code: 'validation.failed', title: 'The request is not valid.', errors: { roles: ['At least one role is required.'] } } }
      }
      const created = { ...user(NEW_ID, request.firstName, 'Invited', request.roles), email: request.email, displayName: request.displayName }
      users.push(created)
      return { status: 201, body: { ...created, activationLink: LINK, activationLinkExpiresAt: '2026-11-03T08:00:00Z' } }
    }
    const match = /^\/api\/admin\/users\/([^/]+)(\/deactivate)?$/.exec(path)
    const found = users.find((item) => item.id === match?.[1])
    if (match !== null && found !== undefined) {
      if (match[2] === '/deactivate' && method === 'POST') {
        if ((body as { reason?: string } | null)?.reason !== DEACTIVATION_REASON) {
          return { status: 400, body: { status: 400, code: 'validation.failed', title: 'The request is not valid.', errors: { reason: ['A reason is required to deactivate a user.'] } } }
        }
        found.status = 'Inactive'
        found.invitation = null
        found.version += 1
        return { status: 200, body: found }
      }
      if (method === 'GET') {
        return { status: 200, body: found }
      }
    }
    return undefined
  }
}

const themes = ['light', 'dark'] as const

async function chooseTheme(page: Page, theme: (typeof themes)[number]): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem('ifalink.theme', value)
  }, theme)
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

/**
 * Whether focus is on an element of the page behind the open modal dialog. Tabbing past the dialog's last control
 * the browser moves focus to its own interface (the document body here) before coming back to the first.
 */
async function focusOutsideDialog(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const active = document.activeElement
    return active !== null && active !== document.body && active.closest('dialog[open]') === null
  })
}

test.describe('user administration', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    await mockBackend(page, { api: usersApi() })
    await signIn(page)
  })

  test('Users_BrowseFromHubAndOpenUser_ShowsListFilterAndDetailWithBackKeepingFilters', async ({ page }) => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Administration' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Administration' })).toBeVisible()
    await page.getByRole('main').getByRole('link', { name: 'Users' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible()
    await expect(page.getByRole('row')).toHaveCount(3)

    await page.getByLabel('Status').selectOption('Invited')
    await expect(page).toHaveURL(/status=Invited/)
    await expect(page.getByRole('row')).toHaveCount(2)
    await page.getByRole('link', { name: 'Ben Example' }).click()

    const panel = page.getByRole('complementary', { name: 'Chosen user' })
    await expect(panel.getByRole('heading', { level: 2, name: 'Ben Example' })).toBeVisible()
    await expect(panel.getByText('Invited', { exact: true }).first()).toBeVisible()
    await expect(panel.getByText('Only the System Administrator manages users.')).toBeVisible()
    await expect(page).toHaveURL(/status=Invited/)
    await panel.getByRole('link', { name: 'Open full page' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Ben Example' })).toBeVisible()
    await page.getByRole('button', { name: 'Back' }).click()

    await expect(page).toHaveURL(/status=Invited/)
    await expect(page.getByLabel('Status')).toHaveValue('Invited')
  })

  test('Users_Invite_ShowsFieldErrorsThenCreatesAndShowsLinkOnce', async ({ page }) => {
    await page.goto('/admin/users/new')
    await page.getByLabel('First name').fill('Cleo')
    await page.getByLabel('Surname').fill('Example')
    await page.getByLabel('Display name').fill('Cleo Example')
    await page.getByLabel('E-mail address').fill('cleo.example@example.org')

    await page.getByRole('button', { name: 'Send invitation' }).click()
    await expect(page.locator('.error-summary').getByText('At least one role is required.')).toBeVisible()

    await page.getByLabel('General User').check()
    await page.getByRole('combobox', { name: 'Branches' }).fill('sample')
    await page.getByRole('option', { name: 'Sample Office' }).click()
    await expect(page.getByRole('button', { name: 'Remove Sample Office' })).toBeVisible()
    await expect(page.getByText(BRANCH_2)).toHaveCount(0)
    await page.getByRole('button', { name: 'Send invitation' }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Cleo Example' })).toBeVisible()
    await expect(page.getByLabel('Activation link')).toHaveValue(LINK)
    await expect(page.getByText('shown once')).toBeVisible()

    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Cleo Example' })).toBeVisible()
    await expect(page.getByLabel('Activation link')).toHaveCount(0)
  })

  test('Users_Deactivate_AsksThenShowsInactive', async ({ page }) => {
    await page.goto(`/admin/users/${ADA_ID}`)
    await page.getByRole('button', { name: 'Deactivate' }).click()

    const dialog = page.getByRole('dialog', { name: 'Deactivate this user?' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Deactivate' })).toBeDisabled()
    await dialog.getByLabel('Reason for deactivating (required)').fill(`  ${DEACTIVATION_REASON}  `)
    await dialog.getByRole('button', { name: 'Deactivate' }).click()

    await expect(dialog).toHaveCount(0)
    await expect(page.getByRole('status').filter({ hasText: 'The user was deactivated' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reactivate' })).toBeVisible()
  })

  test('Users_DeactivateDialog_KeepsFocusInsideAndThePageBehindInert', async ({ page }) => {
    await page.goto(`/admin/users/${ADA_ID}`)
    await page.getByRole('button', { name: 'Deactivate' }).click()
    const dialog = page.getByRole('dialog', { name: 'Deactivate this user?' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByLabel('Reason for deactivating (required)')).toBeFocused()

    for (const key of ['Tab', 'Shift+Tab']) {
      for (let press = 0; press < 5; press += 1) {
        await page.keyboard.press(key)
        expect(await focusOutsideDialog(page), `${key} ${String(press + 1)}`).toBe(false)
      }
    }

    const homeLink = page.locator('header a').first()
    await homeLink.evaluate((element) => {
      element.focus()
    })
    await expect(homeLink).not.toBeFocused()
    const box = await homeLink.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.click((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2)
    await expect(page).toHaveURL(new RegExp(`/admin/users/${ADA_ID}$`))
    await expect(dialog).toBeVisible()
  })

  test('Users_DeactivateDialog_EscapeAsksBeforeDiscardingWhatWasTyped', async ({ page }) => {
    await page.goto(`/admin/users/${ADA_ID}`)
    const deactivate = page.getByRole('button', { name: 'Deactivate' })
    await deactivate.click()
    const dialog = page.getByRole('dialog', { name: 'Deactivate this user?' })
    const reason = dialog.getByLabel('Reason for deactivating (required)')
    await reason.fill(DEACTIVATION_REASON)
    const cancelBox = await dialog.getByRole('button', { name: 'Cancel' }).boundingBox()

    await page.keyboard.press('Escape')
    const keepEditing = dialog.getByRole('button', { name: 'Keep editing' })
    await expect(keepEditing).toBeFocused()
    await expect(keepEditing).toHaveAccessibleDescription('Discard what you typed?')
    expect(await dialog.getByRole('button', { name: 'Cancel' }).boundingBox()).toEqual(cancelBox)

    await page.keyboard.press('Escape')
    await expect(dialog).toBeVisible()
    await expect(keepEditing).toBeFocused()

    await keepEditing.click()
    await expect(keepEditing).toBeHidden()
    await expect(reason).toBeFocused()
    await expect(reason).toHaveValue(DEACTIVATION_REASON)

    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await dialog.getByRole('button', { name: 'Discard' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(deactivate).toBeFocused()
  })

  test('Users_DeactivateDialog_EscapeWithNothingTyped_ClosesAndReturnsFocus', async ({ page }) => {
    await page.goto(`/admin/users/${ADA_ID}`)
    const deactivate = page.getByRole('button', { name: 'Deactivate' })
    await deactivate.click()
    const dialog = page.getByRole('dialog', { name: 'Deactivate this user?' })
    await expect(dialog).toBeVisible()

    await page.keyboard.press('Escape')

    await expect(dialog).toHaveCount(0)
    await expect(deactivate).toBeFocused()
  })

  for (const theme of themes) {
    test(`Users_${theme}_ListDetailAndInviteHaveNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      for (const path of ['/admin', '/admin/users', `/admin/users?user=${ADA_ID}`, `/admin/users/${ADA_ID}`, '/admin/users/new']) {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(page.getByText('Loading', { exact: true })).toHaveCount(0)
        expect(await violations(page), path).toEqual([])
      }
    })

    test(`Users_${theme}_ScopePickerOpenHasNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto(`/admin/users/${ADA_ID}`)
      await expect(page.getByText('Example Branch').first()).toBeVisible()
      await page.getByRole('combobox', { name: 'Branches' }).click()
      await expect(page.getByRole('option', { name: 'Sample Office' })).toBeVisible()

      expect(await violations(page)).toEqual([])
    })

    test(`Users_${theme}_DeactivateDialogHasNoAxeViolations`, async ({ page }) => {
      await chooseTheme(page, theme)
      await page.goto(`/admin/users/${ADA_ID}`)
      await page.getByRole('button', { name: 'Deactivate' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()

      expect(await violations(page)).toEqual([])
    })
  }

  test('Users_NarrowViewport_ListScrollsInsideContainerNotPage', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 })
    await page.goto('/admin/users')
    await expect(page.getByRole('row')).toHaveCount(3)

    const pageScrolls = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
    expect(pageScrolls).toBe(false)
  })
})

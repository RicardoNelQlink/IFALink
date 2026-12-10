import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { ACCESS_TOKEN, API_SCOPE, mockBackend, signIn } from './support/backend'

const themes = ['light', 'dark'] as const

const tenantBranding = { productName: 'IFAnet Admin', primaryColour: '#000099', accentColour: '#2f5aa8' }

async function chooseTheme(page: Page, theme: (typeof themes)[number]): Promise<void> {
  await page.addInitScript((value) => {
    window.localStorage.setItem('ifalink.theme', value)
  }, theme)
}

async function scanForViolations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.use({ viewport: { width: 1440, height: 900 } })

test.describe('sign-in', () => {
  test('SignIn_FullRedirectFlow_UsesPkceAndLandsOnLandingScreen', async ({ page }) => {
    const record = await mockBackend(page, { me: { landingScreen: 'reporting' }, hostBranding: tenantBranding })

    await page.goto('/')
    await expect(page).toHaveURL(/\/sign-in$/)
    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to IFAnet Admin' })).toBeVisible()
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()

    await expect(page).toHaveURL(/\/reports$/)
    const authorize = record.authorizeRequests[0]
    expect(authorize?.searchParams.get('code_challenge_method')).toBe('S256')
    expect(authorize?.searchParams.get('response_type')).toBe('code')
    expect(authorize?.searchParams.get('scope')).toContain(API_SCOPE)
    expect(record.apiRequests.find((item) => item.url === '/api/me')?.authorization).toBe(`Bearer ${ACCESS_TOKEN}`)
    await expect(page.getByRole('banner').getByRole('button', { name: /account/i })).toHaveText('AE')
  })

  test('SignIn_DeepLink_ReturnsToRequestedPage', async ({ page }) => {
    await mockBackend(page)

    await page.goto('/policies')
    await expect(page).toHaveURL(/\/sign-in\?returnTo=\/policies$/)
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()

    await expect(page.getByRole('heading', { level: 1, name: 'Policy search' })).toBeVisible()
    await expect(page).toHaveURL(/\/policies$/)
  })

  test('SignIn_NoHostBranding_ShowsNeutralIfalink', async ({ page }) => {
    await mockBackend(page, { hostBranding: null })

    await page.goto('/sign-in')

    await expect(page.getByRole('heading', { level: 1, name: 'Sign in to IFALink' })).toBeVisible()
  })

  test('SignIn_TokensStayOutOfLocalStorage', async ({ page }) => {
    await mockBackend(page)
    await signIn(page)

    const local = await page.evaluate(() => JSON.stringify(window.localStorage))
    expect(local).not.toContain(ACCESS_TOKEN)
    const session = await page.evaluate(() => JSON.stringify(window.sessionStorage))
    expect(session).toContain(ACCESS_TOKEN)
  })

  test('SignIn_AfterSignIn_BrandingComesFromUserTenant', async ({ page }) => {
    await mockBackend(page, {
      hostBranding: tenantBranding,
      me: { branding: { productName: 'IFALink Admin', primaryColour: '#1f3864', accentColour: '#2f5aa8' } },
    })

    await signIn(page)

    await expect(page.getByRole('banner').getByText('IFALink Admin')).toBeVisible()
  })

  test('Menu_LimitedPermissions_HidesOtherAreasAndRefusesDirectLink', async ({ page }) => {
    await mockBackend(page, { me: { permissions: ['system.access', 'content.view'] } })
    await signIn(page)

    const menu = page.getByRole('navigation', { name: 'Main' })
    await expect(menu.getByRole('link')).toHaveText(['Cases', 'Tasks', 'Policies', 'Brokers'])

    await page.goto('/admin')
    await expect(page.getByRole('heading', { level: 1, name: 'Not permitted' })).toBeVisible()
  })

  test('Session_ExpiredOnApi_SignsInAgainWithPromptLogin', async ({ page }) => {
    const record = await mockBackend(page)
    await signIn(page)
    // The API's 8-hour limit (OI-09) refuses the next request; later ones succeed after signing in again.
    let refused = false
    await page.route('**/api/me', async (route) => {
      if (!refused) {
        refused = true
        await route.fulfill({
          status: 401,
          contentType: 'application/problem+json',
          body: JSON.stringify({ status: 401, title: 'Your session has ended. Sign in again.', code: 'session.expired' }),
        })
        return
      }
      await route.fallback()
    })

    await page.goto('/cases')

    await expect.poll(() => record.authorizeRequests.length).toBe(2)
    expect(record.authorizeRequests[1]?.searchParams.get('prompt')).toBe('login')
    await expect(page.getByRole('heading', { level: 1, name: 'Cases' })).toBeVisible()
  })

  test('SignIn_IdentityNotLinked_ShowsSignedOutNoticeWithoutLooping', async ({ page }) => {
    const record = await mockBackend(page, {
      meRefusals: [{ status: 401, code: 'identity.unknown', title: 'Your sign-in is not linked to an account.' }],
    })

    await page.goto('/')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()

    await expect(page).toHaveURL(/\/sign-in$/)
    await expect(page.getByRole('status')).toContainText('not linked to an IFALink user')
    expect(record.authorizeRequests).toHaveLength(1)
  })

  test('Account_SignOut_EndsEntraSessionAndShowsNotice', async ({ page }) => {
    const record = await mockBackend(page)
    await signIn(page)

    await page.getByRole('banner').getByRole('button', { name: /account/i }).click()
    await expect(page.getByText('ada.example@example.org')).toBeVisible()
    await page.getByRole('button', { name: 'Sign out' }).click()

    await expect(page).toHaveURL(/\/sign-in$/)
    await expect(page.getByRole('status')).toHaveText('You have signed out.')
    expect(record.logoutRequests).toHaveLength(1)
    const session = await page.evaluate(() => JSON.stringify(window.sessionStorage))
    expect(session).not.toContain(ACCESS_TOKEN)
  })

  test('Account_SignOutInOneTab_SignsOutTheOther', async ({ context }) => {
    await mockBackend(context)
    const first = await context.newPage()
    const second = await context.newPage()
    await signIn(first)
    await signIn(second)

    await first.getByRole('banner').getByRole('button', { name: /account/i }).click()
    await first.getByRole('button', { name: 'Sign out' }).click()

    await expect(second).toHaveURL(/\/sign-in$/)
    await expect(second.getByRole('status')).toHaveText('You have signed out.')
  })

  for (const [code, heading] of [
    ['activation.email-mismatch', 'sent to a different e-mail address'],
    ['activation.email-missing', 'did not provide an e-mail address'],
  ] as const) {
    test(`Activation_Refused_${code}_ShowsMessageAndKeepsInvitation`, async ({ page }) => {
      await mockBackend(page, {
        api: ({ method, path }) =>
          method === 'POST' && path === '/api/activation'
            ? { status: 403, body: { status: 403, title: 'Refused.', code, correlationId: 'e2e-correlation' } }
            : undefined,
      })
      await page.goto('/activate#token=test-activation-token-0001')
      await page.getByRole('button', { name: 'Continue with Microsoft' }).click()

      await expect(page.getByRole('alert')).toContainText(heading)
      await expect(page.getByRole('button', { name: 'Sign in with another account' })).toHaveCount(code === 'activation.email-mismatch' ? 1 : 0)
      const pending = await page.evaluate(() => window.sessionStorage.getItem('ifalink.activation'))
      expect(pending).toContain('test-activation-token-0001')
    })

    for (const theme of themes) {
      test(`Accessibility_Activation_${code}_In${theme}Mode_HasNoWcagViolations`, async ({ page }) => {
        await mockBackend(page, {
          api: ({ method, path }) =>
            method === 'POST' && path === '/api/activation'
              ? { status: 403, body: { status: 403, title: 'Refused.', code, correlationId: 'e2e-correlation' } }
              : undefined,
        })
        await chooseTheme(page, theme)
        await page.goto('/activate#token=test-activation-token-0001')
        await page.getByRole('button', { name: 'Continue with Microsoft' }).click()
        await expect(page.getByRole('alert')).toContainText(heading)

        expect(await scanForViolations(page)).toEqual([])
      })
    }
  }

  test('Configuration_Missing_ShowsConfigurationErrorAndNeverRedirects', async ({ page }) => {
    const record = await mockBackend(page, { noConfig: true })

    await page.goto('/')

    await expect(page.getByRole('heading', { level: 1, name: 'IFALink is not configured' })).toBeVisible()
    await expect(page.getByText('authority: required')).toBeVisible()
    expect(record.authorizeRequests).toHaveLength(0)
  })

  test.describe('idle sign-out', () => {
    test('Idle_WarningThenStaySignedIn_KeepsSession', async ({ page }) => {
      await mockBackend(page, { idleTimeoutSeconds: 6, idleWarningSeconds: 4 })
      await signIn(page)

      const dialog = page.getByRole('alertdialog', { name: 'Are you still there?' })
      await expect(dialog).toBeVisible({ timeout: 5000 })
      await expect(dialog.getByRole('button', { name: 'Stay signed in' })).toBeFocused()
      await dialog.getByRole('button', { name: 'Stay signed in' }).click()

      await expect(dialog).toBeHidden()
      await expect(page).not.toHaveURL(/\/sign-in/)
    })

    test('Idle_Warning_KeepsFocusInsideAndThePageBehindInert_EscapeStaysSignedIn', async ({ page }) => {
      await mockBackend(page, { idleTimeoutSeconds: 30, idleWarningSeconds: 28 })
      await signIn(page)
      const dialog = page.getByRole('alertdialog', { name: 'Are you still there?' })
      await expect(dialog).toBeVisible({ timeout: 5000 })
      await expect(dialog.getByRole('button', { name: 'Stay signed in' })).toBeFocused()

      // Past the last button the browser moves focus to its own interface (the body here), never to the page.
      for (const key of ['Tab', 'Shift+Tab']) {
        for (let press = 0; press < 4; press += 1) {
          await page.keyboard.press(key)
          const outside = await page.evaluate(() => {
            const active = document.activeElement
            return active !== null && active !== document.body && active.closest('dialog[open]') === null
          })
          expect(outside, `${key} ${String(press + 1)}`).toBe(false)
        }
      }

      const accountButton = page.locator('header').getByRole('button', { name: /account/i })
      await accountButton.evaluate((element) => {
        element.focus()
      })
      await expect(accountButton).not.toBeFocused()
      const box = await accountButton.boundingBox()
      expect(box).not.toBeNull()
      await page.mouse.click((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2)
      await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0)
      await expect(dialog).toBeVisible()

      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(page).not.toHaveURL(/\/sign-in/)
    })

    test('Idle_NoResponse_SignsOutWithNotice', async ({ page }) => {
      const record = await mockBackend(page, { idleTimeoutSeconds: 4, idleWarningSeconds: 2 })
      await signIn(page)

      await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 4000 })
      await expect(page).toHaveURL(/\/sign-in$/, { timeout: 8000 })
      await expect(page.getByRole('status')).toHaveText('You were signed out because there was no activity for a while.')
      expect(record.logoutRequests).toHaveLength(1)
    })

    test('Idle_ActivityInAnotherTab_KeepsThisTabAlive', async ({ context }) => {
      await mockBackend(context, { idleTimeoutSeconds: 6, idleWarningSeconds: 2 })
      const quiet = await context.newPage()
      const busy = await context.newPage()
      await signIn(quiet)
      await signIn(busy)

      for (let second = 0; second < 8; second += 1) {
        await busy.mouse.move(100 + second * 10, 200)
        await busy.waitForTimeout(1000)
      }

      await expect(quiet.getByRole('alertdialog')).toBeHidden()
      await expect(quiet).not.toHaveURL(/\/sign-in/)
    })
  })

  for (const theme of themes) {
    test(`Accessibility_SignInPageIn${theme}Mode_HasNoWcagViolations`, async ({ page }) => {
      await mockBackend(page, { hostBranding: tenantBranding })
      await chooseTheme(page, theme)
      await page.goto('/sign-in')
      await expect(page.getByRole('heading', { level: 1, name: 'Sign in to IFAnet Admin' })).toBeVisible()

      expect(await scanForViolations(page)).toEqual([])
    })

    test(`Accessibility_ActivationPageIn${theme}Mode_HasNoWcagViolations`, async ({ page }) => {
      await mockBackend(page)
      await chooseTheme(page, theme)
      await page.goto('/activate#token=test-activation-token-0001')
      await expect(page.getByRole('button', { name: 'Continue with Microsoft' })).toBeVisible()
      expect(page.url()).not.toContain('token=')

      expect(await scanForViolations(page)).toEqual([])
    })

    test(`Accessibility_AccountMenuOpenIn${theme}Mode_HasNoWcagViolations`, async ({ page }) => {
      await mockBackend(page)
      await chooseTheme(page, theme)
      await signIn(page)
      await page.getByRole('banner').getByRole('button', { name: /account/i }).click()
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()

      expect(await scanForViolations(page)).toEqual([])
    })

    test(`Accessibility_IdleWarningIn${theme}Mode_HasNoWcagViolations`, async ({ page }) => {
      await mockBackend(page, { idleTimeoutSeconds: 30, idleWarningSeconds: 28 })
      await chooseTheme(page, theme)
      await signIn(page)
      await expect(page.getByRole('alertdialog')).toBeVisible({ timeout: 5000 })

      expect(await scanForViolations(page)).toEqual([])
    })
  }
})

/**
 * Signs a test account in by hand and saves its session for the smoke tests (IFA-004). Entra External ID asks for a
 * second factor (E14-AC08), so the sign-in is made by the person running the suite, in a visible browser; nothing of the
 * account's credentials passes through this repository, the environment or the logs.
 *
 *   IFALINK_SMOKE_ACCOUNT=primary    npm run e2e:deployed:login
 *   IFALINK_SMOKE_ACCOUNT=restricted npm run e2e:deployed:login
 */
import { test } from '@playwright/test'
import { skipReason, type SmokeAccount } from './environment'
import { openSignedIn, saveSession } from './session'

const SIGN_IN_MINUTES = 5

test('sign in a smoke test account by hand and save its session', async ({ page }) => {
  const reason = skipReason()
  test.skip(reason !== null, reason ?? '')
  const requested = process.env['IFALINK_SMOKE_ACCOUNT'] ?? 'primary'
  test.skip(requested !== 'primary' && requested !== 'restricted', 'IFALINK_SMOKE_ACCOUNT must be primary or restricted')
  const account = requested as SmokeAccount
  test.setTimeout((SIGN_IN_MINUTES + 1) * 60_000)

  // The person running the suite completes the sign-in, second factor included, in the browser window that opens; the
  // application reads the signed-in user once it is back.
  const signedIn = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/me' && response.request().method() === 'GET' && response.status() === 200,
    { timeout: SIGN_IN_MINUTES * 60_000 },
  )
  await page.goto('/')
  await signedIn
  await openSignedIn(page, '/')
  const path = await saveSession(page, account)
  console.log(`Saved the ${account} account's session to ${path}. Never commit or share it.`)
})

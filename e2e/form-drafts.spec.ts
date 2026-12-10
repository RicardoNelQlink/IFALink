import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

/**
 * ADR-0067 (IFALink-qe05): a long form keeps its unsaved changes in the tab's session storage, offers them back after a
 * reload, and leaves nothing behind on discard or sign-out.
 */
const DRAFT_PREFIX = 'ifalink.draft.'

function draftsApi(): NonNullable<BackendOptions['api']> {
  return ({ path }) => (path.startsWith('/api/lookups/') ? { status: 200, body: { items: [], nextCursor: null } } : undefined)
}

const themes = ['light', 'dark'] as const

function draftsKept(page: Page): Promise<string[]> {
  return page.evaluate((prefix) => Object.keys(window.sessionStorage).filter((key) => key.startsWith(prefix)), DRAFT_PREFIX)
}

/** Types into the create form and waits until the draft is written (at most once a second). */
async function typeADraft(page: Page): Promise<void> {
  await page.goto('/policies/new')
  await expect(page.getByRole('heading', { level: 1, name: 'Create policy' })).toBeVisible()
  await page.getByLabel('Reason for creating the policy directly').fill('Migration correction for ticket MIG-0042')
  await page.getByLabel('Policy owner surname').fill('Example')
  await page.getByLabel('Comments').fill('Call the client back')
  await expect.poll(() => draftsKept(page)).toHaveLength(1)
}

async function reload(page: Page): Promise<void> {
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Create policy' })).toBeVisible()
}

test.describe('form drafts', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test.beforeEach(async ({ page }) => {
    // The warning on unsaved changes asks before the reload; the test answers it.
    page.on('dialog', (dialog) => {
      void dialog.accept()
    })
    await mockBackend(page, { api: draftsApi(), me: { permissions: ['system.access', 'content.view', 'policy.update', 'config.masterdata.manage'] } })
    await signIn(page)
  })

  test('ADR0067_PolicyCreate_TypedThenReloaded_TheDraftIsOffered_AndRestoreFillsIt', async ({ page }) => {
    await typeADraft(page)

    await reload(page)

    const notice = page.getByTestId('form-draft-notice')
    await expect(notice).toContainText('Restore your unsaved changes from')
    await expect(page.getByLabel('Comments')).toHaveValue('')
    await notice.getByRole('button', { name: 'Restore' }).click()
    await expect(page.getByLabel('Comments')).toHaveValue('Call the client back')
    await expect(page.getByLabel('Policy owner surname')).toHaveValue('Example')
    await expect(page.getByLabel('Reason for creating the policy directly')).toHaveValue('Migration correction for ticket MIG-0042')
    await expect(notice).toHaveCount(0)
  })

  test('ADR0067_PolicyCreate_Discard_ClearsTheDraft', async ({ page }) => {
    await typeADraft(page)
    await reload(page)

    await page.getByTestId('form-draft-notice').getByRole('button', { name: 'Discard' }).click()

    await expect(page.getByTestId('form-draft-notice')).toHaveCount(0)
    expect(await draftsKept(page)).toEqual([])
    await expect(page.getByLabel('Comments')).toHaveValue('')
    await reload(page)
    await expect(page.getByTestId('form-draft-notice')).toHaveCount(0)
  })

  test('ADR0067_SignOut_LeavesNothingInSessionStorage', async ({ page }) => {
    await typeADraft(page)

    await page.getByRole('banner').getByRole('button', { name: /account/i }).click()
    await page.getByRole('button', { name: 'Sign out' }).click()

    await expect(page).toHaveURL(/\/sign-in$/)
    expect(await draftsKept(page)).toEqual([])
    const stored = await page.evaluate(() => JSON.stringify(window.sessionStorage))
    expect(stored).not.toContain('Call the client back')
  })

  for (const theme of themes) {
    test(`ADR0067_TheNotice_${theme}_HasNoAxeViolations`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      await typeADraft(page)
      await reload(page)
      await expect(page.getByTestId('form-draft-notice')).toBeVisible()

      const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()

      expect(scan.violations).toEqual([])
    })
  }
})

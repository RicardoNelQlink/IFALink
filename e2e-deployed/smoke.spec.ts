/**
 * The deployed-environment smoke suite (IFA-004): a few checks against a real deployment, with real sign-in, the real API,
 * Cloudflare, the origin lock, CORS, Blob Storage, the worker and SignalR. The mocked suite in e2e/ stays the main
 * end-to-end suite; this one only proves that a deployment works end to end. Opt-in, and never against production by
 * default: see e2e-deployed/README.md.
 */
import { expect, test, type Browser, type Page } from '@playwright/test'
import { settings, skipReason, type SmokeAccount } from './environment'
import { callApi, hasSession, openSignedIn, restoreSessionStorage, storageStateOf } from './session'

const notConfigured = skipReason()
test.skip(notConfigured !== null, notConfigured ?? '')

async function signedInPage(browser: Browser, account: SmokeAccount): Promise<Page> {
  test.skip(!hasSession(account), `no saved session for the ${account} account: run IFALINK_SMOKE_ACCOUNT=${account} npm run e2e:deployed:login`)
  const context = await browser.newContext({ baseURL: settings().baseUrl, storageState: storageStateOf(account) })
  await restoreSessionStorage(context, account, new URL(settings().baseUrl).origin)
  const page = await context.newPage()
  await openSignedIn(page)
  return page
}

interface Me {
  permissions: string[]
  landingScreen: string
  landingScreenPreference: string | null
}

interface QueuedExport {
  id: string
  status: 'Pending' | 'Running' | 'Ready' | 'Failed'
  failureReason?: string | null
}

test.describe(`deployed smoke (${settings().environment})`, () => {
  test.describe.configure({ mode: 'serial' })

  test('sign-in: the signed-in application opens, not the sign-in screen', async ({ browser }) => {
    const page = await signedInPage(browser, 'primary')

    await expect(page).not.toHaveURL(/\/sign-in$/)
    await expect(page.getByRole('navigation').first()).toBeVisible()
    await page.context().close()
  })

  test('authenticated read: the API answers the signed-in user and a list through the published host name', async ({ browser }) => {
    const page = await signedInPage(browser, 'primary')

    const me = await callApi(page, 'GET', '/api/me')
    expect(me.status).toBe(200)
    expect(Array.isArray((me.body as Me).permissions)).toBe(true)
    expect(me.correlationId, 'X-Correlation-Id exposed to the browser').not.toBeNull()
    const datasets = await callApi(page, 'GET', '/api/datasets')
    expect([200, 403]).toContain(datasets.status)
    await page.context().close()
  })

  test('permission refusal: the restricted account is refused with 403', async ({ browser }) => {
    const page = await signedInPage(browser, 'restricted')

    const refused = await callApi(page, 'GET', settings().refusedApiPath)
    expect(refused.status, `GET ${settings().refusedApiPath} as the restricted account`).toBe(403)
    await page.context().close()
  })

  test('write: the landing preference is saved, then put back as it was', async ({ browser }) => {
    const page = await signedInPage(browser, 'primary')
    const before = (await callApi(page, 'GET', '/api/me')).body as Me

    const saved = await callApi(page, 'PUT', '/api/me/landing-screen', { landingScreen: before.landingScreenPreference ?? before.landingScreen })
    expect(saved.status, 'PUT /api/me/landing-screen').toBeLessThan(300)
    const restored = await callApi(page, 'PUT', '/api/me/landing-screen', { landingScreen: before.landingScreenPreference })
    expect(restored.status, 'PUT /api/me/landing-screen (put back)').toBeLessThan(300)
    const after = (await callApi(page, 'GET', '/api/me')).body as Me
    expect(after.landingScreenPreference).toBe(before.landingScreenPreference)
    await page.context().close()
  })

  test('export: a file comes back with its file name readable by the browser', async ({ browser }) => {
    const path = settings().exportPath
    test.skip(path === undefined, 'IFALINK_SMOKE_EXPORT_PATH not set')
    const page = await signedInPage(browser, 'primary')

    const file = await callApi(page, 'GET', path ?? '')
    expect(file.status, `GET ${path ?? ''}`).toBe(200)
    expect(file.contentType ?? '').not.toContain('json')
    expect(file.size).toBeGreaterThan(0)
    expect(file.contentDisposition, 'Content-Disposition exposed to the browser (IFA-006)').toMatch(/filename/i)
    await page.context().close()
  })

  test('document: the current version comes back through the API with its file name readable by the browser', async ({ browser }) => {
    const id = settings().documentId
    test.skip(id === undefined, 'IFALINK_SMOKE_DOCUMENT_ID not set')
    const page = await signedInPage(browser, 'primary')

    // ADR-0063: streamed by the API from the storage account's private endpoint; no storage URL reaches the browser.
    const file = await callApi(page, 'GET', `/api/documents/${encodeURIComponent(id ?? '')}/content`)
    expect(file.status, 'GET /api/documents/{id}/content').toBe(200)
    expect(file.contentType ?? '').not.toContain('json')
    expect(file.size).toBeGreaterThan(0)
    expect(file.contentDisposition, 'Content-Disposition exposed to the browser (IFA-006)').toMatch(/filename/i)
    await page.context().close()
  })

  test('background job: a queued export completes and its file can be fetched', async ({ browser }) => {
    const path = settings().jobExportPath
    test.skip(path === undefined, 'IFALINK_SMOKE_JOB_EXPORT_PATH not set')
    test.setTimeout((settings().jobTimeoutSeconds + 60) * 1000)
    const page = await signedInPage(browser, 'primary')
    const exportsPath = (path ?? '').startsWith('/api/datasets') ? '/api/datasets/exports' : '/api/reports/exports'

    const queued = await callApi(page, 'GET', path ?? '')
    expect(queued.status, `GET ${path ?? ''}`).toBeLessThan(300)
    expect(queued.contentType ?? '', 'the export is queued as a background job, not answered with the file').toContain('json')
    const id = (queued.body as QueuedExport).id

    let outcome: QueuedExport | undefined
    await expect
      .poll(
        async () => {
          const list = (await callApi(page, 'GET', exportsPath)).body as { exports: QueuedExport[] }
          outcome = list.exports.find((item) => item.id === id)
          return outcome?.status
        },
        { timeout: settings().jobTimeoutSeconds * 1000, intervals: [2_000, 5_000, 10_000] },
      )
      .toMatch(/^(Ready|Failed)$/)
    expect(outcome?.status, `the export's outcome (${outcome?.failureReason ?? 'no failure reason'})`).toBe('Ready')

    // ADR-0063: the file through the API, as the application downloads it.
    const file = await callApi(page, 'GET', `${exportsPath}/${encodeURIComponent(id)}/content`)
    expect(file.status, `GET ${exportsPath}/{id}/content`).toBe(200)
    expect(file.contentType ?? '').not.toContain('json')
    expect(file.size).toBeGreaterThan(0)
    expect(file.contentDisposition, 'Content-Disposition exposed to the browser (IFA-006)').toMatch(/filename/i)
    await page.context().close()
  })

  test('SignalR: the notification hub connects through the published API host name', async ({ browser }) => {
    test.skip(!hasSession('primary'), 'no saved session for the primary account: run IFALINK_SMOKE_ACCOUNT=primary npm run e2e:deployed:login')
    const context = await browser.newContext({ baseURL: settings().baseUrl, storageState: storageStateOf('primary') })
    await restoreSessionStorage(context, 'primary', new URL(settings().baseUrl).origin)
    const page = await context.newPage()
    const negotiated = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/hubs/notifications/negotiate'))
    const handshake = new Promise<void>((resolve) => {
      page.on('websocket', (socket) => {
        if (!socket.url().includes('/hubs/notifications')) {
          return
        }
        socket.on('framereceived', (frame) => {
          // The SignalR handshake answer is an empty JSON object followed by the record separator.
          if (typeof frame.payload === 'string' && frame.payload.startsWith('{}')) {
            resolve()
          }
        })
      })
    })

    await openSignedIn(page)
    expect((await negotiated).status(), 'POST /hubs/notifications/negotiate').toBe(200)
    await expect(Promise.race([handshake.then(() => true), page.waitForTimeout(30_000).then(() => false)])).resolves.toBe(true)
    await context.close()
  })
})

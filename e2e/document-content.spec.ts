import { expect, test } from '@playwright/test'
import { ACCESS_TOKEN, mockBackend, signIn, type BackendOptions } from './support/backend'

/**
 * ADR-0063 (IFA-002): a document opens, and a prepared export downloads, through the API. The browser calls the content
 * endpoint with its bearer token and is never given a storage URL; a document is shown in the tab held from the click.
 */

const TASK_ID = '00000000-0000-4000-8000-000000000f31'
const CASE_ID = '00000000-0000-4000-8000-000000000c31'
const USER_ID = '00000000-0000-4000-8000-0000000000a9'
const DOCUMENT_ID = '00000000-0000-4000-8000-000000000d31'

function task() {
  return {
    id: TASK_ID,
    taskNumber: 'TSK-02001',
    caseId: CASE_ID,
    title: 'Check the signed letter',
    description: 'Open the letter and confirm the signature.',
    status: 'InProgress',
    assigneeUserId: USER_ID,
    holderName: 'Aisha Example',
    queueId: null,
    priority: 'Medium',
    slaBusinessDays: 1,
    isMandatory: true,
    dueDate: '2026-11-04',
    originalDueDate: null,
    dueDateOverrideReason: null,
    isSlaBreached: false,
    breachedAt: null,
    sequence: 1,
    isDocumentsCheck: false,
    documentsComplete: null,
    cancellationReason: null,
    completedAt: null,
    cancelledAt: null,
    startedAt: '2026-11-02T09:15:00Z',
    version: 1,
  }
}

function documentRow() {
  return {
    id: DOCUMENT_ID, caseId: CASE_ID, taskId: null, policyId: null, brokerId: null, documentTypeId: 't1', documentTypeName: 'Supporting Document',
    fileName: 'Signed letter.txt', contentType: 'text/plain', description: null, currentVersion: 1, version: 1, sizeBytes: 26, scanStatus: 'Clean',
    isOriginalImmutable: false, uploadedByUserId: USER_ID, uploadedByName: 'Aisha Example', uploadedAt: '2026-11-04T08:00:00Z', legalHold: false, underLegalHold: false,
  }
}

function taskApi(content: () => ReturnType<NonNullable<BackendOptions['api']>>): NonNullable<BackendOptions['api']> {
  return ({ method, path }) => {
    if (method !== 'GET') {
      return undefined
    }
    if (path === `/api/documents/${DOCUMENT_ID}/content`) {
      return content()
    }
    if (path === `/api/tasks/${TASK_ID}`) {
      return { status: 200, body: task() }
    }
    if (path === `/api/cases/${CASE_ID}`) {
      return { status: 200, body: { id: CASE_ID, caseNumber: 'SV-26-02001', caseType: 'Servicing', title: 'Servicing: Smit', status: 'InProgress', policyId: null, policyNumber: null, policyIdText: null, clientName: 'A. Smit', productProviderId: null, servicingTypeName: null, version: 1 } }
    }
    if (path === `/api/cases/${CASE_ID}/documents`) {
      return { status: 200, body: { items: [documentRow()], nextCursor: null } }
    }
    if (path.endsWith('/comments') || path.startsWith('/api/lookups/')) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    return undefined
  }
}

const PERMISSIONS = ['system.access', 'content.view', 'task.execute', 'reports.view']

test.describe('documents and exports through the API (ADR-0063)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('ADR0063_ACleanDocument_OpensInANewTab_FromTheApisContent_WithNoStorageUrl', async ({ page }) => {
    const record = await mockBackend(page, {
      me: { permissions: PERMISSIONS },
      api: taskApi(() => ({ status: 200, file: { contentType: 'text/plain', fileName: 'Signed letter.txt', content: 'Signed by A. Smit, 2026.' } })),
    })
    const outside: string[] = []
    page.context().on('request', (request) => {
      const url = request.url()
      if (/blob\.core\.windows\.net|sig=/i.test(url)) {
        outside.push(url)
      }
    })
    await signIn(page)
    await page.goto(`/tasks/${TASK_ID}`)

    const popup = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'Open Signed letter.txt' }).click()
    const tab = await popup
    await tab.waitForURL(/^blob:/)
    await expect(tab.locator('body')).toContainText('Signed by A. Smit, 2026.')

    const content = record.apiRequests.filter((item) => item.url === `/api/documents/${DOCUMENT_ID}/content`)
    expect(content).toEqual([{ url: `/api/documents/${DOCUMENT_ID}/content`, authorization: `Bearer ${ACCESS_TOKEN}` }])
    expect(record.apiRequests.some((item) => item.url.endsWith('/open'))).toBe(false)
    expect(outside).toEqual([])
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('ADR0063_ADocumentStillBeingScanned_IsRefused_TheHeldTabCloses_AndTheTaskSaysWhy', async ({ page }) => {
    await mockBackend(page, {
      me: { permissions: PERMISSIONS },
      api: taskApi(() => ({ status: 409, body: { status: 409, title: 'The document is being scanned.', code: 'document.scan-pending' } })),
    })
    await signIn(page)
    await page.goto(`/tasks/${TASK_ID}`)

    const popup = page.waitForEvent('popup')
    await page.getByRole('button', { name: 'Open Signed letter.txt' }).click()
    const tab = await popup
    // The held tab may already be closed when the test reaches this line; a wait for the close event would then never end.
    await expect.poll(() => tab.isClosed()).toBe(true)

    await expect(page.getByRole('alert')).toHaveText('This document is still being scanned. Try again in a moment.')
  })

  test('ADR0063_AReadyExport_DownloadsFromTheApi_UnderItsFileName', async ({ page }) => {
    const exportRow = { id: 'e1', reportCode: 'task-completion', fileName: 'task-completion-2026-10-31.xlsx', status: 'Ready', failureReason: null, sizeBytes: 2048, requestedAt: '2026-11-21T09:00:00Z', completedAt: '2026-11-21T09:01:00Z', expiresAt: '2026-11-28T09:00:00Z' }
    const record = await mockBackend(page, {
      me: { permissions: PERMISSIONS },
      api: ({ method, path }) => {
        if (method !== 'GET') {
          return undefined
        }
        if (path === '/api/reports') {
          return { status: 200, body: { reports: [], figuresAsAt: '2026-11-20T00:35:00Z' } }
        }
        if (path === '/api/reports/exports') {
          return { status: 200, body: { exports: [exportRow] } }
        }
        if (path === '/api/reports/exports/e1/content') {
          return { status: 200, file: { contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', fileName: 'task-completion-2026-10-31.xlsx', content: 'PK-workbook' } }
        }
        return undefined
      },
    })
    await signIn(page)
    await page.goto('/reports')

    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download task-completion-2026-10-31.xlsx' }).click()
    expect((await download).suggestedFilename()).toBe('task-completion-2026-10-31.xlsx')

    expect(record.apiRequests.filter((item) => item.url === '/api/reports/exports/e1/content')).toEqual([{ url: '/api/reports/exports/e1/content', authorization: `Bearer ${ACCESS_TOKEN}` }])
    expect(record.apiRequests.some((item) => item.url.endsWith('/download'))).toBe(false)
  })
})

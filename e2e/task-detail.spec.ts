import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mockBackend, signIn, type BackendOptions } from './support/backend'

const TASK_ID = '00000000-0000-4000-8000-000000000f11'
const CASE_ID = '00000000-0000-4000-8000-000000000c21'
const USER_ID = '00000000-0000-4000-8000-0000000000a9'

interface State {
  posts: { path: string; body: unknown }[]
}

function task(overrides: Record<string, unknown> = {}) {
  return {
    id: TASK_ID,
    taskNumber: 'TSK-01039',
    caseId: CASE_ID,
    title: 'Are all required documents correct and complete?',
    description: 'Check that every document the servicing request needs is on the case and readable.',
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
    sequence: 2,
    isDocumentsCheck: true,
    documentsComplete: null,
    cancellationReason: null,
    completedAt: null,
    cancelledAt: null,
    startedAt: '2026-11-02T09:15:00Z',
    version: 3,
    ...overrides,
  }
}

/** A small in-memory API for the task detail screen in the mocked browser session. */
function taskApi(state: State): NonNullable<BackendOptions['api']> {
  return ({ method, path, body }) => {
    if (method === 'POST') {
      state.posts.push({ path, body })
      if (path.endsWith('/comments')) {
        return { status: 200, body: { id: 'c2', taskId: TASK_ID, commentText: 'Certified copy checked.', createdByUserId: USER_ID, createdByName: 'Aisha Example', createdAt: '2026-11-04T09:01:00Z' } }
      }
      return { status: 200, body: task({ status: 'Completed', documentsComplete: false, completedAt: '2026-11-04T09:00:00Z', version: 4 }) }
    }
    if (path === `/api/tasks/${TASK_ID}`) {
      return { status: 200, body: task() }
    }
    if (path === `/api/cases/${CASE_ID}`) {
      return {
        status: 200,
        body: { id: CASE_ID, caseNumber: 'SV-26-01169', caseType: 'Servicing', title: 'Servicing: Smit: Example Life', status: 'InProgress', policyId: '00000000-0000-4000-8000-000000000e02', policyNumber: 'HLL870233', policyIdText: '004117', clientName: 'A. Smit', productProviderId: null, servicingTypeName: 'Change of banking details', version: 2 },
      }
    }
    if (path === `/api/cases/${CASE_ID}/documents`) {
      return {
        status: 200,
        body: {
          items: [
            { id: 'd1', caseId: CASE_ID, taskId: null, policyId: null, brokerId: null, documentTypeId: 't1', documentTypeName: 'Proof of banking', fileName: 'Bank confirmation letter.pdf', contentType: 'application/pdf', description: null, currentVersion: 1, version: 1, sizeBytes: 1000, scanStatus: 'Clean', isOriginalImmutable: false, uploadedByUserId: USER_ID, uploadedByName: 'Aisha Example', uploadedAt: '2026-11-04T08:00:00Z', legalHold: false, underLegalHold: true },
          ],
          nextCursor: null,
        },
      }
    }
    if (path === `/api/tasks/${TASK_ID}/comments`) {
      return { status: 200, body: { items: [{ id: 'c1', taskId: TASK_ID, commentText: 'Bank confirmation letter received; signature page still outstanding.', createdByUserId: USER_ID, createdByName: 'Aisha Example', createdAt: '2026-11-04T06:41:00Z' }], nextCursor: null } }
    }
    if (path.startsWith('/api/lookups/')) {
      return { status: 200, body: { items: [], nextCursor: null } }
    }
    return undefined
  }
}

async function violations(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return result.violations
}

test.describe('task detail', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  for (const theme of ['light', 'dark'] as const) {
    test(`TaskDetail_${theme}_ShowsTheTask_HasNoAxeViolations_AndCompletesTheDocumentsCheck`, async ({ page }) => {
      await page.addInitScript((value) => {
        window.localStorage.setItem('ifalink.theme', value)
      }, theme)
      const state: State = { posts: [] }
      await mockBackend(page, { api: taskApi(state), me: { permissions: ['system.access', 'content.view', 'task.execute', 'task.manage', 'task.duedate.override', 'task.sla.restart', 'document.upload'] } })
      await signIn(page)
      await page.goto(`/tasks/${TASK_ID}`)

      await expect(page.getByRole('heading', { level: 1, name: 'Are all required documents correct and complete?' })).toBeVisible()
      await expect(page.getByRole('heading', { level: 2, name: 'SLA' })).toBeVisible()
      await expect(page.getByText('Bank confirmation letter.pdf')).toBeVisible()
      await expect(page.getByText('Aisha Example', { exact: true }).first()).toBeVisible()
      await expect(page.getByText('Started', { exact: true })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Override due date' })).toBeVisible()
      expect(await violations(page)).toEqual([])

      await page.getByLabel('Add a comment').fill('Certified copy checked.')
      await page.getByRole('button', { name: 'Complete task' }).click()
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.getByRole('radio', { name: /^No/ }).check()
      expect(await violations(page)).toEqual([])
      await page.getByRole('dialog').getByRole('button', { name: 'Complete task' }).click()

      await expect
        .poll(() => state.posts)
        .toEqual([
          { path: `/api/tasks/${TASK_ID}/complete`, body: { version: 3, documentsComplete: false } },
          { path: `/api/tasks/${TASK_ID}/comments`, body: { commentText: 'Certified copy checked.' } },
        ])
    })
  }
})

import { describe, expect, it, vi } from 'vitest'
import { ApiError, createApiClient, fileNameFrom, markInlineRefusal, newTraceparent, problemFrom, type ApiClientOptions } from './client'

function problem(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/problem+json' } })
}

function setup(responses: Response[], overrides: Partial<ApiClientOptions> = {}) {
  const fetch = vi.fn<typeof globalThis.fetch>()
  for (const response of responses) {
    fetch.mockResolvedValueOnce(response)
  }
  const getAccessToken = vi.fn(() => Promise.resolve('fake-access-token'))
  const onRefusal = vi.fn()
  const client = createApiClient({ baseUrl: 'https://api.example.test', getAccessToken, onRefusal, fetch, ...overrides })
  return { client, fetch, getAccessToken, onRefusal }
}

function headersOf(fetch: ReturnType<typeof vi.fn<typeof globalThis.fetch>>, call = 0): Record<string, string> {
  return fetch.mock.calls[call]?.[1]?.headers as Record<string, string>
}

describe('api client', () => {
  it('Get_AddsBearerTokenTraceparentAndParsesJson', async () => {
    const { client, fetch } = setup([new Response(JSON.stringify({ value: 1 }), { status: 200 })])

    const result = await client.get<{ value: number }>('/api/me')

    expect(result).toEqual({ value: 1 })
    expect(fetch.mock.calls[0]?.[0]).toBe('https://api.example.test/api/me')
    const headers = headersOf(fetch)
    expect(headers['Authorization']).toBe('Bearer fake-access-token')
    expect(headers['traceparent']).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
    expect(fetch.mock.calls[0]?.[1]?.credentials).toBe('omit')
  })

  it('Get_Anonymous_SendsNoToken', async () => {
    const { client, fetch, getAccessToken } = setup([new Response('{}', { status: 200 })])

    await client.get('/api/branding?hostname=admin.example.test', { anonymous: true })

    expect(getAccessToken).not.toHaveBeenCalled()
    expect(headersOf(fetch)['Authorization']).toBeUndefined()
  })

  it('Post_OnStatus_ReportsTheStatusOfASuccessfulAnswer_200AndThen201', async () => {
    const { client } = setup([new Response('{}', { status: 200 }), new Response('{}', { status: 201 })])
    const statuses: number[] = []

    await client.post('/api/policies/x/payments', {}, { onStatus: (status) => statuses.push(status) })
    await client.post('/api/policies/x/payments', {}, { onStatus: (status) => statuses.push(status) })

    expect(statuses).toEqual([200, 201])
  })

  it('Post_OnStatus_IsNotCalledForARefusal', async () => {
    const { client } = setup([problem(409, { code: 'request.reused', title: 'Reused' })])
    const onStatus = vi.fn()

    await expect(client.post('/api/policies/x/payments', {}, { onStatus })).rejects.toBeInstanceOf(ApiError)

    expect(onStatus).not.toHaveBeenCalled()
  })

  it('Post_SendsJsonBodyAndAcceptsNoContent', async () => {
    const { client, fetch } = setup([new Response(null, { status: 204 })])

    await expect(client.post('/api/activation', { token: 'fake' })).resolves.toBeUndefined()

    expect(fetch.mock.calls[0]?.[1]?.body).toBe('{"token":"fake"}')
    expect(headersOf(fetch)['Content-Type']).toBe('application/json')
  })

  it('Delete_WithABody_SendsItAsJson_AndWithoutOne_SendsNone', async () => {
    const { client, fetch } = setup([new Response(null, { status: 204 }), new Response(null, { status: 204 })])

    await client.delete('/api/admin/calendars/c/holidays/h', { body: { reason: 'Captured in error' } })
    await client.delete('/api/admin/users/u/invitations/current')

    expect(fetch.mock.calls[0]?.[1]?.method).toBe('DELETE')
    expect(fetch.mock.calls[0]?.[1]?.body).toBe('{"reason":"Captured in error"}')
    expect(headersOf(fetch)['Content-Type']).toBe('application/json')
    expect(fetch.mock.calls[1]?.[1]?.body).toBeUndefined()
    expect(headersOf(fetch, 1)['Content-Type']).toBeUndefined()
  })

  it('Error_ProblemDetails_ParsedIntoTypedError', async () => {
    const { client } = setup([
      problem(400, {
        title: 'The request is not valid.',
        status: 400,
        code: 'validation.failed',
        correlationId: 'abc123',
        errors: { landingScreen: ['Not a landing screen your roles permit.'] },
      }),
    ])

    const error = await client.put('/api/me/landing-screen', { landingScreen: 'x' }).catch((caught: unknown) => caught)

    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 400,
      code: 'validation.failed',
      title: 'The request is not valid.',
      correlationId: 'abc123',
      fieldErrors: { landingScreen: ['Not a landing screen your roles permit.'] },
    })
  })

  it('Error_NotProblemDetails_GivesGenericMessageAndCorrelationHeader', async () => {
    const { client } = setup([new Response('<html>', { status: 502, headers: { 'X-Correlation-Id': 'edge-1' } })])

    const error = (await client.get('/api/me').catch((caught: unknown) => caught)) as ApiError

    expect(error.status).toBe(502)
    expect(error.code).toBe('')
    expect(error.title).toBe('Something went wrong. Try again in a moment.')
    expect(error.correlationId).toBe('edge-1')
  })

  it('Error_Unreachable_GivesStatusZeroWithTraceId', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    const { client } = setup([], { fetch })

    const error = (await client.get('/api/me').catch((caught: unknown) => caught)) as ApiError

    expect(error.status).toBe(0)
    expect(error.code).toBe('network.unreachable')
    expect(error.correlationId).toMatch(/^[0-9a-f]{32}$/)
  })

  it('Refusal_401And403_PassedToHandlerBeforeThrowing', async () => {
    const { client, onRefusal } = setup([
      problem(401, { title: 'Your session has ended. Sign in again.', code: 'session.expired' }),
      problem(403, { title: 'You do not have permission to do this.', code: 'permission.not-granted' }),
    ])

    await expect(client.get('/api/me')).rejects.toMatchObject({ code: 'session.expired' })
    await expect(client.post('/api/cases', {})).rejects.toMatchObject({ code: 'permission.not-granted' })

    expect(onRefusal).toHaveBeenNthCalledWith(1, expect.objectContaining({ code: 'session.expired' }), { method: 'GET', path: '/api/me' })
    expect(onRefusal).toHaveBeenNthCalledWith(2, expect.objectContaining({ status: 403 }), { method: 'POST', path: '/api/cases' })
  })

  it('Refusal_OtherStatuses_NotPassedToHandler', async () => {
    const { client, onRefusal } = setup([problem(404, { title: 'Not found.', code: 'case.not-found' })])

    await expect(client.get('/api/cases/1')).rejects.toBeInstanceOf(ApiError)
    expect(onRefusal).not.toHaveBeenCalled()
  })

  it('Token_NotAvailable_RequestNotSent', async () => {
    const { client, fetch } = setup([], { getAccessToken: () => Promise.reject(new Error('redirecting')) })

    await expect(client.get('/api/me')).rejects.toThrow('redirecting')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('Token_NeverLoggedOrStored', async () => {
    const log = vi.spyOn(console, 'log')
    const error = vi.spyOn(console, 'error')
    const { client } = setup([problem(401, { code: 'authentication.invalid-token', title: 'x' })])

    await client.get('/api/me').catch(() => undefined)

    expect(log).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
    expect(window.localStorage.length).toBe(0)
    expect(window.sessionStorage.length).toBe(0)
  })

  it('ProblemFrom_StringFieldError_BecomesList', () => {
    expect(problemFrom(400, { errors: { token: 'Token is required.' } }, null).fieldErrors).toEqual({ token: ['Token is required.'] })
  })

  it('PostForm_SendsTheFormWithoutAJsonContentType', async () => {
    const { client, fetch } = setup([new Response('{"id":"d1"}', { status: 201 })])
    const form = new FormData()
    form.append('documentTypeId', 'type-1')

    await expect(client.postForm('/api/cases/c1/documents', form)).resolves.toEqual({ id: 'd1' })

    expect(fetch.mock.calls[0]?.[1]?.body).toBe(form)
    expect(headersOf(fetch)['Content-Type']).toBeUndefined()
    expect(headersOf(fetch)['Authorization']).toBe('Bearer fake-access-token')
  })

  it('Traceparent_TraceIdIsHeaderPart', () => {
    const trace = newTraceparent()

    expect(trace.header.split('-')[1]).toBe(trace.traceId)
  })

  it('GetBlob_SendsTheTokenAndReturnsTheBytes', async () => {
    const { client, fetch } = setup([new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'image/png' } })])

    const blob = await client.getBlob('/api/branding/logo')

    expect(blob.size).toBe(3)
    expect(headersOf(fetch)['Authorization']).toBe('Bearer fake-access-token')
  })

  it('GetBlob_Refused_ThrowsTheProblem', async () => {
    const { client, onRefusal } = setup([problem(404, { code: 'branding.not-found', title: 'No image is set.' })])

    await expect(client.getBlob('/api/branding/logo')).rejects.toMatchObject({ status: 404, code: 'branding.not-found' })
    expect(onRefusal).not.toHaveBeenCalled()
  })

  it('Download_ReturnsTheFileAndItsSuggestedName_WithTheToken', async () => {
    const { client, fetch } = setup([
      new Response('"a","b"', { status: 200, headers: { 'Content-Type': 'text/csv', 'Content-Disposition': "attachment; filename=export.csv; filename*=UTF-8''case-task.csv" } }),
    ])

    const file = await client.download('/api/dashboards/case-task/export?format=csv')

    expect(await file.blob.text()).toBe('"a","b"')
    expect(file.fileName).toBe('case-task.csv')
    expect(headersOf(fetch)['Authorization']).toBe('Bearer fake-access-token')
  })

  it('Download_Refused_ThrowsTheProblemAndCallsOnRefusal', async () => {
    const { client, onRefusal } = setup([problem(403, { code: 'permission.not-granted', title: 'You do not have permission to do this.' })])

    await expect(client.download('/api/dashboards/executive/export')).rejects.toMatchObject({ status: 403, code: 'permission.not-granted' })
    expect(onRefusal).toHaveBeenCalledOnce()
  })

  it('DownloadPost_SendsTheJsonBodyAndKeepsTheBytesAndFileName', async () => {
    const exported = '{\n"subject_type":"Broker"}'
    const { client, fetch } = setup([new Response(exported, { status: 200, headers: { 'Content-Type': 'application/json', 'Content-Disposition': 'attachment; filename=data-subject-export-20261104T080509Z.json' } })])

    const file = await client.downloadPost('/api/admin/data-subject-export', { subjectType: 'Broker' })

    expect(await file.blob.text()).toBe(exported)
    expect(file.fileName).toBe('data-subject-export-20261104T080509Z.json')
    const call = fetch.mock.calls[0]
    expect(call?.[1]?.method).toBe('POST')
    expect(call?.[1]?.body).toBe('{"subjectType":"Broker"}')
    expect(headersOf(fetch)['Authorization']).toBe('Bearer fake-access-token')
    expect(headersOf(fetch)['Content-Type']).toBe('application/json')
  })

  it('DownloadPost_Refused_ThrowsTheProblemAndCallsOnRefusal', async () => {
    const { client, onRefusal } = setup([problem(403, { code: 'permission.not-granted', title: 'You do not have permission to do this.' })])

    await expect(client.downloadPost('/api/admin/data-subject-export', {})).rejects.toMatchObject({ status: 403, code: 'permission.not-granted' })
    expect(onRefusal).toHaveBeenCalledWith(expect.anything(), { method: 'POST', path: '/api/admin/data-subject-export' })
  })

  it('FileNameFrom_ReadsPlainAndExtendedForms', () => {
    expect(fileNameFrom('attachment; filename="plain.csv"')).toBe('plain.csv')
    expect(fileNameFrom(null)).toBeNull()
    expect(fileNameFrom('inline')).toBeNull()
  })

  it('Refusal_InlineRead_TellsTheHandlerToLeaveThe403ToTheCaller_AndTheDefaultDoesNot', async () => {
    const { client, onRefusal } = setup([problem(403, { code: 'permission.not-granted' }), problem(403, { code: 'permission.not-granted' })])

    await expect(client.get('/api/admin/sla-rules', { refusal: 'inline' })).rejects.toBeInstanceOf(ApiError)
    await expect(client.get('/api/admin/users')).rejects.toBeInstanceOf(ApiError)

    expect(onRefusal.mock.calls[0]?.[1]).toEqual({ method: 'GET', path: '/api/admin/sla-rules', refusal: 'inline' })
    expect(onRefusal.mock.calls[1]?.[1]).toEqual({ method: 'GET', path: '/api/admin/users' })
  })

  it('Get_SignalMarkedInline_PassesTheInlineRefusalToTheHandler', async () => {
    const { client, onRefusal } = setup([problem(403, { title: 'No.', code: 'access.refused' })])
    const controller = new AbortController()
    markInlineRefusal(controller.signal)

    await expect(client.get('/api/cases/1/comments', { signal: controller.signal })).rejects.toBeInstanceOf(ApiError)

    expect(onRefusal).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }), { method: 'GET', path: '/api/cases/1/comments', refusal: 'inline' })
  })

  it('Get_SignalNotMarked_LeavesTheRefusalToThePage', async () => {
    const { client, onRefusal } = setup([problem(403, { title: 'No.', code: 'access.refused' })])

    await expect(client.get('/api/cases/1', { signal: new AbortController().signal })).rejects.toBeInstanceOf(ApiError)

    expect(onRefusal).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }), { method: 'GET', path: '/api/cases/1' })
  })
})

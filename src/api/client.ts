/**
 * The one module that calls the API (frontend standard): it attaches the access token, sends a
 * W3C `traceparent` so the API's correlation identifier is known here too, parses problem details
 * (api-design.md) into {@link ApiError}, and hands refusals (401, 403) to the application, which
 * signs the user in again or shows the matching view. Components never call `fetch` directly.
 *
 * Tokens are passed to `fetch` in the Authorization header and nowhere else: not stored, not
 * logged, not put in a URL.
 */

export type FieldErrors = Record<string, string[]>

export class ApiError extends Error {
  /** HTTP status; 0 when the API could not be reached. */
  readonly status: number
  /** The stable problem code, for example `session.expired`; empty when the response had none. */
  readonly code: string
  /** The user-safe summary from the API, or a generic one. */
  readonly title: string
  readonly correlationId: string | null
  readonly fieldErrors: FieldErrors
  /** The problem details body as received, for a screen that reads one of its extensions (for example a warning to confirm). */
  readonly problem: Readonly<Record<string, unknown>>
  /**
   * True when the client has already acted on the refusal (a sign-in redirect, the signed-out or
   * not-permitted view): the caller should show nothing further.
   */
  handled: boolean

  constructor(init: { status: number; code: string; title: string; correlationId: string | null; fieldErrors?: FieldErrors; problem?: Record<string, unknown> }) {
    super(init.title)
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code
    this.title = init.title
    this.correlationId = init.correlationId
    this.fieldErrors = init.fieldErrors ?? {}
    this.problem = init.problem ?? {}
    this.handled = false
  }
}

export interface ApiRequest {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE'
  path: string
  /** How the request asked a permission refusal (403) to be treated; see `RequestOptions.refusal`. */
  refusal?: 'inline'
}

export interface ApiClientOptions {
  /** The API origin; empty for the same origin. */
  baseUrl: string
  /** Supplies the bearer token; may reject when a sign-in redirect has started. */
  getAccessToken: () => Promise<string>
  /** Called for every 401 and 403 problem before the error is thrown; may set `handled`. */
  onRefusal?: (error: ApiError, request: ApiRequest) => void | Promise<void>
  /**
   * Called for every change request (not GET) that may have changed something: it succeeded, or its outcome is unknown
   * (the API could not be reached, the request was aborted, a server error). Not called for a definite refusal (4xx).
   * Called before the caller's promise settles (ADR-0064: the lists kept in memory are read afresh after a change).
   */
  onWritten?: (request: ApiRequest) => void
  fetch?: typeof fetch
}

export interface RequestOptions {
  body?: unknown
  /** A multipart form (an upload); the browser sets the content type and its boundary. */
  form?: FormData
  /** Sends no token: the anonymous endpoints (sign-in page branding). */
  anonymous?: boolean
  signal?: AbortSignal
  /**
   * `'inline'` leaves a 403 on a read to the caller, which shows it where the read was made (a choice that is
   * disabled, a dialog with a retry). Without it a refused read replaces the page with the not-permitted view.
   * Use it only for a secondary read; a screen's primary read keeps the default.
   */
  refusal?: 'inline'
  /** Called with the HTTP status of a successful answer, for a caller that tells 200 from 201 (a replayed save, ADR-0040). */
  onStatus?: (status: number) => void
}

const inlineSignals = new WeakSet<AbortSignal>()

/**
 * Marks a request signal so that a refused read made with it is left to the panel that made it. A panel's own
 * query marks its signal once; every read it makes with that signal then shows its refusal in place.
 */
export function markInlineRefusal(signal: AbortSignal): AbortSignal {
  inlineSignals.add(signal)
  return signal
}

/** The options of a secondary read whose refusal the caller shows itself (`RequestOptions.refusal`). */
export function inlineRefusal(signal?: AbortSignal): Omit<RequestOptions, 'body'> {
  return signal === undefined ? { refusal: 'inline' } : { refusal: 'inline', signal }
}

export interface ApiClient {
  get<T>(path: string, options?: Omit<RequestOptions, 'body'>): Promise<T>
  post<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>): Promise<T>
  /** Posts a multipart form (a file upload). */
  postForm<T>(path: string, form: FormData, options?: Omit<RequestOptions, 'body' | 'form'>): Promise<T>
  put<T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>): Promise<T>
  /** A removal; `options.body`, when given, is sent as JSON (the reason for a configuration change). */
  delete<T>(path: string, options?: Omit<RequestOptions, 'form'>): Promise<T>
  /** Reads a binary response (an image the API serves to signed-in users); a refusal is thrown as for any call. */
  getBlob(path: string, options?: Omit<RequestOptions, 'body' | 'form'>): Promise<Blob>
  /** Reads a file (an export): its content and the file name the API suggests, if any. Refusals throw as for `get`. */
  download(path: string, options?: Omit<RequestOptions, 'body' | 'form'>): Promise<DownloadedFile>
  /** Posts a JSON body and reads the file the API answers with, keeping its bytes and suggested file name (a data-subject export). */
  downloadPost(path: string, body: unknown, options?: Omit<RequestOptions, 'body' | 'form'>): Promise<DownloadedFile>
}

/** A file the API returned (E11-R05 exports). */
export interface DownloadedFile {
  blob: Blob
  fileName: string | null
}

/** The file name of a `Content-Disposition` header, the RFC 5987 `filename*` form first. */
export function fileNameFrom(header: string | null): string | null {
  if (header === null) {
    return null
  }
  const extended = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (extended?.[1] !== undefined) {
    try {
      return decodeURIComponent(extended[1])
    } catch {
      return null
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain?.[1] ?? null
}

const GENERIC_TITLE = 'Something went wrong. Try again in a moment.'
const UNREACHABLE_TITLE = 'IFALink could not be reached. Check your connection and try again.'

function hex(bytes: number): string {
  const values = new Uint8Array(bytes)
  crypto.getRandomValues(values)
  return Array.from(values, (value) => value.toString(16).padStart(2, '0')).join('')
}

/** A W3C trace context header; its trace id becomes the request's correlation identifier in the API. */
export function newTraceparent(): { header: string; traceId: string } {
  const traceId = hex(16)
  return { header: `00-${traceId}-${hex(8)}-01`, traceId }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readFieldErrors(value: unknown): FieldErrors {
  const result: FieldErrors = {}
  if (!isRecord(value)) {
    return result
  }
  for (const [field, messages] of Object.entries(value)) {
    if (Array.isArray(messages)) {
      result[field] = messages.filter((message): message is string => typeof message === 'string')
    } else if (typeof messages === 'string') {
      result[field] = [messages]
    }
  }
  return result
}

/** Builds the error from a problem details body; anything else gives a generic error with the status. */
export function problemFrom(status: number, body: unknown, fallbackCorrelationId: string | null): ApiError {
  if (!isRecord(body)) {
    return new ApiError({ status, code: '', title: GENERIC_TITLE, correlationId: fallbackCorrelationId })
  }
  const code = typeof body['code'] === 'string' ? body['code'] : ''
  const title = typeof body['title'] === 'string' && body['title'].trim() !== '' ? body['title'] : GENERIC_TITLE
  const correlationId = typeof body['correlationId'] === 'string' ? body['correlationId'] : fallbackCorrelationId
  return new ApiError({ status, code, title, correlationId, fieldErrors: readFieldErrors(body['errors']), problem: body })
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (text === '') {
    return undefined
  }
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

function refusalOf(init: RequestOptions): 'inline' | undefined {
  return init.refusal ?? (init.signal !== undefined && inlineSignals.has(init.signal) ? 'inline' : undefined)
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const doFetch = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => window.fetch(input, init))

  async function send(method: ApiRequest['method'], path: string, init: RequestOptions, accept: string): Promise<{ response: Response; correlationId: string }> {
    const trace = newTraceparent()
    const headers: Record<string, string> = { Accept: accept, traceparent: trace.header }
    if (init.anonymous !== true) {
      headers['Authorization'] = `Bearer ${await options.getAccessToken()}`
    }
    if (init.body !== undefined && init.form === undefined) {
      headers['Content-Type'] = 'application/json'
    }

    let response: Response
    try {
      response = await doFetch(`${options.baseUrl}${path}`, {
        method,
        headers,
        credentials: 'omit',
        ...(init.form !== undefined ? { body: init.form } : init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
        ...(init.signal === undefined ? {} : { signal: init.signal }),
      })
    } catch {
      throw new ApiError({ status: 0, code: 'network.unreachable', title: UNREACHABLE_TITLE, correlationId: trace.traceId })
    }

    return { response, correlationId: response.headers.get('X-Correlation-Id') ?? trace.traceId }
  }

  /** Reports a change request that succeeded or whose outcome is unknown; `status` is null when no answer arrived. */
  function written(method: ApiRequest['method'], path: string, status: number | null): void {
    if (method !== 'GET' && options.onWritten !== undefined && (status === null || status < 400 || status >= 500)) {
      options.onWritten({ method, path })
    }
  }

  /** Sends the request, reporting a change request that got no answer before its error is thrown. */
  async function sendChange(method: ApiRequest['method'], path: string, init: RequestOptions, accept: string): Promise<{ response: Response; correlationId: string }> {
    let sent: { response: Response; correlationId: string }
    try {
      sent = await send(method, path, init, accept)
    } catch (caught) {
      written(method, path, null)
      throw caught
    }
    written(method, path, sent.response.status)
    return sent
  }

  async function refuse(method: ApiRequest['method'], path: string, response: Response, correlationId: string, refusal?: 'inline'): Promise<never> {
    const error = problemFrom(response.status, await readBody(response), correlationId)
    if ((response.status === 401 || response.status === 403) && options.onRefusal !== undefined) {
      await options.onRefusal(error, { method, path, ...(refusal === undefined ? {} : { refusal }) })
    }
    throw error
  }

  async function request<T>(method: ApiRequest['method'], path: string, init: RequestOptions = {}): Promise<T> {
    const { response, correlationId } = await sendChange(method, path, init, 'application/json')
    if (response.ok) {
      init.onStatus?.(response.status)
      return (await readBody(response)) as T
    }
    return refuse(method, path, response, correlationId, refusalOf(init))
  }

  async function download(method: 'GET' | 'POST', path: string, init: RequestOptions = {}): Promise<DownloadedFile> {
    const { response, correlationId } = await sendChange(method, path, init, '*/*')
    if (response.ok) {
      return { blob: await response.blob(), fileName: fileNameFrom(response.headers.get('Content-Disposition')) }
    }
    return refuse(method, path, response, correlationId, refusalOf(init))
  }

  return {
    getBlob: async (path, init) => (await download('GET', path, init)).blob,
    get: (path, init) => request('GET', path, init),
    post: (path, body, init) => request('POST', path, { ...init, body }),
    postForm: (path, form, init) => request('POST', path, { ...init, form }),
    put: (path, body, init) => request('PUT', path, { ...init, body }),
    delete: (path, init) => request('DELETE', path, init),
    download: (path, init) => download('GET', path, init),
    downloadPost: (path, body, init) => download('POST', path, { ...init, body }),
  }
}

let current: ApiClient | null = null

export function setApiClient(client: ApiClient | null): void {
  current = client
}

/** The application's API client; set once at start-up (and by tests). */
export function useApi(): ApiClient {
  if (current === null) {
    throw new Error('The API client is not configured.')
  }
  return current
}

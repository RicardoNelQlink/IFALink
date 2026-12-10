import { vi, type Mock } from 'vitest'
import { ApiError, setApiClient, type ApiClient, type FieldErrors, type RequestOptions } from '../api/client'

/** An API refusal as the client throws it, for tests that mock the API. */
export function problem(status: number, code: string, title: string, fieldErrors: FieldErrors = {}): ApiError {
  return new ApiError({ status, code, title, correlationId: 'corr-0001', fieldErrors })
}

type Handler = (path: string, body?: unknown) => unknown

export interface FakeApi {
  get: Mock<(path: string) => Promise<unknown>>
  post: Mock<(path: string, body?: unknown, options?: RequestOptions) => Promise<unknown>>
  postForm: Mock<(path: string, form: FormData) => Promise<unknown>>
  put: Mock<(path: string, body?: unknown) => Promise<unknown>>
  delete: Mock<(path: string, options?: { body?: unknown }) => Promise<unknown>>
  getBlob: Mock<(path: string) => Promise<unknown>>
  download: Mock<(path: string) => Promise<unknown>>
  downloadPost: Mock<(path: string, body?: unknown) => Promise<unknown>>
}

/**
 * Installs an API client whose every method answers through `handler`: a returned value resolves,
 * a thrown {@link ApiError} (or a returned rejected promise) rejects. Calls are recorded per method.
 */
export function installFakeApi(handler: Handler): FakeApi {
  const respond = (path: string, body?: unknown): Promise<unknown> => {
    try {
      return Promise.resolve(handler(path, body))
    } catch (caught) {
      return Promise.reject(caught instanceof Error ? caught : new Error('rejected'))
    }
  }
  const fake: FakeApi = {
    get: vi.fn((path: string) => respond(path)),
    post: vi.fn((path: string, body?: unknown) => respond(path, body)),
    postForm: vi.fn((path: string, form: FormData) => respond(path, form)),
    put: vi.fn((path: string, body?: unknown) => respond(path, body)),
    delete: vi.fn((path: string, options?: { body?: unknown }) => respond(path, options?.body)),
    getBlob: vi.fn((path: string) => respond(path)),
    download: vi.fn((path: string) => respond(path)),
    downloadPost: vi.fn((path: string, body?: unknown) => respond(path, body)),
  }
  setApiClient(fake as unknown as ApiClient)
  return fake
}

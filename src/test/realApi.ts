import { vi, type Mock } from 'vitest'
import type { Router } from 'vue-router'
import { createApiClient, setApiClient } from '../api/client'
import { createSessionActions } from '../session/signOut'
import { fakeAuth } from './session'
import type { useSessionStore } from '../stores/session'

/** What the fake network answers: a status and a JSON body. A bare value answers 200. */
export interface NetworkAnswer {
  status: number
  body?: unknown
}

export type Respond = (path: string, method: string, body: unknown) => unknown

/** A permission refusal as the API sends it. */
export function networkRefusal(title = 'Not permitted.'): NetworkAnswer {
  return { status: 403, body: { title, code: 'permission.not-granted' } }
}

function isAnswer(value: unknown): value is NetworkAnswer {
  return typeof value === 'object' && value !== null && 'status' in value && typeof value.status === 'number'
}

/**
 * Installs the real API client, with the real refusal handler of the session, and fakes only the network
 * (`fetch`), so a refused read behaves as it does in the browser: the handler runs before the caller's `catch`.
 */
export function installRealApi(router: Router, session: ReturnType<typeof useSessionStore>, respond: Respond): Mock<typeof globalThis.fetch> {
  const fetch = vi.fn<typeof globalThis.fetch>((input, init) => {
    const path = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const answer = respond(path, init?.method ?? 'GET', typeof init?.body === 'string' ? JSON.parse(init.body) : undefined)
    const { status, body } = isAnswer(answer) ? answer : { status: 200, body: answer }
    return Promise.resolve(new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  })
  const actions = createSessionActions({
    auth: fakeAuth(),
    router,
    session,
    announceSignOut: vi.fn(),
    currentPath: () => router.currentRoute.value.fullPath,
  })
  setApiClient(
    createApiClient({
      baseUrl: '',
      getAccessToken: () => Promise.resolve('fake-access-token'),
      onRefusal: (error, request) => actions.onRefusal(error, request),
      fetch,
    }),
  )
  return fetch
}

/** The JSON body of the first request the client sent with the method, or undefined when it sent none. */
export function sentJson(fetch: Mock<typeof globalThis.fetch>, method: string): unknown {
  const body = fetch.mock.calls.find(([, init]) => init?.method === method)?.[1]?.body
  return typeof body === 'string' ? JSON.parse(body) : undefined
}

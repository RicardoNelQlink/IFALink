import { vi, type Mock } from 'vitest'
import { createApiClient, setApiClient, type ApiClientOptions } from '../api/client'
import { useListCacheStore } from '../stores/listCache'
import type { MeView } from '../stores/session'
import type { NetworkAnswer } from './realApi'
import { sampleMe } from './session'

/** The Super User's identifier, the same in every tenant they view (ADR-0037). */
export const SUPER_USER_ID = '00000000-0000-4000-8000-0000000000e1'

/** Obviously fake tenants, for data that must never cross from one to the other. */
export const TENANT_ALPHA_ID = '00000000-0000-4000-8000-0000000000a1'
export const TENANT_BETA_ID = '00000000-0000-4000-8000-0000000000b1'

/** The profile of a Super User viewing the tenant: only the selection tells one tenant from another. */
export function viewingTenant(tenantId: string): MeView {
  return sampleMe({
    userId: SUPER_USER_ID,
    roles: [],
    permissions: ['content.view'],
    isCrossTenant: true,
    crossTenant: { selectionId: `selection-${tenantId}`, tenantId, tenantCode: 'EXAMPLE', tenantName: 'Example Brokers', expiresAt: '2099-01-01T09:00:00Z' },
  })
}

/** A promise settled by the test, for an answer that arrives when the test says so. */
export interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
  reject: (reason: Error) => void
}

export function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => undefined
  let reject: (reason: Error) => void = () => undefined
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve
    reject = onReject
  })
  return { promise, resolve, reject }
}

/**
 * Installs the real API client as the application does, telling the list cache of every write that succeeded, and
 * fakes only the network (`fetch`).
 */
export function installCachedApi(
  respond: (method: string, path: string) => NetworkAnswer | Promise<NetworkAnswer>,
  onRefusal?: ApiClientOptions['onRefusal'],
): Mock<typeof globalThis.fetch> {
  const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
    const path = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const { status, body } = await respond(init?.method ?? 'GET', path)
    return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  })
  setApiClient(
    createApiClient({
      baseUrl: '',
      getAccessToken: () => Promise.resolve('fake-access-token'),
      onWritten: (request) => {
        useListCacheStore().onWritten(request)
      },
      ...(onRefusal === undefined ? {} : { onRefusal }),
      fetch,
    }),
  )
  return fetch
}

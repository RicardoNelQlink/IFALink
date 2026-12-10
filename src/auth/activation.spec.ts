import { describe, expect, it, vi } from 'vitest'
import {
  ACTIVATION_KEY,
  captureActivationToken,
  clearPendingActivation,
  readPendingActivation,
  writePendingActivation,
} from './activation'

const TOKEN = 'test-activation-token-0001'

function fakeHistory() {
  const replaceState = vi.fn()
  return { history: { state: null, replaceState } as unknown as History, replaceState }
}

function fakeLocation(pathname: string, hash: string): Location {
  return { pathname, hash, search: '' } as Location
}

describe('activation link', () => {
  it('Capture_TokenInFragment_StoresItAndRemovesFragmentFromAddress', () => {
    const { history, replaceState } = fakeHistory()

    const taken = captureActivationToken(fakeLocation('/activate', `#token=${TOKEN}`), history, window.sessionStorage)

    expect(taken).toBe(true)
    expect(replaceState).toHaveBeenCalledWith(null, '', '/activate')
    expect(readPendingActivation()).toEqual({ token: TOKEN, confirmed: false })
    expect(window.localStorage.length).toBe(0)
  })

  it('Capture_OtherPage_LeavesFragmentAlone', () => {
    const { history, replaceState } = fakeHistory()

    expect(captureActivationToken(fakeLocation('/cases', `#token=${TOKEN}`), history, window.sessionStorage)).toBe(false)
    expect(replaceState).not.toHaveBeenCalled()
  })

  it('Capture_MalformedToken_IsIgnoredButStillRemovedFromAddress', () => {
    const { history, replaceState } = fakeHistory()

    expect(captureActivationToken(fakeLocation('/activate', '#token=<script>'), history, window.sessionStorage)).toBe(false)
    expect(replaceState).toHaveBeenCalled()
    expect(readPendingActivation()).toBeNull()
  })

  it('Pending_WriteReadClear_RoundTrips', () => {
    writePendingActivation({ token: TOKEN, confirmed: true })

    expect(readPendingActivation()).toEqual({ token: TOKEN, confirmed: true })
    clearPendingActivation()
    expect(window.sessionStorage.getItem(ACTIVATION_KEY)).toBeNull()
  })
})

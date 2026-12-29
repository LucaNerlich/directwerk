import {afterEach, describe, expect, it, vi} from 'vitest'

import {AUTH_REQUIRED, AUTH_TRANSIENT} from '../src/constants'
import {parseTokenResponse} from '../src/validation/token'
import {createAuthSession} from '../src/auth/session'
import {createSessionTokenStore} from '../src/auth/tokenStore'

function memoryStore() {
    return createSessionTokenStore({
        accessTokenKey: 'test_access',
        accessTokenExpiresAtKey: 'test_expires',
    })
}

function deferred<T>() {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((res) => {
        resolve = res
    })
    return {promise, resolve}
}

function sessionFor(store: ReturnType<typeof memoryStore>, timeoutMs?: number) {
    return createAuthSession({
        store,
        refreshPath: '/api/auth/refresh',
        parseTokens: parseTokenResponse,
        timeoutMs,
    })
}

describe('createAuthSession', () => {
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it('shares one in-flight refresh between concurrent callers', async () => {
        const store = memoryStore()
        let refreshCalls = 0
        const gate = deferred<Response>()

        const session = sessionFor(store)

        vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
            refreshCalls++
            return gate.promise as Promise<Response>
        })

        const first = session.refreshAccessToken()
        const second = session.refreshAccessToken()
        gate.resolve(Response.json({access_token: 'token-1', token_type: 'Bearer', expires_in: 900}))

        const [a, b] = await Promise.all([first, second])
        expect(refreshCalls).toBe(1)
        expect(a).toBe('token-1')
        expect(b).toBe('token-1')
        expect(store.getAccessToken()).toBe('token-1')
    })

    it('discards an in-flight refresh when the session generation advances', async () => {
        const store = memoryStore()
        const gate = deferred<Response>()

        const session = sessionFor(store)

        vi.spyOn(globalThis, 'fetch').mockImplementation(() => gate.promise as Promise<Response>)

        store.setTokens({access_token: 'old'})
        const pending = session.refreshAccessToken()
        // A new identity logs in while the previous refresh is still in flight.
        session.invalidatePendingRefresh()
        store.setTokens({access_token: 'new'})

        gate.resolve(Response.json({access_token: 'stale-write', token_type: 'Bearer'}))

        await expect(pending).rejects.toThrow(AUTH_TRANSIENT)
        // The stale refresh must not overwrite (or clear) the fresh session state.
        expect(store.getAccessToken()).toBe('new')
    })

    it('does not clear the store when a cleared session had an in-flight refresh', async () => {
        const store = memoryStore()
        const gate = deferred<Response>()

        const session = sessionFor(store)

        vi.spyOn(globalThis, 'fetch').mockImplementation(() => gate.promise as Promise<Response>)

        store.setTokens({access_token: 'old'})
        const pending = session.refreshAccessToken()
        session.clearTokens()

        gate.resolve(Response.json({access_token: 'stale-write', token_type: 'Bearer'}))

        await expect(pending).rejects.toThrow(AUTH_TRANSIENT)
        expect(store.getAccessToken()).toBe(null)
    })

    it('times out a refresh whose body stalls after the headers', async () => {
        const store = memoryStore()
        store.setTokens({access_token: 'keep-me'})

        const session = sessionFor(store, 10)

        vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
            const body = new ReadableStream({
                start(controller) {
                    init?.signal?.addEventListener('abort', () => {
                        const error = new Error('aborted')
                        error.name = 'AbortError'
                        controller.error(error)
                    })
                },
            })
            return new Response(body, {status: 200, headers: {'Content-Type': 'application/json'}})
        })

        await expect(session.refreshAccessToken()).rejects.toThrow(AUTH_TRANSIENT)
        expect(store.getAccessToken()).toBe('keep-me')
    })

    it('treats abort timeouts as transient and keeps tokens', async () => {
        const store = memoryStore()
        store.setTokens({access_token: 'keep-me'})

        const session = sessionFor(store, 10)

        vi.spyOn(globalThis, 'fetch').mockImplementation(
            (_input, init) =>
                new Promise<Response>((_resolve, reject) => {
                    init?.signal?.addEventListener('abort', () => {
                        const error = new Error('aborted')
                        error.name = 'AbortError'
                        reject(error)
                    })
                }),
        )

        await expect(session.refreshAccessToken()).rejects.toThrow(AUTH_TRANSIENT)
        expect(store.getAccessToken()).toBe('keep-me')
    })

    it('clears tokens only on definitive auth failures', async () => {
        const store = memoryStore()
        store.setTokens({access_token: 'dying'})

        const session = sessionFor(store)

        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
            Response.json({error: 'invalid_grant'}, {status: 401}),
        )

        await expect(session.refreshAccessToken()).rejects.toThrow(AUTH_REQUIRED)
        expect(store.getAccessToken()).toBe(null)
        expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('retries once so a refresh-token rotation in another tab survives', async () => {
        const store = memoryStore()
        store.setTokens({access_token: 'old'})

        const session = sessionFor(store)

        vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(Response.json({error: 'invalid_grant'}, {status: 400}))
            .mockResolvedValueOnce(Response.json({access_token: 'rotated', token_type: 'Bearer'}))

        await expect(session.refreshAccessToken()).resolves.toBe('rotated')
        expect(store.getAccessToken()).toBe('rotated')
    })
})

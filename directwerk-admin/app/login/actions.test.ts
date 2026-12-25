import {beforeEach, describe, expect, it, vi} from 'vitest'

vi.mock('server-only', () => ({}))

const cookiesStore = new Map<string, string>()
vi.mock('next/headers', () => ({
    cookies: async () => ({
        get: (name: string) =>
            cookiesStore.has(name)
                ? {name, value: cookiesStore.get(name)}
                : undefined,
        delete: (name: string) => {
            cookiesStore.delete(name)
        },
        set: (name: string, value: string) => {
            cookiesStore.set(name, value)
        },
    }),
}))

const revokeTenantRefreshToken = vi.hoisted(() => vi.fn())
const storeSealedRefreshCookie = vi.hoisted(() => vi.fn())
const sealRefreshToken = vi.hoisted(() => vi.fn())

vi.mock('@/lib/server/api', () => ({
    PLATFORM_REFRESH_COOKIE: 'dw_admin_refresh',
    TENANT_REFRESH_COOKIE: 'dw_admin_tenant_refresh',
    TENANT_HOST_COOKIE: 'dw_admin_tenant_host',
    createConfiguredPlatformTokenRequest: () => ({
        url: 'https://upstream.example/oauth2/token',
        init: {method: 'POST'},
    }),
    revokeTenantRefreshToken,
}))

vi.mock('@/lib/server/platform', () => ({
    storeSealedRefreshCookie,
}))

vi.mock('@directwerk/api/auth/cookies', () => ({
    sealRefreshToken,
}))

vi.mock('@directwerk/api/validation/token', () => ({
    parseTokenResponse: () => ({access_token: 'at-1', token_type: 'Bearer'}),
}))

vi.mock('@directwerk/api/server', () => ({
    safeUpstreamResponse: async (response: Response) => response,
}))

const fetchMock = vi.fn()

import {loginAction} from './actions'
import {signTenantHostBinding} from '@/lib/server/tenantHostBinding'

function formData(email = 'admin@example.com', password = 'secret'): FormData {
    const data = new FormData()
    data.set('email', email)
    data.set('password', password)
    return data
}

function successfulSeal() {
    sealRefreshToken.mockResolvedValue({
        ok: true,
        status: 200,
        headers: {
            get: () => 'dw_admin_refresh=rt-2; Path=/; HttpOnly',
        },
        json: async () => ({access_token: 'at-1', token_type: 'Bearer'}),
    })
}

describe('loginAction identity-switch cleanup', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        cookiesStore.clear()
        cookiesStore.set('dw_admin_tenant_refresh', 'tenant-rt')
        cookiesStore.set('dw_admin_tenant_host', signTenantHostBinding('tenant.example'))
        vi.stubGlobal('fetch', fetchMock)
        fetchMock.mockResolvedValue(new Response('{}', {status: 200}))
        successfulSeal()
        storeSealedRefreshCookie.mockResolvedValue(undefined)
        revokeTenantRefreshToken.mockResolvedValue(
            new Response(null, {status: 200})
        )
    })

    it('revokes the previous tenant token and clears both cookies on success', async () => {
        const state = await loginAction(
            {error: null, tokens: null},
            formData()
        )

        expect(state.error).toBeNull()
        expect(state.tokens).toEqual({
            access_token: 'at-1',
            token_type: 'Bearer',
        })
        expect(revokeTenantRefreshToken).toHaveBeenCalledWith(
            'tenant-rt',
            'tenant.example'
        )
        expect(cookiesStore.has('dw_admin_tenant_refresh')).toBe(false)
        expect(cookiesStore.has('dw_admin_tenant_host')).toBe(false)
    })

    it('still clears both cookies when the upstream revoke rejects', async () => {
        revokeTenantRefreshToken.mockRejectedValue(new Error('network down'))

        const state = await loginAction(
            {error: null, tokens: null},
            formData()
        )

        expect(state.error).toBeNull()
        expect(revokeTenantRefreshToken).toHaveBeenCalledWith(
            'tenant-rt',
            'tenant.example'
        )
        expect(cookiesStore.has('dw_admin_tenant_refresh')).toBe(false)
        expect(cookiesStore.has('dw_admin_tenant_host')).toBe(false)
    })

    it('clears both cookies without revoking when the host binding cookie is missing', async () => {
        cookiesStore.delete('dw_admin_tenant_host')

        const state = await loginAction(
            {error: null, tokens: null},
            formData()
        )

        expect(state.error).toBeNull()
        expect(revokeTenantRefreshToken).not.toHaveBeenCalled()
        expect(cookiesStore.has('dw_admin_tenant_refresh')).toBe(false)
        expect(cookiesStore.has('dw_admin_tenant_host')).toBe(false)
    })

    it('does not revoke or clear tenant cookies when the login fails', async () => {
        sealRefreshToken.mockResolvedValue({
            ok: false,
            status: 400,
            headers: {get: () => null},
            json: async () => ({}),
        })

        const state = await loginAction(
            {error: null, tokens: null},
            formData()
        )

        expect(state.tokens).toBeNull()
        expect(state.error).toBe('Login failed. Check your credentials.')
        expect(revokeTenantRefreshToken).not.toHaveBeenCalled()
        expect(cookiesStore.get('dw_admin_tenant_refresh')).toBe('tenant-rt')
        expect(cookiesStore.get('dw_admin_tenant_host')).toBe(
            signTenantHostBinding('tenant.example')
        )
    })
})

describe('loginAction upstream error statuses', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        cookiesStore.clear()
        vi.stubGlobal('fetch', fetchMock)
        storeSealedRefreshCookie.mockResolvedValue(undefined)
    })

    function failedSeal(status: number) {
        sealRefreshToken.mockResolvedValue({
            ok: false,
            status,
            headers: {get: () => null},
            json: async () => ({}),
        })
    }

    it.each([
        [400, 'Login failed. Check your credentials.'],
        [401, 'Login is unavailable. Try again later.'],
        [429, 'Too many login attempts. Try again later.'],
        [500, 'Login is unavailable. Try again later.'],
        [502, 'Login is unavailable. Try again later.'],
        [503, 'Login is unavailable. Try again later.'],
    ])('maps upstream %i to a distinct message', async (status, expected) => {
        failedSeal(status)

        const state = await loginAction(
            {error: null, tokens: null},
            formData()
        )

        expect(state.error).toBe(expected)
        expect(state.tokens).toBeNull()
    })

    it('reports unavailable when the upstream fetch fails at the network level', async () => {
        fetchMock.mockRejectedValue(new TypeError('fetch failed'))

        const state = await loginAction(
            {error: null, tokens: null},
            formData()
        )

        expect(state.error).toBe('Login is unavailable. Try again later.')
        expect(state.tokens).toBeNull()
    })
})

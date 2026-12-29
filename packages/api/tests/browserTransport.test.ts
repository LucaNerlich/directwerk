import {afterEach, describe, expect, it, vi} from 'vitest'

import {createBrowserTransport} from '../src/client/createBrowserTransport'

type TransportConfig = Parameters<typeof createBrowserTransport>[0]

function transportFor(overrides: Partial<TransportConfig> = {}) {
    return createBrowserTransport({
        policy: {
            authFailureMode: 'preserve-transient',
            finalUnauthorized: 'localized-error',
            invalidResponseMessage: 'invalid',
            catalog: {fallback: () => 'failed'},
        },
        session: {
            getValidAccessToken: async () => 'token',
            refreshAccessToken: async () => 'token',
        },
        clearTokens: () => {},
        resolveTenantHost: () => 'studio.example.com',
        ...overrides,
    })
}

function stubFetch(body: unknown, onHeaders: (headers: Record<string, string>) => void) {
    vi.stubGlobal('fetch', vi.fn(async (_path: string, init?: RequestInit) => {
        onHeaders(init?.headers as Record<string, string>)
        return Response.json(body)
    }))
}

describe('createBrowserTransport tenant headers', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('passes explicit tenantHost through authenticated proxy requests', async () => {
        stubFetch({data: {id: 1}}, (headers) => expect(headers['X-Tenant-Host']).toBe('tenant.example.com'))

        const transport = transportFor({resolveTenantHost: () => '', includeProxyRequest: true})

        await transport.proxyRequest!(
            '/api/proxy/me',
            'tenant.example.com',
            {method: 'GET'},
            (value) => value as {data: {id: number}},
            'invalid me',
        )
    })

    it('passes explicit tenantHost through unauthenticated postJson calls', async () => {
        stubFetch({access_token: 'abc', expires_in: 900}, (headers) => expect(headers['X-Tenant-Host']).toBe('tenant.example.com'))

        const transport = transportFor()

        await transport.postJson('/api/auth/login', 'tenant.example.com', {
            email: 'a@example.com',
            password: 'passwordpassword',
        })
    })

    /**
     * #428 removed the (always-redundant) tenantHost argument from ~100 studio API wrappers and
     * their call sites, so every one of those requests now relies on this fallback for tenant
     * scoping. Pin it: an omitted/empty host must still send X-Tenant-Host, taken from
     * resolveTenantHost (which reads the workspace cookie). Without this, a regression in the
     * fallback would silently send a tenant-scoped request with no tenant binding at all.
     */
    it('falls back to resolveTenantHost when no explicit tenantHost is passed', async () => {
        let seen: Record<string, string> = {}
        stubFetch({data: {id: 1}}, (headers) => {
            seen = headers
        })

        const transport = transportFor({includeProxyRequest: true})

        await transport.proxyRequest!(
            '/api/proxy/me',
            '',
            {method: 'GET'},
            (value) => value as {data: {id: number}},
            'invalid me',
        )

        expect(seen['X-Tenant-Host']).toBe('studio.example.com')
    })
})

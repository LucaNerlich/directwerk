import {describe, expect, it, vi} from 'vitest'

import {verifyTenantHostBinding} from '@/lib/server/tenantHostBinding'
import {POST} from './route'

vi.mock('server-only', () => ({}))

const requestTenantToken = vi.fn()
vi.mock('@/lib/server/api', () => ({
    TENANT_HOST_COOKIE: 'dw_admin_tenant_host',
    TENANT_REFRESH_COOKIE: 'dw_admin_tenant_refresh',
    requestTenantToken: (...args: unknown[]) => requestTenantToken(...args),
}))
vi.mock('@/lib/server/platform', () => ({
    resolvePlatformAuthorization: async () => ({ok: true}),
}))
vi.mock('@/lib/server/tenantHost', () => ({
    requireTenantHost: () => 'acme.test',
}))

function loginRequest(): Request {
    return new Request('http://localhost/api/auth/tenant-login', {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            'x-tenant-host': 'acme.test',
        },
        body: JSON.stringify({
            email: 'admin@example.com',
            password: 'ChangeMe-Dev-Seed!',
        }),
    })
}

describe('tenant login route (#1417)', () => {
    it('does not rebind the host cookie on a failed login', async () => {
        requestTenantToken.mockResolvedValue(
            Response.json({error: 'invalid'}, {status: 401}),
        )

        const response = await POST(loginRequest())

        expect(response.status).toBe(401)
        expect(response.headers.getSetCookie().join('\n')).not.toContain(
            'dw_admin_tenant_host=',
        )
    })

    it('does not append the host cookie when no refresh cookie was issued', async () => {
        requestTenantToken.mockResolvedValue(
            Response.json({access_token: 'access'}, {status: 200}),
        )

        const response = await POST(loginRequest())

        expect(response.status).toBe(200)
        expect(response.headers.getSetCookie().join('\n')).not.toContain(
            'dw_admin_tenant_host=',
        )
    })

    it('binds the host cookie when the refresh cookie is issued', async () => {
        requestTenantToken.mockResolvedValue(
            Response.json(
                {access_token: 'access', refresh_token: 'refresh'},
                {status: 200},
            ),
        )

        const response = await POST(loginRequest())
        const setCookie = response.headers.getSetCookie().join('\n')

        expect(response.status).toBe(200)
        expect(setCookie).toContain('dw_admin_tenant_refresh=')
        const hostCookie = response.headers
            .getSetCookie()
            .find((cookie) => cookie.startsWith('dw_admin_tenant_host='))
        expect(hostCookie).toBeDefined()
        const value = hostCookie!
            .slice('dw_admin_tenant_host='.length)
            .split(';')[0]
        expect(verifyTenantHostBinding(decodeURIComponent(value))).toBe('acme.test')
    })
})

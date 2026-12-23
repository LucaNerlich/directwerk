import {describe, expect, it, vi} from 'vitest'

import {POST} from './route'
import {signTenantHostBinding} from '@/lib/server/tenantHostBinding'

vi.mock('server-only', () => ({}))

const requestTenantRefresh = vi.fn()
vi.mock('@/lib/server/api', () => ({
    TENANT_HOST_COOKIE: 'dw_admin_tenant_host',
    TENANT_REFRESH_COOKIE: 'dw_admin_tenant_refresh',
    requestTenantRefresh: (...args: unknown[]) => requestTenantRefresh(...args),
}))
vi.mock('@/lib/server/platform', () => ({
    resolvePlatformAuthorization: async () => ({ok: true}),
}))
vi.mock('@/lib/server/tenantHost', () => ({
    requireTenantHost: () => 'other-tenant.example',
}))

function refreshRequest(cookie: string, tenantHost = 'other-tenant.example'): Request {
    return new Request('http://localhost/api/auth/tenant-refresh', {
        method: 'POST',
        headers: {
            cookie,
            'x-tenant-host': tenantHost,
        },
    })
}

describe('tenant refresh route replay-scope binding (#1550)', () => {
    it('rejects a refresh when the host binding cookie is omitted', async () => {
        requestTenantRefresh.mockResolvedValue(
            Response.json({access_token: 'access'}, {status: 200}),
        )

        const response = await POST(
            refreshRequest(
                'dw_admin_refresh=platform-rt; dw_admin_tenant_refresh=stolen-tenant-rt',
            ),
        )

        expect(response.status).toBe(401)
        expect(await response.json()).toEqual({
            error: 'Tenant session does not match this host.',
        })
        expect(requestTenantRefresh).not.toHaveBeenCalled()
    })

    it('rejects a refresh bound to a different host', async () => {
        requestTenantRefresh.mockResolvedValue(
            Response.json({access_token: 'access'}, {status: 200}),
        )

        const response = await POST(
            refreshRequest(
                `dw_admin_tenant_refresh=tenant-rt; dw_admin_tenant_host=${signTenantHostBinding('acme.test')}`,
            ),
        )

        expect(response.status).toBe(401)
        expect(requestTenantRefresh).not.toHaveBeenCalled()
    })

    it('rejects a forged binding cookie matching the requested host', async () => {
        requestTenantRefresh.mockResolvedValue(
            Response.json({access_token: 'access'}, {status: 200}),
        )

        const response = await POST(
            refreshRequest(
                'dw_admin_tenant_refresh=stolen-tenant-rt; dw_admin_tenant_host=other-tenant.example',
            ),
        )

        expect(response.status).toBe(401)
        expect(await response.json()).toEqual({
            error: 'Tenant session does not match this host.',
        })
        expect(requestTenantRefresh).not.toHaveBeenCalled()
    })

    it('refreshes when the signed binding cookie matches the requested host', async () => {
        requestTenantRefresh.mockResolvedValue(
            Response.json({access_token: 'access'}, {status: 200}),
        )

        const response = await POST(
            refreshRequest(
                `dw_admin_tenant_refresh=tenant-rt; dw_admin_tenant_host=${signTenantHostBinding('other-tenant.example')}`,
            ),
        )

        expect(response.status).toBe(200)
        expect(requestTenantRefresh).toHaveBeenCalledWith('tenant-rt', 'other-tenant.example')
    })
})

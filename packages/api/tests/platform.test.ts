import {describe, expect, it, vi} from 'vitest'

import {buildSafePlatformQueryString} from '../src/server/platform'
import {
    createAdminTenantProxyRouteHandler,
    createPlatformProxyRouteHandler,
} from '../src/proxy/platformRouteHandler'

describe('buildSafePlatformQueryString', () => {
    it.each([
        // tenant search term (issue #551)
        [{q: 'alpha show'}, '?q=alpha+show'],
        [{recentAuditLimit: '8'}, '?recentAuditLimit=8'],
        [{page: '0', size: '50'}, '?page=0&size=50'],
        [
            {page: '0', size: '20', tenantId: '42', action: 'TENANT_CREATED', actorEmail: 'admin@example.com', actorUserId: '7'},
            '?page=0&size=20&tenantId=42&action=TENANT_CREATED&actorEmail=admin%40example.com&actorUserId=7',
        ],
        [{userIds: '12,13,14'}, '?userIds=12%2C13%2C14'],
    ])('allows %o', (params, expected) => {
        expect(buildSafePlatformQueryString(new URLSearchParams(params))).toBe(expected)
    })

    it.each<Record<string, string>>([
        ...['0', '12,', '12,,13', 'a', '-1', '12 13'].map((userIds) => ({userIds})),
        {recentAuditLimit: '8', evil: '1'},
        {recentAuditLimit: '0'},
        {recentAuditLimit: '51'},
    ])('rejects %o', (params) => {
        expect(() => buildSafePlatformQueryString(new URLSearchParams(params))).toThrow(
            'Invalid platform API query.',
        )
    })
})

describe.each([
    ['createPlatformProxyRouteHandler', createPlatformProxyRouteHandler, 'http://local/api/proxy/tenants', 'tenants', {}],
    [
        'createAdminTenantProxyRouteHandler',
        createAdminTenantProxyRouteHandler,
        'http://local/api/tenant-proxy/media',
        'media',
        {'x-tenant-host': 'tenant.example'},
    ],
] as const)('%s body policy', (_name, create, url, segment, baseHeaders) => {
    it.each([
        // Attacker spoof: claims a tiny body to bypass header checks.
        ['oversized bodies even when Content-Length lies', JSON.stringify({data: 'x'.repeat(1024)}), {'content-type': 'application/json', 'content-length': '2'}, 413],
        ['non-JSON content types', '{"a":1}', {'content-type': 'text/plain'}, 415],
        ['malformed JSON', '{"a":', {'content-type': 'application/json'}, 400],
    ] as const)('rejects %s', async (_label, body, headers, status) => {
        const fetchUpstream = vi.fn(async () => Response.json({ok: true}))
        const response = await create({fetchUpstream, jsonBodyLimit: 16}).POST(
            new Request(url, {
                method: 'POST',
                headers: {authorization: 'Bearer token123', ...baseHeaders, ...headers},
                body,
            }),
            {params: Promise.resolve({path: [segment]})},
        )
        expect(response.status).toBe(status)
        expect(fetchUpstream).not.toHaveBeenCalled()
    })
})

describe('bodyless DELETE', () => {
    it('platform proxy allows bodyless DELETE without a Content-Type', async () => {
        const seen: Array<{url: string; body: string}> = []
        const response = await createPlatformProxyRouteHandler({jsonBodyLimit: 16, fetchUpstream: async (_segments, request) => {
            seen.push({url: request.url, body: await request.text()})
            return Response.json({ok: true})
        }}).DELETE(
            new Request('http://local/api/proxy/tenants/7', {
                method: 'DELETE',
                headers: {authorization: 'Bearer token123'},
            }),
            {params: Promise.resolve({path: ['tenants', '7']})},
        )
        expect(response.status).toBe(200)
        expect(seen).toHaveLength(1)
        expect(seen[0]?.body).toBe('')
    })

    it('admin tenant proxy allows bodyless DELETE without a Content-Type', async () => {
        const seen: Array<{pathWithQuery: string; tenantHost: string; body?: string}> = []
        const response = await createAdminTenantProxyRouteHandler({jsonBodyLimit: 16, fetchUpstream: async (pathWithQuery, tenantHost, _method, _auth, body) => {
            seen.push({pathWithQuery, tenantHost, body})
            return Response.json({ok: true})
        }}).DELETE(
            new Request('http://local/api/tenant-proxy/media/7', {
                method: 'DELETE',
                headers: {
                    authorization: 'Bearer token123',
                    'x-tenant-host': 'tenant.example',
                },
            }),
            {params: Promise.resolve({path: ['media', '7']})},
        )
        expect(response.status).toBe(200)
        expect(seen).toEqual([
            {pathWithQuery: '/api/v1/media/7', tenantHost: 'tenant.example', body: undefined},
        ])
    })
})

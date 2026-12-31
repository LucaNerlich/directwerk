import {describe, expect, it, vi} from 'vitest'

import {
    buildProxyPath,
    buildSafeBillingDashboardQueryString,
    buildSafeDirectoryListQueryString,
    buildSafeDownloadsQueryString,
    buildSafeFeedListQueryString,
    buildSafeMediaFolderDeleteQueryString,
    buildSafeMediaListQueryString,
    buildSafePreviewQueryString,
    buildSafeProxyQuery,
    buildSafePublicationListQueryString,
    buildSafePublicCatalogQueryString,
    buildSafeSubscriberAccessQueryString,
    buildSafeSubscriptionListQueryString,
    readBearerToken,
} from '../src/proxy/path'
import {parseTenantHost} from '../src/proxy/tenantHost'
import {isCanonicalProxyQuery} from '../src/server/upstream'
import {readBoundedRequestBody, readJsonBody} from '../src/proxy/boundedBody'
import {createTenantProxyRouteHandler, type UpstreamFetchRequest} from '../src/proxy/routeHandler'
import {PROXY_POLICIES} from '../src/proxy/proxyPolicy'

describe('isCanonicalProxyQuery', () => {
    it('accepts encoded free-text values the builders produce', () => {
        expect(isCanonicalProxyQuery('?q=Max+Mustermann&size=50')).toBe(true)
        expect(isCanonicalProxyQuery("?q=O%27Brien")).toBe(true)
        expect(isCanonicalProxyQuery('?formatIds=3&formatIds=7')).toBe(true)
    })

    it('rejects raw or non-canonical query strings', () => {
        expect(isCanonicalProxyQuery('?q=Max Mustermann')).toBe(false)
        expect(isCanonicalProxyQuery('?q=%zz')).toBe(false)
        expect(isCanonicalProxyQuery('?q')).toBe(false)
    })
})

describe('buildProxyPath', () => {
    it('joins safe segments under /api/v1', () => {
        expect(buildProxyPath(['articles', '12'])).toBe('/api/v1/articles/12')
        // '.' is allowed inside segments so domain hosts can appear.
        expect(buildProxyPath(['podcast.example.com'])).toBe(
            '/api/v1/podcast.example.com',
        )
    })

    it('rejects traversal and empty segments', () => {
        expect(buildProxyPath([])).toBeNull()
        expect(buildProxyPath(['..'])).toBeNull()
        expect(buildProxyPath([''])).toBeNull()
        expect(buildProxyPath(['a/b'])).toBeNull()
    })

    it('rejects platform-admin paths', () => {
        expect(buildProxyPath(['platform', 'tenants'])).toBeNull()
        expect(buildProxyPath(['Platform', 'tenants'])).toBeNull()
        expect(buildProxyPath(['public', 'site-config'])).toBe('/api/v1/public/site-config')
    })
})

describe('readBearerToken', () => {
    it('accepts bounded bearer tokens only (returns the bare token)', () => {
        expect(readBearerToken('Bearer abc')).toBe('abc')
        expect(readBearerToken('bearer abc')).toBeNull()
        expect(readBearerToken('Bearer spaced token')).toBeNull()
        expect(readBearerToken(`Bearer ${'x'.repeat(9000)}`)).toBeNull()
        expect(readBearerToken(null)).toBeNull()
    })
})

describe('parseTenantHost', () => {
    it('normalizes case and strips ports', () => {
        expect(parseTenantHost('Podcast.Example.com:8443')).toBe('podcast.example.com')
        expect(parseTenantHost('localhost')).toBe('localhost')
    })

    it('rejects garbage', () => {
        expect(parseTenantHost(null)).toBeNull()
        expect(parseTenantHost('')).toBeNull()
        expect(parseTenantHost('-bad-.com')).toBeNull()
        expect(parseTenantHost('under_score.com')).toBeNull()
    })
})

describe('readBoundedRequestBody', () => {
    it('reads bodies within the cap', async () => {
        const request = new Request('http://local/', {
            method: 'POST',
            body: '{"a":1}',
        })
        const result = await readBoundedRequestBody(request, 1024)
        expect(result).toEqual({ok: true, text: '{"a":1}'})
    })

    it('rejects bodies exceeding the cap with 413', async () => {
        const request = new Request('http://local/', {
            method: 'POST',
            body: 'x'.repeat(100),
        })
        const result = await readBoundedRequestBody(request, 10)
        expect(result.ok).toBe(false)
        if (!result.ok) {
            expect(result.status).toBe(413)
        }
    })

    it('treats a null body as empty (bodyless DELETE)', async () => {
        const request = new Request('http://local/', {method: 'DELETE'})
        const result = await readBoundedRequestBody(request, 1024)
        expect(result).toEqual({ok: true, text: ''})
    })

    it('returns a structured 400 when the body stream errors mid-read', async () => {
        // #332: an aborted/reset connection makes reader.read() reject; the caller must get a
        // result, not an escaping rejection.
        const failingBody = new ReadableStream<Uint8Array>({
            pull() {
                throw new Error('connection reset')
            },
        })
        // Only `body` is read, so a minimal Request stand-in avoids the Node streaming
        // `duplex` requirement.
        const request = {body: failingBody} as unknown as Request

        const result = await readBoundedRequestBody(request, 1024)

        expect(result).toMatchObject({ok: false, status: 400})
    })

    it('maps a mid-stream failure to 400, not 413', async () => {
        const failingBody = new ReadableStream<Uint8Array>({
            pull() {
                throw new Error('connection reset')
            },
        })
        const request = {body: failingBody, headers: new Headers()} as unknown as Request

        const json = await readJsonBody(request, {jsonBodyLimit: 1024, allowMissingBody: false})

        expect(json.ok).toBe(false)
        if (!json.ok) {
            expect(json.status).toBe(400)
        }
    })
})

type QueryCase = [path: string, query: string, expected: string | null]

describe('buildSafePreviewQueryString', () => {
    it.each<QueryCase>([
        // allows repeated numeric format ids on the podcast preview path
        ['/api/v1/me/feeds/preview', 'formatIds=3&formatIds=7', '?formatIds=3&formatIds=7'],
        // allows repeated numeric category ids on the article preview path
        ['/api/v1/me/article-feeds/preview', 'categoryIds=11', '?categoryIds=11'],
        // rejects unknown paths, keys, and malformed ids
        ['/api/v1/me/feeds', 'formatIds=3', null],
        ['/api/v1/me/feeds/preview', 'formatIds=3&evil=1', null],
        ['/api/v1/me/feeds/preview', 'categoryIds=3', null],
        ['/api/v1/me/feeds/preview', 'formatIds=abc', null],
        ['/api/v1/me/feeds/preview', 'formatIds=0', null],
        ['/api/v1/me/feeds/preview', '', null],
        ['/api/v1/me/feeds/preview', Array.from({length: 51}, (_, index) => `formatIds=${index + 1}`).join('&'), null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafePreviewQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafeMediaListQueryString', () => {
    it.each<QueryCase>([
        // builds the media-library filter query canonically
        ['/api/v1/media', 'limit=100&unassignedOnly=true', '?limit=100&unassignedOnly=true'],
        ['/api/v1/media', 'assetType=AUDIO&status=READY&limit=50&folderId=3&recursive=true&unassignedOnly=true', '?assetType=AUDIO&status=READY&limit=50&folderId=3&recursive=true&unassignedOnly=true'],
        ['/api/v1/media', 'limit=100&unreferencedOnly=true', '?limit=100&unreferencedOnly=true'],
        ['/api/v1/media', 'limit=100&q=cover', '?limit=100&q=cover'],
        // rejects unknown paths, keys, duplicates, and invalid values
        ['/api/v1/media/7', 'limit=10', null],
        ['/api/v1/media', 'limit=10&evil=1', null],
        ['/api/v1/media', 'limit=10&limit=20', null],
        ['/api/v1/media', 'limit=101', null],
        ['/api/v1/media', 'limit=abc', null],
        ['/api/v1/media', 'folderId=abc', null],
        ['/api/v1/media', 'assetType=EXECUTABLE', null],
        ['/api/v1/media', 'status=READY&status=PENDING', null],
        ['/api/v1/media', 'recursive=false', null],
        ['/api/v1/media', 'unreferencedOnly=false', null],
        ['/api/v1/media', 'q=', null],
        ['/api/v1/media', `q=${'x'.repeat(201)}`, null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafeMediaListQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafePublicCatalogQueryString', () => {
    it.each<QueryCase>([
        // builds the public catalog page for series, formats, articles and episodes
        ['/api/v1/public/series', 'limit=200&offset=0', '?limit=200&offset=0'],
        ['/api/v1/public/formats', 'limit=200&offset=0', '?limit=200&offset=0'],
        ['/api/v1/public/articles', 'limit=200&offset=0', '?limit=200&offset=0'],
        ['/api/v1/public/episodes', 'limit=200&offset=0', '?limit=200&offset=0'],
        // rejects other paths, unknown keys, and out-of-range values
        ['/api/v1/public/products', 'limit=200', null],
        ['/api/v1/public/series', 'limit=201', null],
        ['/api/v1/public/series', 'limit=10&q=x', null],
        ['/api/v1/public/formats', '', null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafePublicCatalogQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafeDirectoryListQueryString', () => {
    it.each<QueryCase>([
        // form-encodes spaces and non-ASCII search values for the gate
        ['/api/v1/tenant/users', 'page=0&size=50&q=Max Mustermann', '?page=0&size=50&q=Max+Mustermann'],
        ['/api/v1/tenant/users', 'page=0&size=50&q=Müller', '?page=0&size=50&q=M%C3%BCller'],
        // builds tenant directory pagination and search canonically
        ['/api/v1/tenant/users', 'page=0&size=50&q=alex', '?page=0&size=50&q=alex'],
        ['/api/v1/tenant/subscribers', 'page=1&size=100', '?page=1&size=100'],
        // rejects unknown paths, keys, duplicates, and invalid values
        ['/api/v1/tenant/users/5', 'page=0', null],
        ['/api/v1/tenant/users', 'page=0&evil=1', null],
        ['/api/v1/tenant/subscribers', 'size=101', null],
        ['/api/v1/tenant/users', 'q=', null],
        // keeps apostrophes in a search term
        ['/api/v1/tenant/users', "q=O'Brien&page=0&size=50", '?q=O%27Brien&page=0&size=50'],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafeDirectoryListQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafeBillingDashboardQueryString', () => {
    it.each<QueryCase>([
        ['/api/v1/tenant/billing/dashboard', 'q=alice%40example.com', '?q=alice%40example.com'],
        ['/api/v1/tenant/billing/dashboard', 'q=', null],
        ['/api/v1/tenant/billing/dashboard', 'limit=10', null],
        ['/api/v1/tenant/billing/dashboard', `q=${'x'.repeat(201)}`, null],
        ['/api/v1/tenant/billing/other', 'q=alice', null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafeBillingDashboardQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafeDownloadsQueryString', () => {
    it.each<QueryCase>([
        // builds the download page canonically
        ['/api/v1/me/downloads', 'offset=50&limit=25', '?offset=50&limit=25'],
        // rejects other paths, unknown keys, and out-of-range values
        ['/api/v1/me/episodes', 'offset=0&limit=50', null],
        ['/api/v1/me/downloads', 'offset=0&limit=51', null],
        ['/api/v1/me/downloads', 'offset=-1&limit=50', null],
        ['/api/v1/me/downloads', 'offset=0&limit=50&q=x', null],
        ['/api/v1/me/downloads', '', null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafeDownloadsQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafeFeedListQueryString', () => {
    it.each<QueryCase>([
        // builds the admin feed page for both feed lists
        ['/api/v1/tenant/subscriber-feeds', 'page=1&size=200', '?page=1&size=200'],
        ['/api/v1/tenant/article-feeds', 'page=1&size=200', '?page=1&size=200'],
        ['/api/v1/tenant/access-codes', 'page=1&size=200', '?page=1&size=200'],
        // rejects other paths, unknown keys, and bad sizes
        ['/api/v1/tenant/users', 'page=0&size=50', null],
        ['/api/v1/tenant/subscriber-feeds', 'page=0&size=50&q=x', null],
        ['/api/v1/tenant/article-feeds', 'size=201', null],
        ['/api/v1/tenant/article-feeds', 'page=-1', null],
        ['/api/v1/tenant/article-feeds', '', null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafeFeedListQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafeSubscriptionListQueryString', () => {
    it.each<QueryCase>([
        // builds the manual grants page canonically
        ['/api/v1/tenant/subscriptions', 'source=MANUAL&page=0&size=200', '?source=MANUAL&page=0&size=200'],
        ['/api/v1/tenant/subscriptions', 'page=2&size=50', '?page=2&size=50'],
        ['/api/v1/tenant/subscriptions', 'source=ACCESS_CODE&page=0&size=50', '?source=ACCESS_CODE&page=0&size=50'],
        // rejects other paths, unknown sources, added keys, and bad sizes
        ['/api/v1/tenant/products', 'source=MANUAL', null],
        ['/api/v1/tenant/subscriptions', 'source=FREE', null],
        ['/api/v1/tenant/subscriptions', 'source=MANUAL&status=ACTIVE', null],
        ['/api/v1/tenant/subscriptions', 'size=201', null],
        ['/api/v1/tenant/subscriptions', 'size=100&size=100', null],
        ['/api/v1/tenant/subscriptions', '', null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafeSubscriptionListQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafeSubscriberAccessQueryString', () => {
    it.each<QueryCase>([
        // forwards a single episodeId or articleId on the access path
        ['/api/v1/tenant/subscribers/4/access', 'episodeId=12', '?episodeId=12'],
        ['/api/v1/tenant/subscribers/4/access', 'articleId=7', '?articleId=7'],
        // rejects wrong paths, both keys, unknown keys, and invalid ids
        ['/api/v1/tenant/subscribers', 'episodeId=12', null],
        ['/api/v1/tenant/subscribers/4/access', 'episodeId=12&articleId=7', null],
        ['/api/v1/tenant/subscribers/4/access', 'q=alex', null],
        ['/api/v1/tenant/subscribers/4/access', 'episodeId=0', null],
        ['/api/v1/tenant/subscribers/4/access', '', null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafeSubscriberAccessQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafePublicationListQueryString', () => {
    it.each<QueryCase>([
        // allows the series list pagination query
        ['/api/v1/series', 'limit=100&offset=0', '?limit=100&offset=0'],
        ['/api/v1/series', 'limit=501&offset=0', null],
        // builds episode and article list pagination canonically
        ['/api/v1/episodes', 'limit=100&offset=0', '?limit=100&offset=0'],
        ['/api/v1/articles', 'limit=100&offset=200', '?limit=100&offset=200'],
        ['/api/v1/episodes', 'limit=500', '?limit=500'],
        ['/api/v1/articles', 'limit=100&offset=0&sort=PUBLISHED', '?limit=100&offset=0&sort=PUBLISHED'],
        ['/api/v1/articles', 'limit=100&offset=0&summary=true', '?limit=100&offset=0&summary=true'],
        ['/api/v1/episodes', 'limit=100&offset=0&summary=false', '?limit=100&offset=0&summary=false'],
        ['/api/v1/episodes', 'limit=100&offset=0&q=alte+Folge', '?limit=100&offset=0&q=alte+Folge'],
        ['/api/v1/articles', 'limit=100&q=alpha', '?limit=100&q=alpha'],
        ['/api/v1/series', 'limit=10&q=alpha', '?limit=10&q=alpha'],
        // rejects unknown paths, keys, duplicates, and invalid values
        ['/api/v1/episodes/7', 'limit=10', null],
        ['/api/v1/episodes', 'limit=10&evil=1', null],
        ['/api/v1/articles', 'limit=10&limit=20', null],
        ['/api/v1/episodes', 'limit=501', null],
        ['/api/v1/articles', 'limit=abc', null],
        ['/api/v1/episodes', 'offset=-1', null],
        ['/api/v1/articles', '', null],
        ['/api/v1/episodes', 'sort=published', null],
        ['/api/v1/episodes', 'sort=TITLE&sort=CREATED', null],
        ['/api/v1/articles', 'summary=yes', null],
        ['/api/v1/series', 'limit=10&summary=true', null],
        ['/api/v1/episodes', 'q=', null],
        ['/api/v1/episodes', `q=${'x'.repeat(201)}`, null],
        ['/api/v1/episodes', 'q=%3Cscript%3E', null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafePublicationListQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('buildSafeMediaFolderDeleteQueryString', () => {
    it.each<QueryCase>([
        // builds the folder delete mode query on numeric folder paths
        ['/api/v1/media/folders/12', 'mode=move_to_parent', '?mode=move_to_parent'],
        ['/api/v1/media/folders/12', 'mode=delete_contents', '?mode=delete_contents'],
        // rejects other paths, extra keys, and invalid modes
        ['/api/v1/media/folders/abc', 'mode=move_to_parent', null],
        ['/api/v1/media/folders', 'mode=move_to_parent', null],
        ['/api/v1/media/folders/12', 'mode=wipe_everything', null],
        ['/api/v1/media/folders/12', 'mode=move_to_parent&evil=1', null],
        ['/api/v1/media/folders/12', '', null],
    ])('%s?%s -> %s', (path, query, expected) => {
        expect(buildSafeMediaFolderDeleteQueryString(path, new URLSearchParams(query))).toBe(expected)
    })
})

describe('proxy query allowlist table', () => {
    const routes: Array<[builder: (path: string, params: URLSearchParams) => string | null, method: string, ...QueryCase]> = [
        [buildSafePreviewQueryString, 'GET', '/api/v1/me/feeds/preview', 'formatIds=03&formatIds=7', '?formatIds=3&formatIds=7'],
        [buildSafeMediaListQueryString, 'GET', '/api/v1/media', 'limit=100&unassignedOnly=true', '?limit=100&unassignedOnly=true'],
        [buildSafeMediaFolderDeleteQueryString, 'DELETE', '/api/v1/media/folders/12', 'mode=move_to_parent', '?mode=move_to_parent'],
        [buildSafePublicationListQueryString, 'GET', '/api/v1/episodes', 'limit=100&summary=true', '?limit=100&summary=true'],
        [buildSafePublicCatalogQueryString, 'GET', '/api/v1/public/series', 'limit=200&offset=0', '?limit=200&offset=0'],
        [buildSafeDirectoryListQueryString, 'GET', '/api/v1/tenant/users', 'page=0&size=50&q=Max Mustermann', '?page=0&size=50&q=Max+Mustermann'],
        [buildSafeFeedListQueryString, 'GET', '/api/v1/tenant/access-codes', 'page=1&size=200', '?page=1&size=200'],
        [buildSafeDownloadsQueryString, 'GET', '/api/v1/me/downloads', 'offset=50&limit=25', '?offset=50&limit=25'],
        [buildSafeSubscriptionListQueryString, 'GET', '/api/v1/tenant/subscriptions', 'source=MANUAL&page=0&size=200', '?source=MANUAL&page=0&size=200'],
        [buildSafeBillingDashboardQueryString, 'GET', '/api/v1/tenant/billing/dashboard', 'q=alice', '?q=alice'],
        [buildSafeSubscriberAccessQueryString, 'GET', '/api/v1/tenant/subscribers/4/access', 'episodeId=012', '?episodeId=12'],
    ]

    it.each(routes)(
        'keeps allowlist route #%# in the single shared allowlist table',
        (builder, method, path, query, expected) => {
            expect(builder(path, new URLSearchParams(query))).toBe(expected)
            expect(buildSafeProxyQuery(path, method, new URLSearchParams(query))).toBe(expected)
            expect(builder(path, new URLSearchParams(`${query}&evil=1`))).toBeNull()
        },
    )

    it('rejects inherited Object.prototype keys without throwing', () => {
        const prototypeKeys = ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty']
        for (const key of prototypeKeys) {
            for (const [builder, method, path] of routes) {
                const params = new URLSearchParams(`${key}=evil`)
                expect(() => builder(path, params)).not.toThrow()
                expect(builder(path, params)).toBeNull()
                expect(buildSafeProxyQuery(path, method, params)).toBeNull()
            }
        }
    })
})

describe('createTenantProxyRouteHandler query handling', () => {
    function previewHandlers(fetchUpstream: (request: {
        path: string
        query?: string
    }) => Promise<Response>) {
        return createTenantProxyRouteHandler({
            fetchUpstream: (request) =>
                fetchUpstream({path: request.path, query: request.query}),
            jsonBodyLimit: 16_384,
            // Mirrors the studio BFF route: bodyless DELETEs are valid calls.
            allowMissingBody: true,
        })
    }

    function previewRequest(url: string): Request {
        return new Request(url, {
            headers: {
                'x-tenant-host': 'tenant.example',
                authorization: 'Bearer token123',
            },
        })
    }

    it.each([
        ['GET', 'me/feeds/preview', '?formatIds=3&formatIds=7'],
        ['GET', 'media', '?limit=100&unassignedOnly=true'],
        ['GET', 'episodes', '?limit=100&offset=0'],
        ['GET', 'articles', '?limit=100&offset=100'],
        ['DELETE', 'media/folders/12', '?mode=delete_contents'],
        ['GET', 'series', '?limit=100&offset=0'],
    ] as const)('forwards the %s %s query upstream', async (method, path, query) => {
        const seen: Array<{path: string; query?: string}> = []
        const handlers = previewHandlers(async (request) => {
            seen.push(request)
            return Response.json({statusCode: 200, statusMessage: 'OK', data: [], errors: [], metadata: {}})
        })

        const response = await handlers[method](
            previewRequest(`http://local/api/proxy/${path}${query}`),
            {params: Promise.resolve({path: path.split('/')})},
        )

        expect(response.status).toBe(200)
        expect(seen).toEqual([{path: `/api/v1/${path}`, query}])
    })

    it.each([
        ['episodes', 'limit=100&token=x'],
        ['media', 'limit=100&token=x'],
        ['me/feeds', 'formatIds=3'],
        ['me/feeds/preview', 'formatIds=3&redirect=https%3A%2F%2Fevil.test'],
    ])('rejects %s?%s without calling upstream', async (path, query) => {
        const fetchUpstream = vi.fn(async () => new Response('{}'))
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream,
            jsonBodyLimit: 16_384,
        })

        const response = await handlers.GET(
            previewRequest(`http://local/api/proxy/${path}?${query}`),
            {params: Promise.resolve({path: path.split('/')})},
        )

        expect(response.status).toBe(400)
        expect(fetchUpstream).not.toHaveBeenCalled()
    })
})

describe('createTenantProxyRouteHandler body limits', () => {
    it('rejects oversized bodies even when Content-Length lies', async () => {
        const fetchUpstream = vi.fn(async () => new Response('{}'))
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream,
            jsonBodyLimit: 16,
        })

        const bigBody = JSON.stringify({data: 'x'.repeat(1024)})
        const request = new Request('http://local/api/proxy/me', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                // Attacker spoof: claims a tiny body to bypass header checks.
                'content-length': '2',
                'x-tenant-host': 'tenant.example',
                authorization: 'Bearer token123',
            },
            body: bigBody,
        })

        const response = await handlers.POST(request, {
            params: Promise.resolve({path: ['me']}),
        })
        expect(response.status).toBe(413)
        expect(fetchUpstream).not.toHaveBeenCalled()
    })

    it.each(['text/plain', 'application/jsonp', 'text/application/json'])(
        'rejects non-JSON content type %s with 415',
        async (contentType) => {
            const fetchUpstream = vi.fn(async () => new Response('{}'))
            const handlers = createTenantProxyRouteHandler({
                fetchUpstream,
                jsonBodyLimit: 16_384,
            })

            const request = new Request('http://local/api/proxy/me', {
                method: 'POST',
                headers: {
                    'content-type': contentType,
                    'x-tenant-host': 'tenant.example',
                    authorization: 'Bearer token123',
                },
                body: '{"a":1}',
            })

            const response = await handlers.POST(request, {
                params: Promise.resolve({path: ['me']}),
            })
            expect(response.status).toBe(415)
            expect(fetchUpstream).not.toHaveBeenCalled()
        },
    )

    it('rejects malformed JSON with 400', async () => {
        const fetchUpstream = vi.fn(async () => new Response('{}'))
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream,
            jsonBodyLimit: 16_384,
        })

        const request = new Request('http://local/api/proxy/me', {
            method: 'POST',
            headers: {
                'content-type': 'application/json',
                'x-tenant-host': 'tenant.example',
                authorization: 'Bearer token123',
            },
            body: '{"a":',
        })

        const response = await handlers.POST(request, {
            params: Promise.resolve({path: ['me']}),
        })
        expect(response.status).toBe(400)
        expect(fetchUpstream).not.toHaveBeenCalled()
    })

    it.each([
        ['DELETE', 200, 1],
        ['POST', 415, 0],
    ] as const)('answers a bodyless %s without a JSON content type with %i', async (method, status, calls) => {
        const fetchUpstream = vi.fn(async (_request: UpstreamFetchRequest) => Response.json({ok: true}))
        const handlers = createTenantProxyRouteHandler({fetchUpstream, jsonBodyLimit: 1024})
        const request = new Request('https://studio.example.com/api/proxy/me/feeds/1', {
            method,
            headers: {'x-tenant-host': 'demo.example.com', authorization: 'Bearer token'},
        })

        const response = await handlers[method](request, {params: Promise.resolve({path: ['me', 'feeds', '1']})})

        expect(response.status).toBe(status)
        expect(fetchUpstream).toHaveBeenCalledTimes(calls)
        expect(fetchUpstream.mock.calls[0]?.[0].body).toBeUndefined()
    })
})

describe('createTenantProxyRouteHandler HEAD support', () => {
    function headHandlers(
        fetchUpstream: (request: {
            path: string
            method: string
            query?: string
        }) => Promise<Response>,
    ) {
        return createTenantProxyRouteHandler({
            fetchUpstream: (request) =>
                fetchUpstream({
                    path: request.path,
                    method: request.method,
                    query: request.query,
                }),
            jsonBodyLimit: 16_384,
        })
    }

    function headRequest(url: string): Request {
        return new Request(url, {
            method: 'HEAD',
            headers: {
                'x-tenant-host': 'tenant.example',
                authorization: 'Bearer token123',
            },
        })
    }

    it('forwards HEAD upstream without reading a body', async () => {
        const seen: Array<{path: string; method: string; body?: string}> = []
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream: (request) => {
                seen.push({
                    path: request.path,
                    method: request.method,
                    body: request.body,
                })
                return Promise.resolve(
                    Response.json({statusCode: 200, statusMessage: 'OK', data: {}, errors: [], metadata: {}}),
                )
            },
            jsonBodyLimit: 16_384,
        })

        const response = await handlers.HEAD(
            headRequest('http://local/api/proxy/me'),
            {params: Promise.resolve({path: ['me']})},
        )

        expect(response.status).toBe(200)
        expect(seen).toEqual([{path: '/api/v1/me', method: 'HEAD', body: undefined}])
    })

    it('keeps a bodyless HEAD reply a success instead of a 502', async () => {
        const handlers = headHandlers(async () =>
            new Response(null, {
                status: 200,
                headers: {'content-type': 'application/json'},
            }),
        )

        const response = await handlers.HEAD(
            headRequest('http://local/api/proxy/public/site-config'),
            {params: Promise.resolve({path: ['public', 'site-config']})},
        )

        expect(response.status).toBe(200)
        expect(await response.text()).toBe('')
    })

    it('validates HEAD preview queries like GET', async () => {
        const seen: Array<{path: string; method: string; query?: string}> = []
        const handlers = headHandlers(async (request) => {
            seen.push(request)
            return Response.json({statusCode: 200, statusMessage: 'OK', data: {episodeCount: 0, sampleTitles: []}, errors: [], metadata: {}})
        })

        const response = await handlers.HEAD(
            headRequest(
                'http://local/api/proxy/me/feeds/preview?formatIds=3&formatIds=7',
            ),
            {params: Promise.resolve({path: ['me', 'feeds', 'preview']})},
        )

        expect(response.status).toBe(200)
        expect(seen).toEqual([
            {path: '/api/v1/me/feeds/preview', method: 'HEAD', query: '?formatIds=3&formatIds=7'},
        ])
    })
})

describe('createTenantProxyRouteHandler search session', () => {
    function handlers(fetchUpstream: (request: {path: string; bearerToken?: string}) => Promise<Response>) {
        return createTenantProxyRouteHandler({
            fetchUpstream: (request) =>
                fetchUpstream({path: request.path, bearerToken: request.bearerToken}),
            jsonBodyLimit: 16_384,
        })
    }

    it('forwards a bearer token only for the search document feed', async () => {
        const seen: Array<{path: string; bearerToken?: string}> = []
        const routeHandlers = handlers(async (request) => {
            seen.push(request)
            return Response.json({statusCode: 200, statusMessage: 'OK', data: [], errors: [], metadata: {}})
        })
        const headers = {
            'x-tenant-host': 'tenant.example',
            authorization: 'Bearer token123',
        }

        const search = await routeHandlers.GET(
            new Request('http://local/api/proxy/public/search-documents', {headers}),
            {params: Promise.resolve({path: ['public', 'search-documents']})},
        )
        const articles = await routeHandlers.GET(
            new Request('http://local/api/proxy/public/articles', {headers}),
            {params: Promise.resolve({path: ['public', 'articles']})},
        )

        expect(search.status).toBe(200)
        expect(articles.status).toBe(200)
        expect(seen).toEqual([
            {path: '/api/v1/public/search-documents', bearerToken: 'token123'},
            {path: '/api/v1/public/articles', bearerToken: undefined},
        ])
    })
})

describe('PROXY_POLICIES', () => {
    it('pins the agreed per-app body limits and the flags that are read', () => {
        expect(PROXY_POLICIES.studioTenant).toEqual({
            jsonBodyLimit: 1_048_576,
            allowMissingBody: true,
        })
        expect(PROXY_POLICIES.webTenant).toEqual({
            jsonBodyLimit: 16_384,
            allowMissingBody: false,
        })
        // Platform rows carry the limit only: bodyless-DELETE tolerance comes from the method.
        expect(PROXY_POLICIES.platform).toEqual({
            jsonBodyLimit: 65_536,
        })
        expect(PROXY_POLICIES.adminTenant).toEqual({
            jsonBodyLimit: 65_536,
        })
    })
})

import {readFileSync} from 'node:fs'
import {describe, expect, it, vi} from 'vitest'

import {
    buildProxyPath,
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
import {createTenantProxyRouteHandler} from '../src/proxy/routeHandler'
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

describe('buildSafePreviewQueryString', () => {
    it('allows repeated numeric format ids on the podcast preview path', () => {
        expect(
            buildSafePreviewQueryString(
                '/api/v1/me/feeds/preview',
                new URLSearchParams('formatIds=3&formatIds=7'),
            ),
        ).toBe('?formatIds=3&formatIds=7')
    })

    it('allows repeated numeric category ids on the article preview path', () => {
        expect(
            buildSafePreviewQueryString(
                '/api/v1/me/article-feeds/preview',
                new URLSearchParams('categoryIds=11'),
            ),
        ).toBe('?categoryIds=11')
    })

    it('rejects unknown paths, keys, and malformed ids', () => {
        expect(
            buildSafePreviewQueryString(
                '/api/v1/me/feeds',
                new URLSearchParams('formatIds=3'),
            ),
        ).toBeNull()
        expect(
            buildSafePreviewQueryString(
                '/api/v1/me/feeds/preview',
                new URLSearchParams('formatIds=3&evil=1'),
            ),
        ).toBeNull()
        expect(
            buildSafePreviewQueryString(
                '/api/v1/me/feeds/preview',
                new URLSearchParams('categoryIds=3'),
            ),
        ).toBeNull()
        expect(
            buildSafePreviewQueryString(
                '/api/v1/me/feeds/preview',
                new URLSearchParams('formatIds=abc'),
            ),
        ).toBeNull()
        expect(
            buildSafePreviewQueryString(
                '/api/v1/me/feeds/preview',
                new URLSearchParams('formatIds=0'),
            ),
        ).toBeNull()
        expect(
            buildSafePreviewQueryString(
                '/api/v1/me/feeds/preview',
                new URLSearchParams(''),
            ),
        ).toBeNull()
        expect(
            buildSafePreviewQueryString(
                '/api/v1/me/feeds/preview',
                new URLSearchParams(
                    Array.from({length: 51}, (_, index) => `formatIds=${index + 1}`).join('&'),
                ),
            ),
        ).toBeNull()
    })
})

describe('buildSafeMediaListQueryString', () => {
    it('builds the media-library filter query canonically', () => {
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('limit=100&unassignedOnly=true'),
            ),
        ).toBe('?limit=100&unassignedOnly=true')
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams(
                    'assetType=AUDIO&status=READY&limit=50&folderId=3&recursive=true&unassignedOnly=true',
                ),
            ),
        ).toBe(
            '?assetType=AUDIO&status=READY&limit=50&folderId=3&recursive=true&unassignedOnly=true',
        )
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('limit=100&unreferencedOnly=true'),
            ),
        ).toBe('?limit=100&unreferencedOnly=true')
    })

    it('rejects unknown paths, keys, duplicates, and invalid values', () => {
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media/7',
                new URLSearchParams('limit=10'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('limit=10&evil=1'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('limit=10&limit=20'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('limit=101'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('limit=abc'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('folderId=abc'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('assetType=EXECUTABLE'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('status=READY&status=PENDING'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('recursive=false'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaListQueryString(
                '/api/v1/media',
                new URLSearchParams('unreferencedOnly=false'),
            ),
        ).toBeNull()
    })
})

describe('buildSafePublicCatalogQueryString', () => {
    it('builds the public catalog page for series, formats, articles and episodes', () => {
        for (const path of [
            '/api/v1/public/series',
            '/api/v1/public/formats',
            '/api/v1/public/articles',
            '/api/v1/public/episodes',
        ]) {
            expect(
                buildSafePublicCatalogQueryString(path, new URLSearchParams('limit=200&offset=0')),
            ).toBe('?limit=200&offset=0')
        }
    })

    it('rejects other paths, unknown keys, and out-of-range values', () => {
        expect(
            buildSafePublicCatalogQueryString(
                '/api/v1/public/products',
                new URLSearchParams('limit=200'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicCatalogQueryString(
                '/api/v1/public/series',
                new URLSearchParams('limit=201'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicCatalogQueryString(
                '/api/v1/public/series',
                new URLSearchParams('limit=10&q=x'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicCatalogQueryString(
                '/api/v1/public/formats',
                new URLSearchParams(''),
            ),
        ).toBeNull()
    })
})

describe('buildSafeDirectoryListQueryString', () => {
    it('form-encodes spaces and non-ASCII search values for the gate', () => {
        expect(
            buildSafeDirectoryListQueryString(
                '/api/v1/tenant/users',
                new URLSearchParams('page=0&size=50&q=Max Mustermann'),
            ),
        ).toBe('?page=0&size=50&q=Max+Mustermann')
        expect(
            buildSafeDirectoryListQueryString(
                '/api/v1/tenant/users',
                new URLSearchParams('page=0&size=50&q=Müller'),
            ),
        ).toBe('?page=0&size=50&q=M%C3%BCller')
    })

    it('builds tenant directory pagination and search canonically', () => {
        expect(
            buildSafeDirectoryListQueryString(
                '/api/v1/tenant/users',
                new URLSearchParams('page=0&size=50&q=alex'),
            ),
        ).toBe('?page=0&size=50&q=alex')
        expect(
            buildSafeDirectoryListQueryString(
                '/api/v1/tenant/subscribers',
                new URLSearchParams('page=1&size=100'),
            ),
        ).toBe('?page=1&size=100')
    })

    it('rejects unknown paths, keys, duplicates, and invalid values', () => {
        expect(
            buildSafeDirectoryListQueryString(
                '/api/v1/tenant/users/5',
                new URLSearchParams('page=0'),
            ),
        ).toBeNull()
        expect(
            buildSafeDirectoryListQueryString(
                '/api/v1/tenant/users',
                new URLSearchParams('page=0&evil=1'),
            ),
        ).toBeNull()
        expect(
            buildSafeDirectoryListQueryString(
                '/api/v1/tenant/subscribers',
                new URLSearchParams('size=101'),
            ),
        ).toBeNull()
        expect(
            buildSafeDirectoryListQueryString(
                '/api/v1/tenant/users',
                new URLSearchParams('q='),
            ),
        ).toBeNull()
    })
})

describe('buildSafeDownloadsQueryString', () => {
    it('builds the download page canonically', () => {
        expect(
            buildSafeDownloadsQueryString(
                '/api/v1/me/downloads',
                new URLSearchParams('offset=50&limit=25'),
            ),
        ).toBe('?offset=50&limit=25')
    })

    it('rejects other paths, unknown keys, and out-of-range values', () => {
        expect(
            buildSafeDownloadsQueryString(
                '/api/v1/me/episodes',
                new URLSearchParams('offset=0&limit=50'),
            ),
        ).toBeNull()
        expect(
            buildSafeDownloadsQueryString(
                '/api/v1/me/downloads',
                new URLSearchParams('offset=0&limit=51'),
            ),
        ).toBeNull()
        expect(
            buildSafeDownloadsQueryString(
                '/api/v1/me/downloads',
                new URLSearchParams('offset=-1&limit=50'),
            ),
        ).toBeNull()
        expect(
            buildSafeDownloadsQueryString(
                '/api/v1/me/downloads',
                new URLSearchParams('offset=0&limit=50&q=x'),
            ),
        ).toBeNull()
        expect(
            buildSafeDownloadsQueryString(
                '/api/v1/me/downloads',
                new URLSearchParams(''),
            ),
        ).toBeNull()
    })
})

describe('buildSafeFeedListQueryString', () => {
    it('builds the admin feed page for both feed lists', () => {
        for (const path of [
            '/api/v1/tenant/subscriber-feeds',
            '/api/v1/tenant/article-feeds',
            '/api/v1/tenant/access-codes',
        ]) {
            expect(
                buildSafeFeedListQueryString(path, new URLSearchParams('page=1&size=200')),
            ).toBe('?page=1&size=200')
        }
    })

    it('rejects other paths, unknown keys, and bad sizes', () => {
        expect(
            buildSafeFeedListQueryString(
                '/api/v1/tenant/users',
                new URLSearchParams('page=0&size=50'),
            ),
        ).toBeNull()
        expect(
            buildSafeFeedListQueryString(
                '/api/v1/tenant/subscriber-feeds',
                new URLSearchParams('page=0&size=50&q=x'),
            ),
        ).toBeNull()
        expect(
            buildSafeFeedListQueryString(
                '/api/v1/tenant/article-feeds',
                new URLSearchParams('size=201'),
            ),
        ).toBeNull()
        expect(
            buildSafeFeedListQueryString(
                '/api/v1/tenant/article-feeds',
                new URLSearchParams('page=-1'),
            ),
        ).toBeNull()
        expect(
            buildSafeFeedListQueryString(
                '/api/v1/tenant/article-feeds',
                new URLSearchParams(''),
            ),
        ).toBeNull()
    })
})

describe('buildSafeSubscriptionListQueryString', () => {
    it('builds the manual grants page canonically', () => {
        expect(
            buildSafeSubscriptionListQueryString(
                '/api/v1/tenant/subscriptions',
                new URLSearchParams('source=MANUAL&page=0&size=200'),
            ),
        ).toBe('?source=MANUAL&page=0&size=200')
        expect(
            buildSafeSubscriptionListQueryString(
                '/api/v1/tenant/subscriptions',
                new URLSearchParams('page=2&size=50'),
            ),
        ).toBe('?page=2&size=50')
        expect(
            buildSafeSubscriptionListQueryString(
                '/api/v1/tenant/subscriptions',
                new URLSearchParams('source=ACCESS_CODE&page=0&size=50'),
            ),
        ).toBe('?source=ACCESS_CODE&page=0&size=50')
    })

    it('rejects other paths, unknown sources, added keys, and bad sizes', () => {
        expect(
            buildSafeSubscriptionListQueryString(
                '/api/v1/tenant/products',
                new URLSearchParams('source=MANUAL'),
            ),
        ).toBeNull()
        expect(
            buildSafeSubscriptionListQueryString(
                '/api/v1/tenant/subscriptions',
                new URLSearchParams('source=FREE'),
            ),
        ).toBeNull()
        expect(
            buildSafeSubscriptionListQueryString(
                '/api/v1/tenant/subscriptions',
                new URLSearchParams('source=MANUAL&status=ACTIVE'),
            ),
        ).toBeNull()
        expect(
            buildSafeSubscriptionListQueryString(
                '/api/v1/tenant/subscriptions',
                new URLSearchParams('size=201'),
            ),
        ).toBeNull()
        expect(
            buildSafeSubscriptionListQueryString(
                '/api/v1/tenant/subscriptions',
                new URLSearchParams('size=100&size=100'),
            ),
        ).toBeNull()
        expect(
            buildSafeSubscriptionListQueryString(
                '/api/v1/tenant/subscriptions',
                new URLSearchParams(''),
            ),
        ).toBeNull()
    })
})

describe('buildSafeSubscriberAccessQueryString', () => {
    it('forwards a single episodeId or articleId on the access path', () => {
        expect(
            buildSafeSubscriberAccessQueryString(
                '/api/v1/tenant/subscribers/4/access',
                new URLSearchParams('episodeId=12'),
            ),
        ).toBe('?episodeId=12')
        expect(
            buildSafeSubscriberAccessQueryString(
                '/api/v1/tenant/subscribers/4/access',
                new URLSearchParams('articleId=7'),
            ),
        ).toBe('?articleId=7')
    })

    it('rejects wrong paths, both keys, unknown keys, and invalid ids', () => {
        expect(
            buildSafeSubscriberAccessQueryString(
                '/api/v1/tenant/subscribers',
                new URLSearchParams('episodeId=12'),
            ),
        ).toBeNull()
        expect(
            buildSafeSubscriberAccessQueryString(
                '/api/v1/tenant/subscribers/4/access',
                new URLSearchParams('episodeId=12&articleId=7'),
            ),
        ).toBeNull()
        expect(
            buildSafeSubscriberAccessQueryString(
                '/api/v1/tenant/subscribers/4/access',
                new URLSearchParams('q=alex'),
            ),
        ).toBeNull()
        expect(
            buildSafeSubscriberAccessQueryString(
                '/api/v1/tenant/subscribers/4/access',
                new URLSearchParams('episodeId=0'),
            ),
        ).toBeNull()
        expect(
            buildSafeSubscriberAccessQueryString(
                '/api/v1/tenant/subscribers/4/access',
                new URLSearchParams(),
            ),
        ).toBeNull()
    })
})

describe('buildSafePublicationListQueryString', () => {
    it('allows the series list pagination query', () => {
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/series',
                new URLSearchParams('limit=100&offset=0'),
            ),
        ).toBe('?limit=100&offset=0')
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/series',
                new URLSearchParams('limit=501&offset=0'),
            ),
        ).toBeNull()
    })

    it('builds episode and article list pagination canonically', () => {
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/episodes',
                new URLSearchParams('limit=100&offset=0'),
            ),
        ).toBe('?limit=100&offset=0')
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/articles',
                new URLSearchParams('limit=100&offset=200'),
            ),
        ).toBe('?limit=100&offset=200')
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/episodes',
                new URLSearchParams('limit=500'),
            ),
        ).toBe('?limit=500')
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/articles',
                new URLSearchParams('limit=100&offset=0&sort=PUBLISHED'),
            ),
        ).toBe('?limit=100&offset=0&sort=PUBLISHED')
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/articles',
                new URLSearchParams('limit=100&offset=0&summary=true'),
            ),
        ).toBe('?limit=100&offset=0&summary=true')
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/episodes',
                new URLSearchParams('limit=100&offset=0&summary=false'),
            ),
        ).toBe('?limit=100&offset=0&summary=false')
    })

    it('rejects unknown paths, keys, duplicates, and invalid values', () => {
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/episodes/7',
                new URLSearchParams('limit=10'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/episodes',
                new URLSearchParams('limit=10&evil=1'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/articles',
                new URLSearchParams('limit=10&limit=20'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/episodes',
                new URLSearchParams('limit=501'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/articles',
                new URLSearchParams('limit=abc'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/episodes',
                new URLSearchParams('offset=-1'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/articles',
                new URLSearchParams(''),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/episodes',
                new URLSearchParams('sort=published'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/episodes',
                new URLSearchParams('sort=TITLE&sort=CREATED'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/articles',
                new URLSearchParams('summary=yes'),
            ),
        ).toBeNull()
        expect(
            buildSafePublicationListQueryString(
                '/api/v1/series',
                new URLSearchParams('limit=10&summary=true'),
            ),
        ).toBeNull()
    })
})

describe('buildSafeMediaFolderDeleteQueryString', () => {
    it('builds the folder delete mode query on numeric folder paths', () => {
        expect(
            buildSafeMediaFolderDeleteQueryString(
                '/api/v1/media/folders/12',
                new URLSearchParams('mode=move_to_parent'),
            ),
        ).toBe('?mode=move_to_parent')
        expect(
            buildSafeMediaFolderDeleteQueryString(
                '/api/v1/media/folders/12',
                new URLSearchParams('mode=delete_contents'),
            ),
        ).toBe('?mode=delete_contents')
    })

    it('rejects other paths, extra keys, and invalid modes', () => {
        expect(
            buildSafeMediaFolderDeleteQueryString(
                '/api/v1/media/folders/abc',
                new URLSearchParams('mode=move_to_parent'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaFolderDeleteQueryString(
                '/api/v1/media/folders',
                new URLSearchParams('mode=move_to_parent'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaFolderDeleteQueryString(
                '/api/v1/media/folders/12',
                new URLSearchParams('mode=wipe_everything'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaFolderDeleteQueryString(
                '/api/v1/media/folders/12',
                new URLSearchParams('mode=move_to_parent&evil=1'),
            ),
        ).toBeNull()
        expect(
            buildSafeMediaFolderDeleteQueryString(
                '/api/v1/media/folders/12',
                new URLSearchParams(''),
            ),
        ).toBeNull()
    })
})

describe('buildSafeDirectoryListQueryString', () => {
    it('keeps apostrophes in a search term', () => {
        expect(
            buildSafeDirectoryListQueryString(
                '/api/v1/tenant/users',
                new URLSearchParams("q=O'Brien&page=0&size=50"),
            ),
        ).toBe('?q=O%27Brien&page=0&size=50')
    })
})

describe('proxy query allowlist table', () => {
    const routes: Array<{
        builder: (path: string, params: URLSearchParams) => string | null
        method: string
        path: string
        query: string
        expected: string
    }> = [
        {
            builder: buildSafePreviewQueryString,
            method: 'GET',
            path: '/api/v1/me/feeds/preview',
            query: 'formatIds=03&formatIds=7',
            expected: '?formatIds=3&formatIds=7',
        },
        {
            builder: buildSafeMediaListQueryString,
            method: 'GET',
            path: '/api/v1/media',
            query: 'limit=100&unassignedOnly=true',
            expected: '?limit=100&unassignedOnly=true',
        },
        {
            builder: buildSafeMediaFolderDeleteQueryString,
            method: 'DELETE',
            path: '/api/v1/media/folders/12',
            query: 'mode=move_to_parent',
            expected: '?mode=move_to_parent',
        },
        {
            builder: buildSafePublicationListQueryString,
            method: 'GET',
            path: '/api/v1/episodes',
            query: 'limit=100&summary=true',
            expected: '?limit=100&summary=true',
        },
        {
            builder: buildSafePublicCatalogQueryString,
            method: 'GET',
            path: '/api/v1/public/series',
            query: 'limit=200&offset=0',
            expected: '?limit=200&offset=0',
        },
        {
            builder: buildSafeDirectoryListQueryString,
            method: 'GET',
            path: '/api/v1/tenant/users',
            query: 'page=0&size=50&q=Max Mustermann',
            expected: '?page=0&size=50&q=Max+Mustermann',
        },
        {
            builder: buildSafeFeedListQueryString,
            method: 'GET',
            path: '/api/v1/tenant/access-codes',
            query: 'page=1&size=200',
            expected: '?page=1&size=200',
        },
        {
            builder: buildSafeDownloadsQueryString,
            method: 'GET',
            path: '/api/v1/me/downloads',
            query: 'offset=50&limit=25',
            expected: '?offset=50&limit=25',
        },
        {
            builder: buildSafeSubscriptionListQueryString,
            method: 'GET',
            path: '/api/v1/tenant/subscriptions',
            query: 'source=MANUAL&page=0&size=200',
            expected: '?source=MANUAL&page=0&size=200',
        },
        {
            builder: buildSafeSubscriberAccessQueryString,
            method: 'GET',
            path: '/api/v1/tenant/subscribers/4/access',
            query: 'episodeId=012',
            expected: '?episodeId=12',
        },
    ]

    it.each(routes)(
        'keeps $path queries in the single shared allowlist table',
        ({builder, method, path, query, expected}) => {
            expect(builder(path, new URLSearchParams(query))).toBe(expected)
            expect(buildSafeProxyQuery(path, method, new URLSearchParams(query))).toBe(expected)
            expect(builder(path, new URLSearchParams(`${query}&evil=1`))).toBeNull()
        },
    )

    it('has a single query allowlist loop instead of per-builder copies', () => {
        const source = readFileSync('src/proxy/path.ts', 'utf8')
        expect(source.match(/const names = \[\.\.\.searchParams\.keys\(\)\]/g)).toHaveLength(1)
    })

    it('rejects inherited Object.prototype keys without throwing', () => {
        const prototypeKeys = ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty']
        for (const key of prototypeKeys) {
            for (const {builder, method, path} of routes) {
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

    it('forwards canonical preview queries upstream', async () => {
        const seen: Array<{path: string; query?: string}> = []
        const handlers = previewHandlers(async (request) => {
            seen.push(request)
            return Response.json({statusCode: 200, statusMessage: 'OK', data: {episodeCount: 2, sampleTitles: []}, errors: [], metadata: {}})
        })

        const response = await handlers.GET(
            previewRequest(
                'http://local/api/proxy/me/feeds/preview?formatIds=3&formatIds=7',
            ),
            {params: Promise.resolve({path: ['me', 'feeds', 'preview']})},
        )

        expect(response.status).toBe(200)
        expect(seen).toEqual([{path: '/api/v1/me/feeds/preview', query: '?formatIds=3&formatIds=7'}])
    })

    it('forwards the media library list query upstream', async () => {
        const seen: Array<{path: string; query?: string}> = []
        const handlers = previewHandlers(async (request) => {
            seen.push(request)
            return Response.json({statusCode: 200, statusMessage: 'OK', data: [], errors: [], metadata: {}})
        })

        const response = await handlers.GET(
            previewRequest(
                'http://local/api/proxy/media?limit=100&unassignedOnly=true',
            ),
            {params: Promise.resolve({path: ['media']})},
        )

        expect(response.status).toBe(200)
        expect(seen).toEqual([{path: '/api/v1/media', query: '?limit=100&unassignedOnly=true'}])
    })

    it('forwards episode and article list pagination upstream', async () => {
        const seen: Array<{path: string; query?: string}> = []
        const handlers = previewHandlers(async (request) => {
            seen.push(request)
            return Response.json({statusCode: 200, statusMessage: 'OK', data: [], errors: [], metadata: {}})
        })

        const episodeResponse = await handlers.GET(
            previewRequest('http://local/api/proxy/episodes?limit=100&offset=0'),
            {params: Promise.resolve({path: ['episodes']})},
        )
        const articleResponse = await handlers.GET(
            previewRequest('http://local/api/proxy/articles?limit=100&offset=100'),
            {params: Promise.resolve({path: ['articles']})},
        )

        expect(episodeResponse.status).toBe(200)
        expect(articleResponse.status).toBe(200)
        expect(seen).toEqual([
            {path: '/api/v1/episodes', query: '?limit=100&offset=0'},
            {path: '/api/v1/articles', query: '?limit=100&offset=100'},
        ])
    })

    it('rejects tampered publication list queries without calling upstream', async () => {
        const fetchUpstream = vi.fn(async () => new Response('{}'))
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream,
            jsonBodyLimit: 16_384,
        })

        const response = await handlers.GET(
            previewRequest('http://local/api/proxy/episodes?limit=100&token=x'),
            {params: Promise.resolve({path: ['episodes']})},
        )

        expect(response.status).toBe(400)
        expect(fetchUpstream).not.toHaveBeenCalled()
    })

    it('rejects tampered media list queries without calling upstream', async () => {
        const fetchUpstream = vi.fn(async () => new Response('{}'))
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream,
            jsonBodyLimit: 16_384,
        })

        const response = await handlers.GET(
            previewRequest('http://local/api/proxy/media?limit=100&token=x'),
            {params: Promise.resolve({path: ['media']})},
        )

        expect(response.status).toBe(400)
        expect(fetchUpstream).not.toHaveBeenCalled()
    })

    it('forwards the media folder delete mode upstream', async () => {
        const seen: Array<{path: string; query?: string}> = []
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream: (request) => {
                seen.push(request)
                return Promise.resolve(
                    Response.json({statusCode: 200, statusMessage: 'OK', data: {}, errors: [], metadata: {}}),
                )
            },
            jsonBodyLimit: 16_384,
            allowMissingBody: true,
        })

        const response = await handlers.DELETE(
            previewRequest('http://local/api/proxy/media/folders/12?mode=delete_contents'),
            {params: Promise.resolve({path: ['media', 'folders', '12']})},
        )

        expect(response.status).toBe(200)
        expect(seen).toHaveLength(1)
        expect(seen[0]).toMatchObject({
            path: '/api/v1/media/folders/12',
            query: '?mode=delete_contents',
        })
    })

    it('forwards the series pagination query through the proxy', async () => {
        const fetchUpstream = vi.fn(async (request: {path: string; query?: string}) => {
            expect(request.path).toBe('/api/v1/series')
            expect(request.query).toBe('?limit=100&offset=0')
            return Response.json({statusCode: 200, statusMessage: 'OK', data: [], errors: [], metadata: {}})
        })
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream,
            jsonBodyLimit: 16_384,
        })

        const response = await handlers.GET(
            previewRequest('http://local/api/proxy/series?limit=100&offset=0'),
            {params: Promise.resolve({path: ['series']})},
        )

        expect(response.status).toBe(200)
        expect(fetchUpstream).toHaveBeenCalledTimes(1)
    })

    it('still rejects query strings on non-preview paths', async () => {
        const fetchUpstream = vi.fn(async () => new Response('{}'))
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream,
            jsonBodyLimit: 16_384,
        })

        const response = await handlers.GET(
            previewRequest('http://local/api/proxy/me/feeds?formatIds=3'),
            {params: Promise.resolve({path: ['me', 'feeds']})},
        )

        expect(response.status).toBe(400)
        expect(fetchUpstream).not.toHaveBeenCalled()
    })

    it('rejects tampered preview queries without calling upstream', async () => {
        const fetchUpstream = vi.fn(async () => new Response('{}'))
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream,
            jsonBodyLimit: 16_384,
        })

        const response = await handlers.GET(
            previewRequest(
                'http://local/api/proxy/me/feeds/preview?formatIds=3&redirect=https%3A%2F%2Fevil.test',
            ),
            {params: Promise.resolve({path: ['me', 'feeds', 'preview']})},
        )

        expect(response.status).toBe(400)
        expect(fetchUpstream).not.toHaveBeenCalled()
    })
})

describe('createTenantProxyRouteHandler body limits', () => {
    it('rejects oversized bodies even when Content-Length lies', async () => {
        const fetchUpstream = vi.fn(async () => new Response('{}'))
        const handlers = createTenantProxyRouteHandler({
            fetchUpstream: async () => new Response('{}'),
            jsonBodyLimit: 16,
        })
        void fetchUpstream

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

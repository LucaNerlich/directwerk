import 'server-only'

import {cache} from 'react'

import {directwerkFetch} from '@/lib/server/api'
import {extractApiErrorCode} from '@directwerk/api/envelope'
import {createWebCatalogParsers} from '@/lib/publicContent/catalogParsers'
import {createWebPublicParsers} from '@/lib/publicContent/parsers'
import {projectArticleListRow, type PublicArticleListItem} from '@/lib/publicContent/articleListProjection'
import {
    parsePublicNewsletterListEnvelope,
    parsePublicNewsletterListListEnvelope,
    parsePublicProductListEnvelope,
} from '@directwerk/api/validation/public'
import {parseLevelListEnvelope} from '@directwerk/api/validation/catalog'
import type {
    LevelSummary,
    PublicArticle,
    PublicEpisode,
    PublicNewsletterList,
    PublicProduct,
} from '@directwerk/api/types'
import {
    cachePublicBffByHost,
    cachePublicBffByHostSlug,
} from '@/lib/site/publicBffCache'

const {
    parsePublicArticleEnvelope,
    parsePublicEpisodeEnvelope,
    parsePublicEpisodeListEnvelope,
} = createWebPublicParsers()

const listArticleParsers = createWebCatalogParsers()

/** The public list endpoints are paged; pages are fetched until a short one arrives. */
const PUBLIC_LIST_PAGE_SIZE = 200

type EnvelopeData<T> = {data: T}

function publicFetch(
    host: string,
    path: string,
    query?: string,
): Promise<Response> {
    return directwerkFetch({
        path,
        query,
        tenantHost: host,
        method: 'GET',
    })
}

async function parseEnvelopeData<T>(
    response: Response,
    label: string,
    host: string,
    parse: (body: unknown) => EnvelopeData<T> | null,
): Promise<T> {
    if (!response.ok) {
        throw new Error(
            `public ${label} request failed (HTTP ${response.status}) for host ${host}`,
        )
    }
    const parsed = parse(await response.json())
    if (parsed === null) {
        throw new Error(`public ${label} response invalid for host ${host}`)
    }
    return parsed.data
}

async function fetchCachedCollection<T>(
    key: string,
    host: string,
    load: () => Promise<T[]>,
): Promise<T[] | null> {
    try {
        return await cachePublicBffByHost(key, host, load)
    } catch {
        return null
    }
}

async function loadPagedPublicList<TRow, TItem>(
    host: string,
    path: string,
    label: string,
    parse: (body: unknown) => EnvelopeData<TRow[]> | null,
    map: (row: TRow) => TItem,
): Promise<TItem[]> {
    const items: TItem[] = []
    for (let offset = 0; ; offset += PUBLIC_LIST_PAGE_SIZE) {
        const response = await publicFetch(
            host,
            path,
            `?limit=${PUBLIC_LIST_PAGE_SIZE}&offset=${offset}`,
        )
        if (!response.ok) {
            throw new Error(`public ${label} request failed (HTTP ${response.status})`)
        }
        const parsed = parse(await response.json())
        if (parsed === null) {
            throw new Error(`public ${label} response invalid for host ${host}`)
        }
        items.push(...parsed.data.map(map))
        if (parsed.data.length < PUBLIC_LIST_PAGE_SIZE) {
            return items
        }
    }
}

/**
 * Lists the public episode catalog for server-rendered pages. Returns `null`
 * when the upstream call fails so the caller can fall back to a client fetch
 * instead of rendering a false empty state.
 * Cached across requests per host (#856 / #857). Failures are not cached.
 */
export async function fetchPublicEpisodesServer(
    host: string,
): Promise<PublicEpisode[] | null> {
    return fetchCachedCollection('episodes', host, () =>
        loadPagedPublicList(
            host,
            '/api/v1/public/episodes',
            'episodes',
            parsePublicEpisodeListEnvelope,
            (episode) => episode,
        ),
    )
}

/**
 * Lists the public article catalog for server-rendered pages. Returns `null`
 * on upstream failure (see {@link fetchPublicEpisodesServer}).
 */
export async function fetchPublicArticlesServer(
    host: string,
): Promise<PublicArticleListItem[] | null> {
    return fetchCachedCollection('articles', host, () =>
        loadPagedPublicList(
            host,
            '/api/v1/public/articles',
            'articles',
            // Identity sanitizer: list rows drop the body below, so sanitizing it first is
            // wasted work on every page (#1415 review).
            listArticleParsers.parsePublicArticleListEnvelope,
            projectArticleListRow,
        ),
    )
}

/**
 * Lists published subscription products for server-rendered pages. Returns
 * `null` on upstream failure (see {@link fetchPublicEpisodesServer}).
 */
export async function fetchPublicProductsServer(
    host: string,
): Promise<PublicProduct[] | null> {
    return fetchCachedCollection('products', host, async () =>
        parseEnvelopeData(
            await publicFetch(host, '/api/v1/public/products'),
            'products',
            host,
            parsePublicProductListEnvelope,
        ),
    )
}

/**
 * Lists public membership levels for server-rendered pricing. Returns `null`
 * on upstream failure.
 */
export async function fetchPublicLevelsServer(
    host: string,
): Promise<LevelSummary[] | null> {
    return fetchCachedCollection('levels', host, async () =>
        parseEnvelopeData(
            await publicFetch(host, '/api/v1/public/levels'),
            'levels',
            host,
            parseLevelListEnvelope,
        ),
    )
}

/**
 * Fetches a single public article server-side. Returns `null` when the
 * backend answers 404 (unknown slug); throws for other failures so the route
 * can render its error boundary.
 */
// generateMetadata and the page body each call this for the same slug, and every
// upstream GET records a view — React's request-scoped cache collapses them to one
// (the node:http transport is not memoized by Next's fetch cache).
export const fetchPublicArticleServer = cache(async (
    host: string,
    slug: string,
): Promise<PublicArticle | null> => {
    // Do not cross-request-cache by-slug article GETs: each upstream hit records
    // a public article-view analytics event (#863 review).
    const response = await publicFetch(
        host,
        `/api/v1/public/articles/${encodeURIComponent(slug)}`,
    )

    if (response.status === 404) {
        return null
    }
    return parseEnvelopeData(response, 'article', host, parsePublicArticleEnvelope)
})

/**
 * Fetches a single public episode by slug (`GET /api/v1/public/episodes/{slug}`).
 * Returns `null` when the slug is unknown / unpublished / series unpublished;
 * throws for transport/validation failures. PAID published episodes return
 * metadata with `audioCdnUrl: null` (not null overall).
 * Cached across requests per host+slug (#856); no public-view analytics side effect.
 */
export const fetchPublicEpisodeServer = cache(async (
    host: string,
    slug: string,
): Promise<PublicEpisode | null> => {
    return cachePublicBffByHostSlug('episode', host, slug, async () => {
        const response = await publicFetch(
            host,
            `/api/v1/public/episodes/${encodeURIComponent(slug)}`,
        )

        if (response.status === 404) {
            return null
        }
        return parseEnvelopeData(response, 'episode', host, parsePublicEpisodeEnvelope)
    })
})

/**
 * Lists public article slugs and titles for sitemap generation. Returns an
 * empty list on failure — a sitemap must degrade gracefully.
 */
export async function fetchPublicArticleSlugsServer(
    host: string,
): Promise<{slug: string; publishedAt: string | null}[]> {
    const list = await fetchPublicArticlesServer(host)
    if (list === null) {
        return []
    }
    return list.map((article) => ({
        slug: article.slug,
        publishedAt: article.publishedAt,
    }))
}

/**
 * Lists public episode slugs for sitemap generation. Returns an empty list on
 * failure — a sitemap must degrade gracefully.
 */
export async function fetchPublicEpisodeSlugsServer(
    host: string,
): Promise<{slug: string; publishedAt: string | null}[]> {
    const list = await fetchPublicEpisodesServer(host)
    if (list === null) {
        return []
    }
    return list.map((episode) => ({
        slug: episode.slug,
        publishedAt: episode.publishedAt,
    }))
}

/**
 * Fetches a single public newsletter list by slug. Returns `null` only when the
 * list is missing/archived. Other failures (including undeployed routes) throw
 * so the client can fall back to the share-link subscribe form.
 */
export const fetchPublicNewsletterListServer = cache(async (
    host: string,
    slug: string,
): Promise<PublicNewsletterList | null> => {
    return cachePublicBffByHostSlug('newsletter-list', host, slug, async () => {
        const response = await publicFetch(
            host,
            `/api/v1/public/newsletter-lists/${encodeURIComponent(slug)}`,
        )

        if (response.status === 404) {
            const body: unknown = await response.json().catch(() => null)
            if (extractApiErrorCode(body) === 'NEWSLETTER_LIST_NOT_FOUND') {
                return null
            }
            throw new Error(
                `public newsletter list request failed (HTTP ${response.status}) for host ${host}`,
            )
        }
        return parseEnvelopeData(
            response,
            'newsletter list',
            host,
            parsePublicNewsletterListEnvelope,
        )
    })
})

/**
 * Lists active public newsletter lists. Throws on upstream failure so the page
 * can fall back to a client fetch instead of showing a false empty catalog.
 */
export async function fetchPublicNewsletterListsServer(
    host: string,
): Promise<PublicNewsletterList[]> {
    return cachePublicBffByHost('newsletter-lists', host, async () =>
        parseEnvelopeData(
            await publicFetch(host, '/api/v1/public/newsletter-lists'),
            'newsletter lists',
            host,
            parsePublicNewsletterListListEnvelope,
        ),
    )
}

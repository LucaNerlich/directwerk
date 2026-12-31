import {ASSET_STATUSES, ASSET_TYPES, PUBLICATION_SORTS} from '../constants'

// Allow '.' so domain hosts (e.g. podcast.example.com) can be path segments.
const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_.-]+$/
const MAX_TOKEN_LENGTH = 8192

const POSITIVE_ID = /^\d+$/
const NON_NEGATIVE_INT = /^\d{1,9}$/

/** Validates one query value and returns the canonical value to append, or null to reject. */
type QueryParamRule = (value: string, apiPath: string) => string | null

type QueryRouteFamily =
    | 'preview'
    | 'mediaList'
    | 'mediaFolderDelete'
    | 'publicationList'
    | 'publicCatalog'
    | 'directoryList'
    | 'feedList'
    | 'downloads'
    | 'subscriptionList'
    | 'billingDashboard'
    | 'subscriberAccess'

interface ProxyQueryRoute {
    family: QueryRouteFamily
    method: 'GET' | 'DELETE'
    /** Exact paths or a regex matched against the `/api/v1/...` path. */
    paths: readonly string[] | RegExp
    /** Allowed key -> value rule. Unknown keys are rejected. */
    rules: Record<string, QueryParamRule>
    /** Key allowed to repeat (instead of rejecting duplicate keys). */
    repeatedKey?: string
    /** Cap on values for `repeatedKey`. */
    maxValues?: number
    /** Cap on distinct keys (e.g. exactly-one-of endpoints). */
    maxKeys?: number
    /** Accept an empty query string (`?`) instead of rejecting it. */
    allowEmpty?: boolean
}

const MAX_PREVIEW_IDS = 50
const MAX_MEDIA_LIST_LIMIT = 100
const MAX_PUBLICATION_LIST_LIMIT = 500
const MAX_PUBLICATION_QUERY_LENGTH = 200
const MAX_PUBLIC_CATALOG_LIMIT = 200
const MAX_DIRECTORY_PAGE_SIZE = 100
const MAX_DIRECTORY_QUERY_LENGTH = 100
const MAX_FEED_PAGE_SIZE = 200
const MAX_DOWNLOAD_PAGE_SIZE = 50
const MAX_SUBSCRIPTION_PAGE_SIZE = 200

const MEDIA_FOLDER_DELETE_PATH = /^\/api\/v1\/media\/folders\/\d+$/
const SUBSCRIBER_ACCESS_PATH = /^\/api\/v1\/tenant\/subscribers\/\d+\/access$/

const MEDIA_FOLDER_DELETE_MODES = new Set(['move_to_parent', 'delete_contents'])
const ALLOWED_MEDIA_TYPES = new Set<string>(ASSET_TYPES)
const ALLOWED_MEDIA_STATUSES = new Set<string>(ASSET_STATUSES)
const ALLOWED_PUBLICATION_SORTS = new Set<string>(PUBLICATION_SORTS)
const SUBSCRIPTION_SOURCES = new Set(['MANUAL', 'SEED', 'STRIPE', 'PATREON', 'IMPORT', 'ACCESS_CODE'])

const oneOf =
    (...allowed: string[]): QueryParamRule =>
    (value) =>
        allowed.includes(value) ? value : null

const keepIfIn =
    (allowed: Set<string>): QueryParamRule =>
    (value) =>
        allowed.has(value) ? value : null

const positiveId: QueryParamRule = (value) => (POSITIVE_ID.test(value) ? value : null)

const nonNegativeInt: QueryParamRule = (value) =>
    NON_NEGATIVE_INT.test(value) ? value : null

const boundedPositiveInt =
    (max: number): QueryParamRule =>
    (value) => {
        if (!POSITIVE_ID.test(value)) {
            return null
        }
        const parsed = Number.parseInt(value, 10)
        return parsed >= 1 && parsed <= max ? value : null
    }

/** Parses a positive safe integer id and returns its canonical decimal form. */
const canonicalPositiveId: QueryParamRule = (value) => {
    if (!POSITIVE_ID.test(value)) {
        return null
    }
    const parsed = Number.parseInt(value, 10)
    return Number.isSafeInteger(parsed) && parsed >= 1 ? String(parsed) : null
}

const booleanString = oneOf('true', 'false')

const directorySearchQuery: QueryParamRule = (value) =>
    value.length === 0 || value.length > MAX_DIRECTORY_QUERY_LENGTH || /[<>"]/.test(value)
        ? null
        : value

const publicationSummaryRule: QueryParamRule = (value, apiPath) =>
    apiPath === '/api/v1/series' ? null : booleanString(value, apiPath)

const boundedSearchQuery =
    (maxLength: number): QueryParamRule =>
    (value) =>
        value.length === 0 || value.length > maxLength || /[<>"]/.test(value)
            ? null
            : value

// Episode/article/series lists, media library and billing dashboard search.
const publicationSearchQuery = boundedSearchQuery(MAX_PUBLICATION_QUERY_LENGTH)

/**
 * Single allowlist table for every query string the tenant BFF proxy may forward.
 *
 * Rules: known keys only, no duplicate keys (except the feed-builder preview
 * repeated id lists), values validated, rebuilt canonically so nothing
 * unvalidated reaches the upstream URL. Empty queries are rejected except for
 * the media-library list filter.
 */
const QUERY_ROUTES: readonly ProxyQueryRoute[] = [
    // Feed-builder preview endpoints accept repeated numeric id lists
    // (`/api/v1/me/feeds/preview?formatIds=1&formatIds=2`).
    {
        family: 'preview',
        method: 'GET',
        paths: ['/api/v1/me/feeds/preview'],
        rules: {formatIds: canonicalPositiveId},
        repeatedKey: 'formatIds',
        maxValues: MAX_PREVIEW_IDS,
    },
    {
        family: 'preview',
        method: 'GET',
        paths: ['/api/v1/me/article-feeds/preview'],
        rules: {categoryIds: canonicalPositiveId},
        repeatedKey: 'categoryIds',
        maxValues: MAX_PREVIEW_IDS,
    },
    // Media-library list filters and folder delete mode.
    {
        family: 'mediaList',
        method: 'GET',
        paths: ['/api/v1/media'],
        rules: {
            assetType: keepIfIn(ALLOWED_MEDIA_TYPES),
            status: keepIfIn(ALLOWED_MEDIA_STATUSES),
            limit: boundedPositiveInt(MAX_MEDIA_LIST_LIMIT),
            offset: nonNegativeInt,
            folderId: positiveId,
            recursive: oneOf('true'),
            unassignedOnly: oneOf('true'),
            unreferencedOnly: oneOf('true'),
            q: publicationSearchQuery,
        },
        allowEmpty: true,
    },
    {
        family: 'mediaFolderDelete',
        method: 'DELETE',
        paths: MEDIA_FOLDER_DELETE_PATH,
        rules: {mode: keepIfIn(MEDIA_FOLDER_DELETE_MODES)},
    },
    // Studio episode/article (and series) list pages.
    {
        family: 'publicationList',
        method: 'GET',
        paths: ['/api/v1/episodes', '/api/v1/articles', '/api/v1/series'],
        rules: {
            limit: boundedPositiveInt(MAX_PUBLICATION_LIST_LIMIT),
            offset: nonNegativeInt,
            sort: keepIfIn(ALLOWED_PUBLICATION_SORTS),
            summary: publicationSummaryRule,
            q: publicationSearchQuery,
        },
    },
    // Public catalog lists (#1194, #1592).
    {
        family: 'publicCatalog',
        method: 'GET',
        paths: [
            '/api/v1/public/series',
            '/api/v1/public/formats',
            '/api/v1/public/articles',
            '/api/v1/public/episodes',
        ],
        rules: {
            limit: boundedPositiveInt(MAX_PUBLIC_CATALOG_LIMIT),
            offset: nonNegativeInt,
        },
    },
    // Tenant directory lists with optional free-text search (#561).
    {
        family: 'directoryList',
        method: 'GET',
        paths: ['/api/v1/tenant/users', '/api/v1/tenant/subscribers'],
        rules: {
            page: nonNegativeInt,
            size: boundedPositiveInt(MAX_DIRECTORY_PAGE_SIZE),
            q: directorySearchQuery,
        },
    },
    // Billing dashboard membership rows with optional email/product search.
    {
        family: 'billingDashboard',
        method: 'GET',
        paths: ['/api/v1/tenant/billing/dashboard'],
        rules: {q: publicationSearchQuery},
    },
    // Admin feed lists (#1233), no search.
    {
        family: 'feedList',
        method: 'GET',
        paths: [
            '/api/v1/tenant/subscriber-feeds',
            '/api/v1/tenant/article-feeds',
            '/api/v1/tenant/access-codes',
        ],
        rules: {
            page: nonNegativeInt,
            size: boundedPositiveInt(MAX_FEED_PAGE_SIZE),
        },
    },
    // Download library paging (#1368).
    {
        family: 'downloads',
        method: 'GET',
        paths: ['/api/v1/me/downloads'],
        rules: {
            offset: nonNegativeInt,
            limit: boundedPositiveInt(MAX_DOWNLOAD_PAGE_SIZE),
        },
    },
    // Manual grants list (#893).
    {
        family: 'subscriptionList',
        method: 'GET',
        paths: ['/api/v1/tenant/subscriptions'],
        rules: {
            source: keepIfIn(SUBSCRIPTION_SOURCES),
            page: nonNegativeInt,
            size: boundedPositiveInt(MAX_SUBSCRIPTION_PAGE_SIZE),
        },
    },
    // Subscriber entitlement debugger (#77): exactly one of episodeId/articleId.
    {
        family: 'subscriberAccess',
        method: 'GET',
        paths: SUBSCRIBER_ACCESS_PATH,
        rules: {episodeId: canonicalPositiveId, articleId: canonicalPositiveId},
        maxKeys: 1,
    },
]

function pathMatches(paths: readonly string[] | RegExp, apiPath: string): boolean {
    return paths instanceof RegExp ? paths.test(apiPath) : paths.includes(apiPath)
}

function applyQueryRoute(
    route: ProxyQueryRoute,
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    const names = [...searchParams.keys()]
    if (names.length === 0) {
        return route.allowEmpty === true ? '?' : null
    }
    const distinctNames = [...new Set(names)]
    if (route.repeatedKey === undefined && distinctNames.length !== names.length) {
        return null
    }
    if (route.maxKeys !== undefined && distinctNames.length > route.maxKeys) {
        return null
    }

    const safeParams = new URLSearchParams()
    for (const name of distinctNames) {
        if (!Object.hasOwn(route.rules, name)) {
            return null
        }
        const rule = route.rules[name]
        if (rule === undefined) {
            return null
        }
        if (name === route.repeatedKey) {
            const values = searchParams.getAll(name)
            if (values.length === 0 || (route.maxValues !== undefined && values.length > route.maxValues)) {
                return null
            }
            for (const value of values) {
                const canonical = rule(value, apiPath)
                if (canonical === null) {
                    return null
                }
                safeParams.append(name, canonical)
            }
            continue
        }
        const values = searchParams.getAll(name)
        if (values.length !== 1) {
            return null
        }
        const canonical = rule(values[0] ?? '', apiPath)
        if (canonical === null) {
            return null
        }
        safeParams.set(name, canonical)
    }

    return `?${safeParams.toString()}`
}

function buildSafeQuery(
    family: QueryRouteFamily | null,
    method: 'GET' | 'DELETE',
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    for (const route of QUERY_ROUTES) {
        if (family !== null && route.family !== family) {
            continue
        }
        if (route.method !== method || !pathMatches(route.paths, apiPath)) {
            continue
        }
        return applyQueryRoute(route, apiPath, searchParams)
    }
    return null
}

/** Builds a canonical `?…` query string for the feed-builder preview paths. */
export function buildSafePreviewQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('preview', 'GET', apiPath, searchParams)
}

/** Builds a canonical `?…` query for `GET /api/v1/media` filter params. */
export function buildSafeMediaListQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('mediaList', 'GET', apiPath, searchParams)
}

/** Builds a canonical `?mode=…` query for the media-folder delete endpoint. */
export function buildSafeMediaFolderDeleteQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('mediaFolderDelete', 'DELETE', apiPath, searchParams)
}

/** Builds a canonical `?limit=&offset=&sort=` (and `q` on episodes) query for episode/article/series lists. */
export function buildSafePublicationListQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('publicationList', 'GET', apiPath, searchParams)
}

/** Builds a canonical `?limit=&offset=` query for the public catalog lists. */
export function buildSafePublicCatalogQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('publicCatalog', 'GET', apiPath, searchParams)
}

/** Builds a canonical `?page=&size=&q=` query for tenant directory lists. */
export function buildSafeDirectoryListQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('directoryList', 'GET', apiPath, searchParams)
}

/** Builds a canonical `?page=&size=` query for the tenant admin feed lists. */
export function buildSafeFeedListQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('feedList', 'GET', apiPath, searchParams)
}

/** Builds a canonical `?offset=&limit=` query for the subscriber download library. */
export function buildSafeDownloadsQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('downloads', 'GET', apiPath, searchParams)
}

/** Builds a canonical `?source=&page=&size=` query for the tenant subscription list. */
export function buildSafeSubscriptionListQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('subscriptionList', 'GET', apiPath, searchParams)
}

/** Builds a canonical `?q=` query for the billing dashboard membership search. */
export function buildSafeBillingDashboardQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('billingDashboard', 'GET', apiPath, searchParams)
}

/** Builds a canonical `?episodeId=` or `?articleId=` query for subscriber access checks. */
export function buildSafeSubscriberAccessQueryString(
    apiPath: string,
    searchParams: URLSearchParams,
): string | null {
    return buildSafeQuery('subscriberAccess', 'GET', apiPath, searchParams)
}

/**
 * Resolves the canonical upstream `?…` query for an allowlisted proxy call.
 * Returns `null` when the path/method/query combination is not allowlisted —
 * callers keep the blanket query rejection then.
 */
export function buildSafeProxyQuery(
    apiPath: string,
    method: string,
    searchParams: URLSearchParams,
): string | null {
    if (method !== 'GET' && method !== 'DELETE') {
        return null
    }
    return buildSafeQuery(null, method, apiPath, searchParams)
}

/** Builds `/api/v1/<segments>` from catch-all route segments; null when unsafe. */
export function buildProxyPath(segments: string[]): string | null {
    if (
        segments.length === 0 ||
        segments.some(
            (segment) =>
                segment.length === 0 ||
                segment === '.' ||
                segment === '..' ||
                !SAFE_PATH_SEGMENT.test(segment),
        ) ||
        // The tenant proxy must never reach the platform-admin API; its only
        // barrier would otherwise be a PLATFORM_ADMIN rule on each endpoint.
        segments[0].toLowerCase() === 'platform'
    ) {
        return null
    }

    return `/api/v1/${segments.join('/')}`
}

export function hasUnsupportedProxyQuery(requestUrl: string): boolean {
    return new URL(requestUrl).search !== ''
}

export function readBearerToken(value: string | null): string | null {
    if (value === null || !value.startsWith('Bearer ')) {
        return null
    }

    const token = value.slice('Bearer '.length)
    if (token.length === 0 || token.length > MAX_TOKEN_LENGTH || /\s/.test(token)) {
        return null
    }

    return token
}

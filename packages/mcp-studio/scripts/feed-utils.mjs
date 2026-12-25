/**
 * Pure helpers for the hosted-archive feed sync, kept in their own module so
 * the CLI can be tested without its environment and network dependencies.
 */
import {spawn} from 'node:child_process'
import {lookup} from 'node:dns/promises'
import {isIP} from 'node:net'

function isBlockedHost(hostname) {
    const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '')
    if (host === 'localhost' || host === 'metadata.google.internal'
        || host.endsWith('.localhost') || host.endsWith('.local')
        || host.endsWith('.internal') || host.endsWith('.intranet')) {
        return true
    }
    if (isIP(host) === 4) {
        const [a, b] = host.split('.').map(Number)
        return a === 0 || a === 10 || a === 127 || a >= 224
            || (a === 169 && b === 254)
            || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168)
            || (a === 100 && b >= 64 && b <= 127)
            || (a === 198 && (b === 18 || b === 19))
    }
    if (isIP(host) === 6) {
        // fe[89a-f]: fe80::/10 link-local plus fec0::/10 deprecated site-local.
        return host === '::' || host === '::1' || /^fe[89a-f]/.test(host)
            || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('ff')
            || host.startsWith('::ffff:')
    }
    return false
}

/**
 * Validates an untrusted feed media URL before curl sees it. Feeds can point at
 * file://, option-looking strings, or internal/link-local hosts.
 */
export function requirePublicHttpUrl(url) {
    const raw = String(url ?? '')
    let parsed
    try {
        parsed = new URL(raw)
    } catch {
        throw new Error(`refusing media URL: ${raw.slice(0, 120)}`)
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error(`refusing media URL scheme ${parsed.protocol}: ${raw.slice(0, 120)}`)
    }
    if (!parsed.hostname || isBlockedHost(parsed.hostname)) {
        throw new Error(`refusing media URL host ${parsed.hostname}: ${raw.slice(0, 120)}`)
    }
    // Return the normalized href: what WHATWG URL validates (backslash, userinfo,
    // punycode) must be exactly what curl receives.
    return parsed.href
}

/**
 * Validates the URL and rejects hostnames that resolve to private or link-local
 * addresses (wildcard DNS, DNS rebinding). Callers must also validate every redirect
 * hop because curl runs without `-L`.
 */
export async function requireResolvedPublicHttpUrl(url, {lookupImpl = lookup} = {}) {
    const safeUrl = requirePublicHttpUrl(url)
    const host = new URL(safeUrl).hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
    if (isIP(host)) {
        return safeUrl
    }
    let addresses
    try {
        addresses = await lookupImpl(host, {all: true})
    } catch (error) {
        throw new Error(`refusing media URL: cannot resolve ${host}: ${error.message}`)
    }
    if (addresses.length === 0 || addresses.some(({address}) => isBlockedHost(address))) {
        throw new Error(`refusing media URL host ${host} resolves to a private address`)
    }
    return safeUrl
}

/**
 * curl arguments for one media download hop: HTTP(S) only, no automatic redirect
 * following, with `--` ending options. The write-out lets the caller inspect and
 * revalidate each redirect.
 */
export function curlDownloadArgs(url, path) {
    const safeUrl = requirePublicHttpUrl(url)
    return ['-fsS', '--max-redirs', '0', '--retry', '3', '--retry-delay', '2',
        '--proto', '=http,https', '--proto-redir', '=http,https',
        '-A', 'directwerk-feed-sync/1.0', '-o', path,
        '--write-out', '%{http_code} %{redirect_url}', '--', safeUrl]
}

function runCurl(spawnImpl, url, path) {
    return new Promise((resolve, reject) => {
        const child = spawnImpl('curl', curlDownloadArgs(url, path))
        let stdout = ''
        let stderr = ''
        child.stdout.on('data', chunk => {
            stdout += chunk
        })
        child.stderr.on('data', chunk => {
            stderr += chunk
        })
        child.on('error', reject)
        child.on('close', code => {
            if (code === 0) {
                resolve(stdout)
            } else {
                reject(new Error(`download ${url} -> curl ${code} ${stderr.slice(0, 120)}`))
            }
        })
    })
}

/**
 * Downloads a media URL with curl instead of fetch: some podcast CDNs (Captivate)
 * answer Node's fetch with 404 while curl gets the 302 to the media host, and
 * streaming to a file keeps memory flat for 100 MB episodes. Redirects are
 * followed manually so every hop is revalidated before curl is spawned.
 */
export async function downloadToFile(
    url,
    path,
    {spawnImpl = spawn, lookupImpl = lookup, maxRedirects = 5} = {},
) {
    let current = url
    for (let hop = 0; hop <= maxRedirects; hop++) {
        const safeUrl = await requireResolvedPublicHttpUrl(current, {lookupImpl})
        const writeOut = await runCurl(spawnImpl, safeUrl, path)
        const [statusText, ...rest] = writeOut.trim().split(/\s+/)
        const status = Number(statusText)
        if (status >= 300 && status < 400) {
            const location = rest.join(' ')
            if (!location) {
                throw new Error(`download ${current} -> redirect ${status} without Location`)
            }
            if (hop === maxRedirects) {
                throw new Error(`download ${url} -> too many redirects`)
            }
            current = location
            continue
        }
        if (status >= 200 && status < 300) {
            return
        }
        throw new Error(`download ${current} -> unexpected HTTP ${status}`)
    }
}

/** PAID shows keep their audio private; the publish workflow promotes only FREE audio. */
export function audioVisibility(show) {
    return (show.accessPolicy ?? 'PAID') === 'PAID' ? 'PRIVATE' : 'PUBLIC'
}

/** First ten characters of an ISO timestamp; '' for a missing value. */
export function day(value) {
    return typeof value === 'string' ? value.slice(0, 10) : ''
}

/** The date an existing episode was stored under: published first, then scheduled. */
export function storedDay(episode) {
    return day(episode?.publishedAt ?? episode?.scheduledAt ?? null)
}

/**
 * Episodes whose attached audio is still PUBLIC although the show wants it private.
 *
 * <p>Legacy imports uploaded PAID audio as PUBLIC and are deduplicated out of the
 * "new episodes" list by title+date, so a re-import never revisits them. The caller
 * repairs these through the API instead (#1369).</p>
 *
 * @param episodes every existing episode of the show
 * @param assetsById media assets of the show's audio folder, keyed by id
 * @param desiredVisibility `audioVisibility(show)`: PRIVATE for a PAID show
 * @returns `{episode, asset}` pairs that still need a demote
 */
export function publicAudioEpisodes(episodes, assetsById, desiredVisibility) {
    if (desiredVisibility !== 'PRIVATE') {
        return []
    }
    const found = []
    for (const episode of episodes) {
        const asset = episode.audioAssetId ? assetsById.get(episode.audioAssetId) : undefined
        if (!asset || asset.status !== 'READY' || asset.visibility !== 'PUBLIC') {
            continue
        }
        // A FREE episode needs public audio; the API rejects demoting it.
        if ((episode.accessPolicy ?? 'PAID') === 'FREE') {
            continue
        }
        // The studio view overlays the working draft for accessPolicy/audioAssetId while the
        // demote endpoint acts on live fields. Leave draft-overlaid rows to publish/unpublish,
        // which already settle audio visibility, instead of failing or skipping the live fix.
        if (episode.hasWorkingDraft === true) {
            continue
        }
        found.push({episode, asset})
    }
    return found
}

/**
 * Parses an RSS pubDate. Returns an ISO string, or null when the value is
 * missing or unparseable so the caller can skip that item.
 */
export function parseFeedDate(value) {
    if (typeof value !== 'string' || value.trim() === '') {
        return null
    }
    const parsed = new Date(value)
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

export const MAX_TITLE_LENGTH = 255

/** Normalizes a feed episode title to the form the API stores (255 chars max). */
export function storedTitle(value) {
    return (value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH).trim()
}

/** Dedupe key matching a stored title, case-insensitively. */
export function titleKey(value) {
    return storedTitle(value).toLowerCase()
}

/**
 * Titles (normalized the way the sync compares them) of episodes that exist as a DRAFT.
 * A feed item with one of these titles counts as already imported (#1301).
 */
export function draftTitlesOf(episodes) {
    const titles = new Set()
    for (const episode of episodes) {
        if (episode?.status !== 'DRAFT') {
            continue
        }
        titles.add(titleKey(episode.title))
    }
    return titles
}

const AUDIO_MIME_BY_EXTENSION = {
    mp3: 'audio/mpeg', m4a: 'audio/x-m4a', mp4: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm',
}
const IMAGE_MIME_BY_EXTENSION = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon',
}
const MIME_ALIASES = {'audio/mp3': 'audio/mpeg', 'image/jpg': 'image/jpeg'}
const GENERIC_MIME_TYPES = new Set(['application/octet-stream', 'binary/octet-stream'])
const EXTENSION_BY_MIME = {
    'audio/mpeg': 'mp3', 'audio/x-m4a': 'm4a', 'audio/mp4': 'm4a', 'audio/wav': 'wav',
    'audio/ogg': 'ogg', 'audio/webm': 'webm',
    'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/x-icon': 'ico',
}

/** Lowercased file extension of a URL, ignoring query strings and fragments. */
export function urlExtension(url) {
    const path = String(url ?? '').split(/[?#]/)[0]
    const match = path.match(/\.([a-z0-9]{2,5})$/i)
    return match ? match[1].toLowerCase() : null
}

/**
 * Upload filename extension and MIME type for an enclosure or artwork URL.
 *
 * <p>The API derives the stored object extension from the MIME type, so the filename
 * passed to upload-url must use the same extension. Otherwise the stored
 * originalFilename differs from what a re-run looks up and every m4a episode is
 * uploaded again. Enclosures without a trustworthy type fall back to the URL
 * extension, then to the asset type's default. A declared type the API does not
 * support is kept as-is so the upload fails loudly instead of being relabelled.</p>
 *
 * @param url enclosure or image URL
 * @param declaredMimeType `type` attribute from the feed, may be missing or unusable
 * @param assetType 'AUDIO' or 'IMAGE'
 * @returns `{mimeType, extension}`
 */
export function mediaFile(url, declaredMimeType, assetType) {
    const byExtension = assetType === 'IMAGE' ? IMAGE_MIME_BY_EXTENSION : AUDIO_MIME_BY_EXTENSION
    const declared = (declaredMimeType ?? '').split(';')[0].trim().toLowerCase()
    const canonical = MIME_ALIASES[declared] ?? declared
    if (EXTENSION_BY_MIME[canonical]) {
        return {mimeType: canonical, extension: EXTENSION_BY_MIME[canonical]}
    }
    // Pass a declared, non-generic type we do not support (audio/flac, audio/aac) through:
    // the API rejects it with UPLOAD_VALIDATION_FAILED, which the sync reports per item.
    // Coercing it to MP3 stored non-MP3 bytes as audio/mpeg and published unplayable audio.
    if (declared && !GENERIC_MIME_TYPES.has(declared)) {
        return {mimeType: canonical, extension: urlExtension(url) ?? 'bin'}
    }
    let mimeType = byExtension[urlExtension(url)]
    if (!mimeType && assetType === 'IMAGE') {
        mimeType = IMAGE_MIME_BY_EXTENSION.jpg
    }
    if (!mimeType) {
        mimeType = AUDIO_MIME_BY_EXTENSION.mp3
    }
    return {mimeType, extension: EXTENSION_BY_MIME[mimeType]}
}

/**
 * Publishes an episode and tolerates an API that commits before answering an error.
 *
 * <p>A publish request can fail after the episode is committed (the response is mapped
 * outside the transaction, and a gateway can time out), so a retry then answers 409 and
 * a naive caller counts the episode as failed. When the request errors, read the stored
 * status: PUBLISHED means the write landed, otherwise delete the fresh draft so the next
 * run can retry it.</p>
 *
 * @param api request helper `(method, path, body) => parsed JSON`
 * @param episodeId episode to publish
 * @param body publish options (`notifySubscribers`, `publishedAt`)
 * @param warn optional logger for the tolerated cases
 * @returns 'published' when the call succeeded, 'recovered' when it committed despite the error
 */
export async function publishThenVerify(api, episodeId, body, warn = () => {}) {
    try {
        await api('POST', `/api/v1/episodes/${episodeId}/publish`, body)
        return 'published'
    } catch (error) {
        const stored = (await api('GET', `/api/v1/episodes/${episodeId}`)).data
        if (stored.status !== 'PUBLISHED') {
            try {
                await api('DELETE', `/api/v1/episodes/${episodeId}`, {})
            } catch (cleanupError) {
                warn(`could not remove draft ${episodeId}: ${cleanupError.message}`)
            }
            throw error
        }
        warn(`publish answered with an error, episode is PUBLISHED: ${error.message}`)
        return 'recovered'
    }
}

/**
 * Schedules an episode and tolerates an API that commits before answering an error.
 *
 * <p>Mirrors `publishThenVerify`: a failed schedule may still have committed, so
 * check the stored status and only delete the fresh draft when it did not.</p>
 *
 * @returns 'scheduled' when the call succeeded, 'recovered' when it committed despite the error
 */
export async function scheduleThenVerify(api, episodeId, body, warn = () => {}) {
    try {
        await api('POST', `/api/v1/episodes/${episodeId}/schedule`, body)
        return 'scheduled'
    } catch (error) {
        const stored = (await api('GET', `/api/v1/episodes/${episodeId}`)).data
        if (stored.status !== 'SCHEDULED') {
            try {
                await api('DELETE', `/api/v1/episodes/${episodeId}`, {})
            } catch (cleanupError) {
                warn(`could not remove draft ${episodeId}: ${cleanupError.message}`)
            }
            throw error
        }
        warn(`schedule answered with an error, episode is SCHEDULED: ${error.message}`)
        return 'recovered'
    }
}

/** ASCII slug used for episode URLs (mirrors the server's rule). */
export function slugify(text) {
    const ascii = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    let slug = ascii.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    if (slug.length > 56) {
        slug = slug.slice(0, 56).replace(/-[^-]*$/, '') || slug.slice(0, 56)
    }
    return slug || 'episode'
}

/**
 * Reserves a slug that is unique in the shared tenant-wide set. The same set must be
 * used for every show in a run: slugs are unique per tenant, not per series.
 */
export function allocateSlug(usedSlugs, title) {
    let slug = slugify(title)
    let suffix = 2
    while (usedSlugs.has(slug)) {
        slug = `${slugify(title).slice(0, 58)}-${suffix++}`
    }
    usedSlugs.add(slug)
    return slug
}

const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD', 'PUT', 'DELETE', 'OPTIONS'])
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504])

/**
 * Builds the JSON API helper used by the feed sync. Only idempotent methods are
 * retried, so a committed POST create/upload-url is not resubmitted after a
 * gateway timeout or 5xx.
 */
export function createApiClient({
    baseUrl,
    apiKey,
    tenantHost,
    fetchImpl = globalThis.fetch,
    sleepImpl = ms => new Promise(resolve => setTimeout(resolve, ms)),
    retries = 3,
}) {
    return async function api(method, path, body, attempts = retries) {
        for (let attempt = 0; attempt < attempts; attempt++) {
            const response = await fetchImpl(baseUrl + path, {
                method,
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'X-Tenant-Host': tenantHost,
                    Accept: 'application/json',
                    ...(body === undefined ? {} : {'Content-Type': 'application/json'}),
                },
                body: body === undefined ? undefined : JSON.stringify(body),
            })
            const text = await response.text()
            if (response.ok) {
                return text ? JSON.parse(text) : {}
            }
            if (IDEMPOTENT_METHODS.has(String(method).toUpperCase())
                && RETRYABLE_STATUSES.has(response.status) && attempt < attempts - 1) {
                await sleepImpl(1500 * (attempt + 1))
                continue
            }
            const error = new Error(`${method} ${path} -> ${response.status}: ${text.slice(0, 400)}`)
            error.status = response.status
            throw error
        }
        throw new Error(`${method} ${path} failed`)
    }
}

function isAmbiguousCreateError(error) {
    if (typeof error?.status !== 'number') {
        return true
    }
    return error.status === 408 || error.status === 429 || error.status >= 500
}

/**
 * Creates an episode without blind retries. When the error is ambiguous (network
 * failure, timeout, 429, or 5xx), look up the episode by slug and asset and return
 * the committed draft so the caller publishes it instead of failing forever.
 * Deterministic 4xx failures (slug conflict, validation) are rethrown immediately.
 */
export async function createEpisode(api, seriesId, body, listEpisodes, warn = () => {},
    {attempts = 3, sleepImpl = ms => new Promise(resolve => setTimeout(resolve, ms))} = {}) {
    try {
        return (await api('POST', '/api/v1/episodes', body)).data
    } catch (error) {
        if (!isAmbiguousCreateError(error)) {
            throw error
        }
        for (let attempt = 0; attempt < attempts; attempt++) {
            if (attempt > 0) {
                await sleepImpl(1000 * attempt)
            }
            let existing
            try {
                existing = (await listEpisodes(seriesId)).find(episode => episode.slug === body.slug)
            } catch {
                continue
            }
            if (existing && existing.audioAssetId === body.audioAssetId) {
                warn(`create answered with an error, episode ${body.slug} exists: ${error.message}`)
                return existing
            }
        }
        throw error
    }
}

/**
 * Fetches an RSS feed with a small retry for transient 429/5xx responses.
 * A non-ok status or a 200 that is not an RSS feed (parked domain, HTML error page, or an Atom
 * document the importer cannot read) throws so the sync cannot report success while importing
 * nothing (#1418).
 */
export async function fetchFeed(
    url,
    {fetchImpl = globalThis.fetch, attempts = 3, sleepImpl = (ms) => new Promise(resolve => setTimeout(resolve, ms))} = {},
) {
    let lastError
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        const response = await fetchImpl(url, {headers: {'User-Agent': 'directwerk-feed-sync/1.0'}})
        const body = await response.text()
        if (!response.ok) {
            lastError = new Error(`feed ${url} -> ${response.status} ${body.slice(0, 120)}`)
            if ((response.status === 429 || response.status >= 500) && attempt < attempts) {
                await sleepImpl(attempt * 1000)
                continue
            }
            throw lastError
        }
        if (!/<rss[\s>]/i.test(body)) {
            throw new Error(`feed ${url} -> not an RSS feed: ${body.slice(0, 120)}`)
        }
        return body
    }
    throw lastError ?? new Error(`feed ${url} -> request failed`)
}

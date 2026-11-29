/**
 * Pure helpers for the hosted-archive feed sync, kept in their own module so
 * the CLI can be tested without its environment and network dependencies.
 */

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
        titles.add((episode.title ?? '').replace(/\s+/g, ' ').trim().toLowerCase())
    }
    return titles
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

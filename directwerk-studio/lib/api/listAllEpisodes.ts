import {listEpisodes} from '@/lib/api/podcastApi'
import {walkAllPages} from '@directwerk/api/client/paging'
import type {EpisodeSummary} from '@directwerk/api/types'

/** API default/max page size for publication lists. */
const EPISODE_LIST_PAGE_SIZE = 100

/**
 * Walks offset/limit episode pages until a short page.
 * Slug checks, analytics totals, and setup must not stop at the first page (#953).
 */
export async function listAllEpisodes(maxPages?: number): Promise<EpisodeSummary[]> {
    return walkAllPages(
        (offset, limit) => listEpisodes({limit, offset, summary: true}),
        EPISODE_LIST_PAGE_SIZE,
        maxPages,
    )
}

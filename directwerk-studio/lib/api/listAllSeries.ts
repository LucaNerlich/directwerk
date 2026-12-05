import {listSeries} from '@/lib/api/podcastApi'
import {walkAllPages} from '@/lib/api/walkAllPages'
import type {SeriesSummary} from '@directwerk/api/types'

/** API default/max page size for publication lists. */
const SERIES_LIST_PAGE_SIZE = 100

/**
 * Walks offset/limit series pages until a short page.
 * A series past the first page must still show up on the overview (#1437).
 */
export async function listAllSeries(maxPages?: number): Promise<SeriesSummary[]> {
    return walkAllPages(
        (offset, limit) => listSeries({limit, offset}),
        SERIES_LIST_PAGE_SIZE,
        maxPages,
    )
}

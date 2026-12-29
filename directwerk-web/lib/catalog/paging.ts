import {walkAllPages} from '@directwerk/api/client/paging'

/**
 * Collects every page of a catalog list. The public series/format endpoints gained a
 * 50-row default in #1194, so a consumer that needs the full catalog has to page
 * explicitly: request the maximum page size and stop on the first short page.
 *
 * The loop is defensive about the server: a deployment that ignores `limit`/`offset`
 * returns the whole catalog on every call, and one that returns exactly `pageSize` rows
 * forever would never terminate. Both are capped so a version skew cannot hang the page.
 */
const MAX_PAGES = 100

export function collectAllPages<T>(
    fetchPage: (offset: number, limit: number) => Promise<T[]>,
    pageSize: number,
    maxPages = MAX_PAGES,
): Promise<T[]> {
    return walkAllPages(fetchPage, pageSize, maxPages, true)
}

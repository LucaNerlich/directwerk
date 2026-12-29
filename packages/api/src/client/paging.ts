import type {DirectoryListPage} from '../types'

/**
 * Walks offset/limit pages until a short page (or an optional page cap).
 * Setup, slug checks, and analytics totals must not stop at the first page (#953).
 * A cap keeps landing-page counts bounded on very large catalogs (#1437 review).
 * With `truncateOversized`, a page longer than `pageSize` is cut to one page and ends the walk.
 */
export async function walkAllPages<T>(
    fetchPage: (offset: number, limit: number) => Promise<T[]>,
    pageSize: number,
    maxPages = Number.POSITIVE_INFINITY,
    truncateOversized = false,
): Promise<T[]> {
    const collected: T[] = []
    let offset = 0

    for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
        const page = await fetchPage(offset, pageSize)
        if (truncateOversized && page.length > pageSize) {
            collected.push(...page.slice(0, pageSize))
            break
        }
        collected.push(...page)
        if (page.length < pageSize) {
            break
        }
        offset += page.length
    }

    return collected
}

/**
 * Walks a `{content, size, totalElements}` directory until every row is loaded or a page is empty.
 * With `byPageIndex`, progress is measured from the page index and reported size.
 */
export async function walkDirectoryPages<T>(
    fetchPage: (page: number) => Promise<DirectoryListPage<T>>,
    byPageIndex = false,
): Promise<T[]> {
    const collected: T[] = []
    for (let page = 0; ; page += 1) {
        const result = await fetchPage(page)
        collected.push(...result.content)
        const loadedThrough = byPageIndex ? (page + 1) * result.size : collected.length
        if (result.content.length === 0 || loadedThrough >= result.totalElements) {
            return collected
        }
    }
}

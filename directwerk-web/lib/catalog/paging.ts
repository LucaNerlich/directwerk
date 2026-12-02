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

export async function collectAllPages<T>(
    fetchPage: (offset: number, limit: number) => Promise<T[]>,
    pageSize: number,
    maxPages = MAX_PAGES,
): Promise<T[]> {
    const collected: T[] = []
    for (let offset = 0, pages = 0; pages < maxPages; offset += pageSize, pages += 1) {
        const page = await fetchPage(offset, pageSize)
        if (page.length === 0) {
            return collected
        }
        if (page.length > pageSize) {
            // The server ignored the page bounds and sent the whole catalog: keep one
            // bounded page instead of re-fetching it forever.
            collected.push(...page.slice(0, pageSize))
            return collected
        }
        collected.push(...page)
        if (page.length < pageSize) {
            return collected
        }
    }
    return collected
}

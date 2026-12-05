/**
 * Walks offset/limit pages until a short page (or an optional page cap).
 * Setup, slug checks, and analytics totals must not stop at the first page (#953).
 * A cap keeps landing-page counts bounded on very large catalogs (#1437 review).
 */
export async function walkAllPages<T>(
    fetchPage: (offset: number, limit: number) => Promise<T[]>,
    pageSize: number,
    maxPages = Number.POSITIVE_INFINITY,
): Promise<T[]> {
    const collected: T[] = []
    let offset = 0

    for (let pageIndex = 0; pageIndex < maxPages; pageIndex += 1) {
        const page = await fetchPage(offset, pageSize)
        collected.push(...page)
        if (page.length < pageSize) {
            break
        }
        offset += page.length
    }

    return collected
}

/**
 * Collects every page of a catalog list. The public series/format endpoints gained a
 * 50-row default in #1194, so a consumer that needs the full catalog has to page
 * explicitly: request the maximum page size and stop on the first short page.
 */
export async function collectAllPages<T>(
    fetchPage: (offset: number, limit: number) => Promise<T[]>,
    pageSize: number,
): Promise<T[]> {
    const collected: T[] = []
    for (let offset = 0; ; offset += pageSize) {
        const page = await fetchPage(offset, pageSize)
        collected.push(...page)
        if (page.length < pageSize) {
            return collected
        }
    }
}

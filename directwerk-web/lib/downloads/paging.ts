/**
 * Next `offset` for the subscriber download library. The API pages entitlement candidates
 * before the fail-closed gate drops rows, so the cursor advances by the page size the
 * request asked for — never by the number of rows that came back (#1368 review).
 */
export function nextDownloadOffset(currentOffset: number, pageSize: number): number {
    return currentOffset + pageSize
}

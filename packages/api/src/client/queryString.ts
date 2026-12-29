type QueryValue = string | number | boolean | null | undefined

/** Serializes explicit query keys as `?…`, or `''` when none remain. Skips `undefined`, `null`, and `false`. */
export function toQueryString(params: Record<string, QueryValue>): string {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== false) {
            search.set(key, String(value))
        }
    }
    // URLSearchParams.size is Safari 17+; studio supports 16.4, where it is undefined and
    // the query was silently dropped (#1451).
    const serialized = search.toString()
    return serialized.length > 0 ? `?${serialized}` : ''
}

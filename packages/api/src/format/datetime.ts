/**
 * Locale and timezone are pinned so server-rendered HTML and client hydration
 * produce byte-identical strings. A bare `toLocaleString()` would format with
 * the Node locale/timezone on the server and the visitor's on the client,
 * causing a hydration mismatch (and a visible date flash) on every SSR page.
 * The product is German-first, so dates display in the publisher's timezone.
 */
const DATE_TIME_FORMATS = new Map<string, Intl.DateTimeFormat>()

function dateTimeFormat(locale: string): Intl.DateTimeFormat {
    let format = DATE_TIME_FORMATS.get(locale)
    if (format === undefined) {
        format = new Intl.DateTimeFormat(locale, {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'Europe/Berlin',
        })
        DATE_TIME_FORMATS.set(locale, format)
    }
    return format
}

export interface FormatPublishedAtOptions {
    locale?: string
    nullLabel?: string
}

/**
 * Formats a publication date for display.
 *
 * @param value - The date string to format, or `null` when no date is available
 * @returns The localized date and time, `"Unbekanntes Datum"` for `null`, or the original string when it is invalid
 */
export function formatPublishedAt(value: string | null, options: FormatPublishedAtOptions = {}): string {
    if (value === null) {
        return options.nullLabel ?? 'Unbekanntes Datum'
    }
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return value
    }
    return dateTimeFormat(options.locale ?? 'de-DE').format(date)
}

/**
 * Formats a timestamp for display.
 *
 * @param value - The timestamp value to format
 * @returns A localized date/time string, the original value when parsing fails, or `—` when no value is provided
 */
export function formatTimestamp(value: string | null | undefined): string {
    if (value === null || value === undefined) {
        return '—'
    }
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return value
    }
    return dateTimeFormat('de-DE').format(date)
}

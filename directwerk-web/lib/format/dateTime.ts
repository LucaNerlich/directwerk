import {formatPublishedAt as formatSharedPublishedAt} from '@directwerk/api/format/datetime'

import type {Locale} from '@/lib/i18n/config'
import type {Dictionary} from '@/lib/i18n/dictionary'

/** Localized publication date; the raw string when unparsable, a label for `null`. */
export function formatPublishedAt(
    value: string | null,
    lang: Locale,
    format: Dictionary['format'],
): string {
    return formatSharedPublishedAt(value, {locale: lang === 'en' ? 'en-GB' : 'de-DE', nullLabel: format.unknownDate})
}

import {formatMoney as formatSharedMoney} from '@directwerk/api/format/money'
import type {BillingInterval} from '@directwerk/api/types'

import type {Locale} from '@/lib/i18n/config'
import type {Dictionary} from '@/lib/i18n/dictionary'

const NUMBER_LOCALES: Record<Locale, string> = {
    de: 'de-DE',
    en: 'en-GB',
}

/** Localized price label including billing interval; `format.priceFollows` when no price is set. */
export function formatMoney(
    priceCents: number | null | undefined,
    currency: string | null | undefined,
    interval: BillingInterval | string | null | undefined,
    lang: Locale,
    format: Dictionary['format'],
): string {
    return formatSharedMoney(priceCents, currency, interval, {
        locale: NUMBER_LOCALES[lang],
        nullLabel: format.priceFollows,
        intervalSuffixes: {MONTH: format.perMonth, YEAR: format.perYear, ONE_TIME: format.oneTime},
    })
}

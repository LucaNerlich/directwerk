import type {BillingInterval} from '../types'

export interface FormatMoneyOptions {
    nullLabel?: string
    locale?: string
    intervalSuffixes?: Partial<Record<BillingInterval, string>>
}

function formatCurrencyCents(priceCents: number, currency: string | null | undefined, locale: string): string {
    const code =
        typeof currency === 'string' && /^[A-Za-z]{3}$/.test(currency)
            ? currency.toUpperCase()
            : 'EUR'
    try {
        return new Intl.NumberFormat(locale, {
            style: 'currency',
            currency: code,
        }).format(priceCents / 100)
    } catch {
        return new Intl.NumberFormat(locale, {
            style: 'currency',
            currency: 'EUR',
        }).format(priceCents / 100)
    }
}

export function formatMoney(
    priceCents: number | null | undefined,
    currency: string | null | undefined,
    interval?: BillingInterval | string | null,
    options: FormatMoneyOptions = {},
): string {
    const nullLabel = options.nullLabel ?? 'Kein Preis'
    if (
        priceCents === null ||
        priceCents === undefined ||
        typeof priceCents !== 'number' ||
        !Number.isFinite(priceCents)
    ) {
        return nullLabel
    }
    const amount = formatCurrencyCents(priceCents, currency, options.locale ?? 'de-DE')
    const suffixes = options.intervalSuffixes
    if (interval === 'MONTH') {
        return `${amount}${suffixes?.MONTH ?? ' / Monat'}`
    }
    if (interval === 'YEAR') {
        return `${amount}${suffixes?.YEAR ?? ' / Jahr'}`
    }
    if (interval === 'ONE_TIME') {
        return `${amount}${suffixes?.ONE_TIME ?? ' einmalig'}`
    }
    return amount
}

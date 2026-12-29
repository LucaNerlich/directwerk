'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {usePathname, useSearchParams} from 'next/navigation'

import {ButtonLink} from '@directwerk/ui/components/button'
import {writeLocaleCookie} from '@directwerk/ui/lib/i18n'

import {LOCALE_COOKIE, type Locale, locales} from '@/lib/i18n/config'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {swapLocalePath} from '@/lib/i18n/paths'

function persistLocale(lang: Locale): void {
    writeLocaleCookie(LOCALE_COOKIE, lang)
}

export default function LanguageSwitcher({
    layout = 'compact',
}: {
    /** Compact inline DE/EN for the desktop header; full-width row for the mobile sheet. */
    layout?: 'compact' | 'row'
}): React.JSX.Element {
    const pathname = usePathname()
    // Keep ?returnTo / ?buy / ?setup while switching language. The router is the source of
    // truth: the header stays mounted across client navigation, so a mount-time window read
    // would go stale (#1093 review).
    const searchParams = useSearchParams()
    const search = searchParams.toString()
    const lang = useLocale()
    const dictionary = useDictionary()

    if (layout === 'row') {
        return (
            <div
                className={style({display: 'flex', minHeight: 44, width: 'full', flexDirection: 'column', gap: 4})}
                role="navigation"
                aria-label={dictionary.nav.language}
            >
                <span className={style({paddingX: 8, font: 'ui-xs', fontWeight: 'medium', color: 'neutral-subdued'})}>
                    {dictionary.nav.language}
                </span>
                <div className={style({display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4})}>
                    {locales.map((locale) => {
                        const label =
                            locale === 'de'
                                ? dictionary.nav.languageDe
                                : dictionary.nav.languageEn
                        const href = `${swapLocalePath(pathname, locale)}${search ? `?${search}` : ''}`
                        const isActive = locale === lang
                        return (
                            <ButtonLink
                                aria-current={isActive ? 'true' : undefined}
                                className={style({width: 'full', justifyContent: 'center'}) + ' dw-control-44'}
                                href={href}
                                hrefLang={locale}
                                key={locale}
                                onClick={() => {
                                    persistLocale(locale)
                                }}
                                variant={isActive ? 'secondary' : 'ghost'}
                            >
                                {label}
                            </ButtonLink>
                        )
                    })}
                </div>
            </div>
        )
    }

    return (
        <div
            className={style({display: 'flex', alignItems: 'center', gap: 4, font: 'body-sm'})}
            role="navigation"
            aria-label={dictionary.nav.language}
        >
            {locales.map((locale) => {
                const label =
                    locale === 'de' ? dictionary.nav.languageDe : dictionary.nav.languageEn
                const href = `${swapLocalePath(pathname, locale)}${search ? `?${search}` : ''}`
                const isActive = locale === lang
                return (
                    <Link
                        key={locale}
                        href={href}
                        hrefLang={locale}
                        className={style({
                            textDecoration: 'none',
                            color: {default: 'neutral-subdued', isActive: 'neutral'},
                            fontWeight: {default: 'normal', isActive: 'bold'},
                        })({isActive})}
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => {
                            persistLocale(locale)
                        }}
                    >
                        {label}
                    </Link>
                )
            }).flatMap((node, index) =>
                index === 0
                    ? [node]
                    : [
                          <span key={`sep-${index}`} className={style({color: 'neutral-subdued'})} aria-hidden>
                              /
                          </span>,
                          node,
                      ],
            )}
        </div>
    )
}

'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {usePathname} from 'next/navigation'
import {useEffect, useState} from 'react'

import ButtonLink from '@/components/ButtonLink'
import {Button} from '@directwerk/ui/components/button'

import {useLocale} from '@/components/i18n/LocaleProvider'
import {locales, type Locale} from '@/lib/i18n/config'
import {hrefFor, stripLangPrefix, swapLangPath} from '@/lib/i18n/pathname'
import {DOCS_URL} from '@/lib/marketing/constants'

const developerLinkStyle = style({
    borderRadius: 'full',
    paddingX: 12,
    paddingY: 8,
    fontSize: 'body-sm',
    fontWeight: 'medium',
    textDecoration: 'none',
    transition: 'colors',
    backgroundColor: {default: 'transparent', isActive: 'accent'},
    color: {default: 'neutral-subdued', isActive: 'white'},
    boxShadow: {default: 'none', isActive: 'elevated'},
})
const developerMobileLinkStyle = style({
    display: 'flex',
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 'xl',
    paddingX: 12,
    paddingY: 8,
    transition: 'colors',
    textDecoration: 'none',
    backgroundColor: {default: 'transparent', isActive: 'accent'},
    color: {default: 'neutral', isActive: 'white'},
    fontWeight: {default: 'normal', isActive: 'bold'},
})
const developerDescriptionStyle = style({
    fontSize: 'ui-xs',
    color: {default: 'neutral-subdued', isActive: 'white'},
})


function LogoMark(): React.JSX.Element {
    return (
        <span
            aria-hidden="true"
            className={style({display: 'grid', size: 36, flexShrink: 0, placeItems: 'center', borderRadius: 'xl', backgroundColor: 'accent', color: 'white', boxShadow: 'elevated'})}
        >
            <svg
                className={style({height: 16, width: 16})}
                fill="currentColor"
                viewBox="0 0 16 16"
            >
                <rect height="6" rx="1" width="2.4" x="0.8" y="5" />
                <rect height="12" rx="1" width="2.4" x="4.6" y="2" />
                <rect height="8" rx="1" width="2.4" x="8.4" y="4" />
                <rect height="5" rx="1" width="2.4" x="12.2" y="5.5" />
            </svg>
        </span>
    )
}

function ExternalIcon({className}: {className?: string}): React.JSX.Element {
    return (
        <svg
            aria-hidden="true"
            className={className}
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
        >
            <path d="M7 17 17 7" />
            <path d="M8 7h9v9" />
        </svg>
    )
}

function Brand({
    homeHref,
    ariaLabel,
    tagline,
    alphaChip,
}: {
    homeHref: string
    ariaLabel: string
    tagline: string
    alphaChip: string
}): React.JSX.Element {
    return (
        <Link
            aria-label={ariaLabel}
            className={style({display: 'flex', minWidth: 0, alignItems: 'center', gap: 8, borderRadius: 'lg'})}
            href={homeHref}
        >
            <LogoMark />
            <span className={style({display: 'flex', minWidth: 0, flexDirection: 'column'})}>
                <span className={style({truncate: true, fontSize: 'ui-xs', fontWeight: 'bold'})}>
                    Directwerk
                </span>
                <span className={style({marginTop: 4, fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                    {tagline}
                </span>
            </span>
            <span className={style({display: {default: 'none', sm: 'inline-block'}, marginStart: 4, borderRadius: 'full', paddingX: 8, paddingY: 2, fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'}) + ' dw-glass-chip'}>
                {alphaChip}
            </span>
        </Link>
    )
}

function LanguageSwitcher({
    lang,
    label,
    labels,
    onSelect,
}: {
    lang: Locale
    label: string
    labels: Record<Locale, string>
    onSelect: (next: Locale) => void
}): React.JSX.Element {
    const pathname = usePathname()

    return (
        <div
            aria-label={label}
            className={style({display: 'flex', alignItems: 'center', gap: 2, borderRadius: 'full', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', padding: 2, fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase'})}
            role="group"
        >
            {locales.map((locale) => {
                const active = locale === lang
                const href = swapLangPath(pathname, locale)
                return (
                    <Link
                        aria-current={active ? 'true' : undefined}
                        className={style({
                            borderRadius: 'full',
                            paddingX: 8,
                            paddingY: 4,
                            transition: 'colors',
                            textDecoration: 'none',
                            backgroundColor: {default: 'transparent', isActive: 'accent'},
                            color: {default: 'neutral-subdued', isActive: 'white'},
                        })({isActive: active})}
                        href={href}
                        key={locale}
                        lang={locale}
                        onClick={() => {
                            onSelect(locale)
                        }}
                    >
                        {locale.toUpperCase()}
                        <span className="sr-only">{labels[locale]}</span>
                    </Link>
                )
            })}
        </div>
    )
}

export default function MarketingHeader(): React.JSX.Element {
    const pathname = usePathname()
    const {lang, dictionary, setLocalePreference} = useLocale()
    const copy = dictionary.header
    const [scrolled, setScrolled] = useState(false)
    const [open, setOpen] = useState(false)

    useEffect(() => {
        const onScroll = (): void => {
            setScrolled(window.scrollY > 8)
        }
        onScroll()
        window.addEventListener('scroll', onScroll, {passive: true})
        return () => {
            window.removeEventListener('scroll', onScroll)
        }
    }, [])

    useEffect(() => {
        setOpen(false)
    }, [pathname])

    useEffect(() => {
        if (!open) {
            return
        }
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === 'Escape') {
                setOpen(false)
            }
        }
        window.addEventListener('keydown', onKey)
        return () => {
            window.removeEventListener('keydown', onKey)
        }
    }, [open])

    const pathWithoutLang = stripLangPrefix(pathname)
    const isDevelopers = pathWithoutLang === '/developers' || pathWithoutLang.startsWith('/developers/')
    const homeHref = hrefFor(lang, '/')
    const developersHref = hrefFor(lang, '/developers')
    const contactHref = hrefFor(lang, '/#contact')

    return (
        <>
            <div className={style({backgroundColor: 'accent', color: 'white'})}>
                <div className={style({display: 'flex', minHeight: 36, alignItems: 'center', justifyContent: 'center', gap: 8, paddingY: 4, textAlign: 'center', fontSize: 'body-sm'}) + ' marketing-container'}>
                    <span
                        aria-hidden="true"
                        className={style({display: {default: 'none', sm: 'inline-block'}, size: 6, borderRadius: 'full', opacity: 0.7})}
                    />
                    <p className={style({truncate: true})}>{copy.announcement}</p>
                    <Link
                        className={style({flexShrink: 0, fontWeight: 'bold', textDecoration: 'underline'})}
                        href={contactHref}
                    >
                        {copy.announcementCta}
                    </Link>
                </div>
            </div>
            <header
                className={style({
                    position: 'sticky',
                    top: 0,
                    zIndex: 40,
                    borderBottomWidth: 1,
                    borderStyle: 'solid',
                    borderColor: 'gray-200',
                    boxShadow: {default: 'none', isScrolled: 'elevated'},
                })({isScrolled: scrolled}) + ' marketing-header'}
            >
                <div className={style({display: 'flex', height: 64, alignItems: 'center', gap: 12}) + ' marketing-container'}>
                    <Brand
                        alphaChip={copy.alphaChip}
                        ariaLabel={copy.homeAriaLabel}
                        homeHref={homeHref}
                        tagline={copy.tagline}
                    />
                    <nav
                        aria-label={copy.mainNavAria}
                        className={style({marginX: 'auto', display: {default: 'none', lg: 'flex'}, alignItems: 'center', gap: 2, borderRadius: 'full', padding: 4}) + ' dw-glass-chip'}
                    >
                        {copy.platformLinks.map((item) => (
                            <Link
                                className={style({borderRadius: 'full', paddingX: 12, paddingY: 8, fontSize: 'body-sm', fontWeight: 'medium', color: 'neutral-subdued', transition: 'colors'})}
                                href={hrefFor(lang, item.href)}
                                key={item.href}
                            >
                                {item.label}
                            </Link>
                        ))}
                        <Link
                            aria-current={isDevelopers ? 'page' : undefined}
                            className={developerLinkStyle({isActive: isDevelopers})}
                            href={developersHref}
                        >
                            {copy.developers}
                        </Link>
                        <span
                            aria-hidden="true"
                            className={style({marginX: 4, height: 16, width: 0, backgroundColor: 'transparent-black-100'})}
                        />
                        <a
                            className={style({display: 'flex', alignItems: 'center', gap: 4, borderRadius: 'full', paddingX: 12, paddingY: 8, fontSize: 'body-sm', fontWeight: 'medium', color: 'neutral-subdued', transition: 'colors'})}
                            href={DOCS_URL}
                            rel="noopener noreferrer"
                            target="_blank"
                        >
                            {copy.docs}
                            <ExternalIcon className={style({size: 14, opacity: 0.7})} />
                        </a>
                    </nav>
                    <div className={style({marginStart: {default: 'auto', lg: 0}, display: {default: 'none', md: 'flex'}, flexShrink: 0, alignItems: 'center', gap: 8})}>
                        <LanguageSwitcher
                            label={dictionary.language.switchLabel}
                            labels={{de: dictionary.language.de, en: dictionary.language.en}}
                            lang={lang}
                            onSelect={setLocalePreference}
                        />
                        <ButtonLink href={contactHref}>
                            {copy.cta}
                        </ButtonLink>
                    </div>
                    <Button
                        aria-controls="marketing-mobile-nav"
                        aria-expanded={open}
                        aria-label={open ? copy.closeMenu : copy.openMenu}
                        className={style({marginStart: 'auto', display: {default: 'flex', lg: 'none'}})}
                        onClick={() => {
                            setOpen((value) => !value)
                        }}
                        size="icon"
                        variant="outline"
                    >
                        <svg
                            aria-hidden="true"
                            className={style({size: 20})}
                            fill="none"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeWidth="2"
                            viewBox="0 0 24 24"
                        >
                            {open ? (
                                <path d="M6 6l12 12M18 6 6 18" />
                            ) : (
                                <path d="M4 7h16M4 12h16M4 17h16" />
                            )}
                        </svg>
                    </Button>
                </div>
                {open ? (
                    <div
                        className={style({borderTopWidth: 1, borderStyle: 'solid', borderColor: 'gray-200', display: {default: 'block', lg: 'none'}}) + ' dw-glass'}
                        id="marketing-mobile-nav"
                    >
                        <nav
                            aria-label={copy.mobileNavAria}
                            className={style({display: 'grid', gap: 24, paddingY: 20}) + ' marketing-container marketing-mobile-panel'}
                        >
                            <div className={style({display: 'flex', justifyContent: 'end'})}>
                                <LanguageSwitcher
                                    label={dictionary.language.switchLabel}
                                    labels={{
                                        de: dictionary.language.de,
                                        en: dictionary.language.en,
                                    }}
                                    lang={lang}
                                    onSelect={setLocalePreference}
                                />
                            </div>
                            <div>
                                <p className={style({paddingX: 4, fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                                    {copy.platformGroup}
                                </p>
                                <ul className={style({marginTop: 8, display: 'grid', gap: 4})}>
                                    {copy.platformLinks.map((item) => (
                                        <li key={item.href}>
                                            <Link
                                                className={style({display: 'flex', minHeight: 44, alignItems: 'center', justifyContent: 'space-between', gap: 12, borderRadius: 'xl', paddingX: 12, paddingY: 8, transition: 'colors', textDecoration: 'none'})}
                                                href={hrefFor(lang, item.href)}
                                                onClick={() => {
                                                    setOpen(false)
                                                }}
                                            >
                                                <span className={style({fontSize: 'ui-xs', fontWeight: 'medium'})}>
                                                    {item.label}
                                                </span>
                                                <span className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                                                    {item.description}
                                                </span>
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div>
                                <p className={style({paddingX: 4, fontSize: 'ui-xs', fontWeight: 'bold', textTransform: 'uppercase', color: 'neutral-subdued'})}>
                                    {copy.developersGroup}
                                </p>
                                <ul className={style({marginTop: 8, display: 'grid', gap: 4})}>
                                    <li>
                                        <Link
                                            aria-current={isDevelopers ? 'page' : undefined}
                                            className={developerMobileLinkStyle({isActive: isDevelopers})}
                                            href={developersHref}
                                            onClick={() => {
                                                setOpen(false)
                                            }}
                                        >
                                            <span className={style({fontSize: 'ui-xs', fontWeight: 'medium'})}>
                                                {copy.developers}
                                            </span>
                                            <span className={developerDescriptionStyle({isActive: isDevelopers})}>
                                                {copy.developersDescription}
                                            </span>
                                        </Link>
                                    </li>
                                    <li>
                                        <a
                                            className={style({display: 'flex', minHeight: 44, alignItems: 'center', justifyContent: 'space-between', gap: 12, borderRadius: 'xl', paddingX: 12, paddingY: 8, transition: 'colors'})}
                                            href={DOCS_URL}
                                            rel="noopener noreferrer"
                                            target="_blank"
                                        >
                                            <span className={style({display: 'flex', alignItems: 'center', gap: 4, fontSize: 'ui-xs', fontWeight: 'medium'})}>
                                                {copy.docs}
                                                <ExternalIcon className={style({size: 14, opacity: 0.7})} />
                                            </span>
                                            <span className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                                                {copy.docsDescription}
                                            </span>
                                        </a>
                                    </li>
                                </ul>
                            </div>
                            <ButtonLink
                                className={style({width: 'full'})}
                                href={contactHref}
                                onClick={() => {
                                    setOpen(false)
                                }}
                                size="lg"
                            >
                                {copy.cta}
                            </ButtonLink>
                        </nav>
                    </div>
                ) : null}
            </header>
        </>
    )
}

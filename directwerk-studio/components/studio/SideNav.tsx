'use client'

import {style} from '@react-spectrum/s2/style' with {type: 'macro'}
import ChevronDown from '@react-spectrum/s2/icons/ChevronDown'
import ChevronUp from '@react-spectrum/s2/icons/ChevronUp'
import {useEffect, useState} from 'react'

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useActiveDesk} from '@/lib/studio/useActiveDesk'
import {
    buildPodcastDeskNav,
    buildVerwaltungSections,
    buildWriteDeskNav,
    type NavigationItem,
} from '@/lib/studio/navigation'
import {stripLangPrefix} from '@/lib/i18n/paths'
import type {SiteConfig} from '@directwerk/api/types'
import {useOptionalMe} from '@/lib/auth/MeProvider'
import {usePathname} from 'next/navigation'

const linkStyle = style({
    display: 'flex',
    minHeight: 36,
    width: 'full',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderRadius: 'default',
    paddingX: 8,
    paddingY: 4,
    font: 'body-sm',
    outlineStyle: 'none',
    textDecoration: 'none',
    color: {
        default: 'neutral',
        isActive: 'neutral',
    },
    backgroundColor: {
        default: 'transparent',
        isActive: 'neutral-subtle',
    },
    fontWeight: {
        default: 'normal',
        isActive: 'bold',
    },
})
const groupStyle = style({display: 'flex', flexDirection: 'column', gap: 4})
const groupLabel = style({
    paddingX: 8,
    paddingTop: 8,
    font: 'detail-sm',
    fontWeight: 'bold',
    color: 'neutral-subdued',
    textTransform: 'uppercase',
})
const separator = style({height: 1, marginY: 8, backgroundColor: 'gray-200'})
const labelText = style({truncate: true})

function isActivePath(pathname: string, href: string): boolean {
    const path = stripLangPrefix(pathname)
    if (href === '/') return path === '/'
    if (href === '/settings') return path === '/settings' || path.startsWith('/settings/')
    if (href === '/media') {
        return path === '/media' || path.startsWith('/media/') || path === '/bonus' || path.startsWith('/bonus/')
    }
    if (href === '/manage') {
        if (path.startsWith('/manage/categories')) return false
        return path === '/manage' || path.startsWith('/manage/')
    }
    if (href === '/write' || href === '/podcast') return path === href
    return path === href || path.startsWith(`${href}/`)
}

function NavLink({href, label, active}: {href: string; label: string; active: boolean}) {
    return (
        <LocaleLink
            aria-current={active ? 'page' : undefined}
            className={linkStyle({isActive: active}) + ' dw-focus-ring'}
            href={href}
            title={label}
        >
            <span className={labelText}>{label}</span>
        </LocaleLink>
    )
}

function NavigationGroup({
    label,
    items,
    pathname,
}: {
    label?: string
    items: NavigationItem[]
    pathname: string
}) {
    return (
        <div className={groupStyle}>
            {label !== undefined ? <p className={groupLabel}>{label}</p> : null}
            {items.map((item) => (
                <NavLink
                    active={isActivePath(pathname, item.href)}
                    href={item.href}
                    key={`${item.href}-${item.label}`}
                    label={item.label}
                />
            ))}
        </div>
    )
}

function isSecondaryActive(pathname: string, items: NavigationItem[]): boolean {
    return items.some((item) => isActivePath(pathname, item.href))
}

function MoreGroup({
    open,
    onToggle,
    items,
    pathname,
    dict,
}: {
    open: boolean
    onToggle: () => void
    items: NavigationItem[]
    pathname: string
    dict: ReturnType<typeof useDictionary>
}) {
    return (
        <div className={groupStyle}>
            <button
                aria-expanded={open}
                aria-label={dict.nav.more}
                className={linkStyle({isActive: false}) + ' dw-focus-ring'}
                onClick={onToggle}
                title={dict.nav.more}
                type="button"
            >
                <span className={labelText}>{dict.nav.more}</span>
                {open ? (
                    <ChevronUp aria-hidden="true" UNSAFE_style={{width: 16, height: 16}} />
                ) : (
                    <ChevronDown aria-hidden="true" UNSAFE_style={{width: 16, height: 16}} />
                )}
            </button>
            {open
                ? items.map((item) => (
                      <NavLink
                          active={isActivePath(pathname, item.href)}
                          href={item.href}
                          key={item.href}
                          label={item.label}
                      />
                  ))
                : null}
        </div>
    )
}

export default function SideNav({config}: {config: SiteConfig}) {
    const pathname = usePathname()
    const me = useOptionalMe()
    const dict = useDictionary()
    const activeDesk = useActiveDesk(config)
    const verwaltungSections = buildVerwaltungSections(config, me, dict)
    const path = stripLangPrefix(pathname)

    const writeNav = buildWriteDeskNav(config, dict, {collapseSecondary: true})
    const podcastNav = buildPodcastDeskNav(config, dict, {collapseSecondary: true})

    const writeSecondaryOpen = isSecondaryActive(path, writeNav.secondary)
    const podcastSecondaryOpen = isSecondaryActive(path, podcastNav.secondary)
    const [writeMoreOpen, setWriteMoreOpen] = useState(writeSecondaryOpen)
    const [podcastMoreOpen, setPodcastMoreOpen] = useState(podcastSecondaryOpen)
    useEffect(() => {
        if (writeSecondaryOpen) setWriteMoreOpen(true)
    }, [writeSecondaryOpen])

    useEffect(() => {
        if (podcastSecondaryOpen) setPodcastMoreOpen(true)
    }, [podcastSecondaryOpen])

    const showDeskZone = activeDesk === 'WRITE' || activeDesk === 'PODCAST'
    const showVerwaltung = verwaltungSections.length > 0

    return (
        <nav aria-label={dict.nav.ariaMain} className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
            {activeDesk === 'WRITE' ? (
                <>
                    <NavigationGroup
                        items={writeNav.primary}
                        label={dict.nav.write.label}
                        pathname={pathname}
                    />
                    {writeNav.secondary.length > 0 ? (
                        <MoreGroup
                            dict={dict}
                            items={writeNav.secondary}
                            onToggle={() => setWriteMoreOpen((open) => !open)}
                            open={writeMoreOpen}
                            pathname={pathname}
                        />
                    ) : null}
                </>
            ) : null}
            {activeDesk === 'PODCAST' ? (
                <>
                    <NavigationGroup
                        items={podcastNav.primary}
                        label={dict.nav.podcast.label}
                        pathname={pathname}
                    />
                    {podcastNav.secondary.length > 0 ? (
                        <MoreGroup
                            dict={dict}
                            items={podcastNav.secondary}
                            onToggle={() => setPodcastMoreOpen((open) => !open)}
                            open={podcastMoreOpen}
                            pathname={pathname}
                        />
                    ) : null}
                </>
            ) : null}
            {showDeskZone && showVerwaltung ? <div className={separator} role="separator" /> : null}
            {showVerwaltung
                ? verwaltungSections.map((section) => (
                      <NavigationGroup
                          items={section.items}
                          key={section.label ?? section.items[0]?.href}
                          label={section.label}
                          pathname={pathname}
                      />
                  ))
                : null}
        </nav>
    )
}

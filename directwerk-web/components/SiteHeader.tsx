'use client'
import ButtonLink from '@/components/ButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {usePathname, useRouter} from 'next/navigation'
import {useState, type ReactNode} from 'react'

import {Button} from '@directwerk/ui/components/button'
import SiteShell from '@directwerk/ui/components/layout/site-shell'

import BrandLogo from '@/components/BrandLogo'
import {HeaderSearchButton, HeaderSearchDialog} from '@/components/HeaderSearch'
import LanguageSwitcher from '@/components/LanguageSwitcher'
import ModeToggle from '@/components/mode-toggle'
import SiteFooter from '@/components/SiteFooter'
import {clearSessionTokens, invalidatePendingRefresh} from '@/lib/auth/session'
import {useSubscriberAuth} from '@/lib/auth/useSubscriberAuth'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath, stripLocalePrefix} from '@/lib/i18n/paths'
import {getWebClientTenantHost} from '@/lib/tenant/clientHost'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'

interface NavItem {
    href: string
    label: string
    module?: string
    modules?: readonly string[]
    requiresAuth?: boolean
}

const mobileActionClass = style({minHeight: 44, width: 'full', justifyContent: 'start'})
const navLinkClass = style({minHeight: 44, justifyContent: 'start'})

export default function SiteHeader({
    children,
}: {
    children: ReactNode
}): React.JSX.Element {
    const config = useSiteConfig()
    const pathname = usePathname()
    const barePath = stripLocalePrefix(pathname)
    const router = useRouter()
    const lang = useLocale()
    const dictionary = useDictionary()
    const {isAuthenticated} = useSubscriberAuth()
    const [isLoggingOut, setIsLoggingOut] = useState(false)
    const [menuOpen, setMenuOpen] = useState(false)
    const brand = config.branding.siteTitle ?? config.tenant.name
    const href = (path: string) => localizedPath(lang, path)

    const navItems: readonly NavItem[] = [
        {href: '/episodes', label: dictionary.nav.podcast, module: 'PODCAST'},
        {href: '/articles', label: dictionary.nav.articles, module: 'DIGITAL_CONTENT'},
        {href: '/pricing', label: dictionary.nav.pricing, module: 'SUBSCRIPTION'},
        {
            href: '/feeds',
            label: dictionary.nav.feeds,
            modules: ['PODCAST_RSS', 'ARTICLE_RSS'],
        },
        {
            href: '/downloads',
            label: dictionary.nav.downloads,
            module: 'BONUS_CONTENT',
            requiresAuth: true,
        },
        {href: '/account', label: dictionary.nav.account},
    ]

    async function handleLogout(): Promise<void> {
        setIsLoggingOut(true)
        // Abort an in-flight refresh before the server clears the cookies; a late refresh
        // response would otherwise write a rotated cookie and restore the session (#1197).
        invalidatePendingRefresh()
        try {
            await fetch('/api/auth/logout', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Tenant-Host': getWebClientTenantHost(),
                },
                body: '{}',
            })
        } catch {
            // Ignore — clear local session regardless.
        }
        clearSessionTokens()
        router.replace(href('/login'))
    }

    const items = navItems.filter((item) => {
        if (item.requiresAuth === true && !isAuthenticated) {
            return false
        }
        if (item.modules !== undefined) {
            return item.modules.some((moduleKey) =>
                config.enabledModules.includes(moduleKey),
            )
        }
        if (item.module === undefined) {
            return true
        }
        return (
            config.enabledModules.includes(item.module) ||
            (item.module === 'DIGITAL_CONTENT' &&
                config.enabledModules.includes('PODCAST'))
        )
    })

    const dismissMenu = () => {
        setMenuOpen(false)
    }

    function renderNavLinks(keyPrefix: string): ReactNode {
        return items.map((item) => {
            const isActive = barePath === item.href || barePath.startsWith(`${item.href}/`)
            const label =
                item.href === '/account' && isAuthenticated
                    ? dictionary.nav.myAccount
                    : item.label
            return (
                <ButtonLink
                    aria-current={isActive ? 'page' : undefined}
                    className={keyPrefix === 'mobile' ? mobileActionClass : navLinkClass}
                    href={href(item.href)}
                    key={`${keyPrefix}:${item.href}`}
                    onClick={dismissMenu}
                    variant={isActive ? 'secondary' : 'ghost'}
                >
                    {label}
                </ButtonLink>
            )
        })
    }

    const accountActions = isAuthenticated ? (
        <>
            <ButtonLink
                className={mobileActionClass}
                href={href('/account')}
                onClick={dismissMenu}
                size={'sm'}
                variant={'ghost'}
            >
                {dictionary.nav.myAccount}
            </ButtonLink>
            <Button
                type="button"
                variant="outline"
                className={mobileActionClass}
                disabled={isLoggingOut}
                onClick={() => {
                    dismissMenu()
                    void handleLogout()
                }}
            >
                {isLoggingOut ? dictionary.nav.logoutPending : dictionary.nav.logout}
            </Button>
        </>
    ) : (
        <>
            <ButtonLink
                className={mobileActionClass}
                href={href('/register')}
                onClick={dismissMenu}
                variant={'ghost'}
            >
                {dictionary.nav.register}
            </ButtonLink>
            <ButtonLink
                aria-current={barePath === '/login' ? 'page' : undefined}
                className={mobileActionClass}
                href={href('/login')}
                onClick={dismissMenu}
                variant={'outline'}
            >
                {dictionary.nav.login}
            </ButtonLink>
        </>
    )

    const desktopActions = (
        <>
            <HeaderSearchButton />
            <ModeToggle />
            <LanguageSwitcher />
            {isAuthenticated ? (
                <>
                    <ButtonLink href={href('/account')} variant={'ghost'} size={'sm'}>
                        {dictionary.nav.myAccount}
                    </ButtonLink>
                    <Button
                        type="button"
                        variant="outline"
                        disabled={isLoggingOut}
                        onClick={() => {
                            void handleLogout()
                        }}
                    >
                        {isLoggingOut ? dictionary.nav.logoutPending : dictionary.nav.logout}
                    </Button>
                </>
            ) : (
                <>
                    <ButtonLink href={href('/register')} variant={'ghost'} size={'sm'}>
                        {dictionary.nav.register}
                    </ButtonLink>
                    <ButtonLink href={href('/login')}
                        aria-current={barePath === '/login' ? 'page' : undefined} variant={'outline'}>
                        {dictionary.nav.login}
                    </ButtonLink>
                </>
            )}
        </>
    )

    const mobileActions = (
        <>
            <HeaderSearchButton
                showLabel
                onOpen={() => {
                    setMenuOpen(false)
                }}
            />
            <ModeToggle showLabel />
            <LanguageSwitcher layout="row" />
            {accountActions}
        </>
    )

    return (
        <SiteShell
            className="dw-web-shell"
            brand={
                <Link className={style({display: 'flex', minWidth: 0, alignItems: 'center', gap: 8, minHeight: 44})} href={href('/')}>
                    <BrandLogo
                        className={style({maxHeight: 32})}
                        logoUrl={config.branding.logoUrl}
                        name={brand}
                    />
                    <span className={style({truncate: true, font: 'heading-sm', fontWeight: 'bold', color: 'neutral'})}>
                        {brand}
                    </span>
                </Link>
            }
            navigation={renderNavLinks('desktop')}
            mobileNavigation={renderNavLinks('mobile')}
            actions={desktopActions}
            mobileActions={mobileActions}
            navigationOpen={menuOpen}
            onNavigationOpenChange={setMenuOpen}
            navigationCloseSignal={pathname}
            skipLinkLabel={dictionary.nav.skipToContent}
            navigationTriggerLabel={dictionary.nav.menuOpen}
            navigationLabel={dictionary.nav.navigation}
            closeLabel={dictionary.common.close}
        >
            <HeaderSearchDialog />
            {children}
            <SiteFooter />
        </SiteShell>
    )
}

'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {usePathname, useRouter} from 'next/navigation'
import {useEffect, useState, type ReactNode} from 'react'

import {Button} from '@directwerk/ui/components/button'
import AppShell from '@directwerk/ui/components/layout/app-shell'

import AdminSideNav from '@/components/AdminSideNav'
import {getAccessToken, subscribeToTokenStore} from '@/lib/auth/tokenStore'
import {clearSessionTokens, invalidatePendingRefresh} from '@/lib/auth/session'
import {clearTenantSessionTokens, invalidatePendingTenantRefresh} from '@/lib/auth/tenantSession'

export default function Header({children}: {children: ReactNode}) {
    const pathname = usePathname()
    const router = useRouter()
    const [hasToken, setHasToken] = useState(false)
    const [isLoggingOut, setIsLoggingOut] = useState(false)
    const [logoutError, setLogoutError] = useState(false)

    useEffect(() => {
        setHasToken(getAccessToken() !== null)
        const unsubscribe = subscribeToTokenStore(() => {
            setHasToken(getAccessToken() !== null)
        })
        return unsubscribe
    }, [])

    // Only clear local state and navigate once the server has actually cleared the
    // httpOnly refresh cookies — otherwise a failed request silently resurrects the
    // session on the next visit.
    async function logout(): Promise<void> {
        setIsLoggingOut(true)
        setLogoutError(false)
        // Stop both refresh coordinators (platform and tenant) before asking the server to
        // clear the cookies: one that lands afterwards would write a rotated refresh cookie
        // and silently restore the identity (#1197).
        invalidatePendingRefresh()
        invalidatePendingTenantRefresh()
        try {
            const response = await fetch('/api/auth/logout', {
                method: 'POST',
                cache: 'no-store',
            })
            if (!response.ok) {
                setLogoutError(true)
                return
            }
            clearSessionTokens()
            clearTenantSessionTokens()
            router.replace('/login')
        } catch {
            setLogoutError(true)
        } finally {
            setIsLoggingOut(false)
        }
    }

    function goToLogin(): void {
        router.push('/login')
    }

    if (pathname === '/login' || pathname === '/imprint' || pathname === '/privacy') {
        return children
    }

    return (
        <AppShell
            navigationTriggerLabel="Open navigation"
            skipLinkLabel="Skip to content"
            collapseNavLabel="Collapse navigation"
            expandNavLabel="Expand navigation"
            mobileSidebarTitle="Sidebar"
            mobileSidebarDescription="Displays the mobile sidebar."
            closeLabel="Close"
            footer={
                <>
                {hasToken ? (
                    <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                        {logoutError ? (
                            <p className={style({fontSize: 'ui-xs', color: 'negative'})} role="alert">
                                Log out failed. Please try again.
                            </p>
                        ) : null}
                        <Button
                            className={style({width: 'full', justifyContent: 'start'})}
                            disabled={isLoggingOut}
                            onClick={() => {
                                void logout()
                            }}
                            type="button"
                            variant={logoutError ? 'destructive' : 'outline'}
                        >
                            {isLoggingOut ? 'Logging out…' : logoutError ? 'Retry log out' : 'Log out'}
                        </Button>
                    </div>
                ) : (
                    <Button
                        className={style({width: 'full', justifyContent: 'start'})}
                        onClick={goToLogin}
                        type="button"
                        variant="outline"
                    >
                        Log in
                    </Button>
                )}
                <nav aria-label="Legal" className={style({display: 'flex', gap: 16, paddingX: 4, paddingTop: 4, fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                    <Link className={style({textDecoration: 'underline'})} href="/imprint">
                        Imprint
                    </Link>
                    <Link className={style({textDecoration: 'underline'})} href="/privacy">
                        Privacy
                    </Link>
                </nav>
                </>
            }
            brand={
                <Link className={style({display: 'block', minWidth: 0})} href="/">
                    <span className={style({display: 'block', truncate: true, fontSize: 'body-sm', fontWeight: 'bold'})}>Directwerk</span>
                    <span className={style({display: 'block', fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                        Platform Admin
                    </span>
                </Link>
            }
            navigation={<AdminSideNav />}
            navigationCloseSignal={pathname}
        >
            {children}
        </AppShell>
    )
}

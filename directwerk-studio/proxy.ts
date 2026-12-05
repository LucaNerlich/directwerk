import type {NextRequest} from 'next/server'
import {NextResponse} from 'next/server'

import {createDirectwerkProxyHandler} from '@directwerk/api/proxy/directwerkProxy'

import {resolveLocalePreference} from '@directwerk/ui/lib/i18n'

import {createDirectwerkContentSecurityPolicy} from '../packages/next-config/createDirectwerkNextConfig'
import {defaultLocale, LOCALE_COOKIE, locales} from './lib/i18n/config'
import {pathHasLocalePrefix} from './lib/i18n/paths'

const handleDirectwerkProxy = createDirectwerkProxyHandler({
    buildContentSecurityPolicy: createDirectwerkContentSecurityPolicy,
})

function shouldSkipLocale(pathname: string): boolean {
    return (
        pathname.startsWith('/api') ||
        pathname.startsWith('/_next') ||
        pathname === '/favicon.ico'
    )
}

export function proxy(request: NextRequest) {
    const {pathname} = request.nextUrl

    if (!shouldSkipLocale(pathname) && !pathHasLocalePrefix(pathname)) {
        // Issue #545: cookie beats Accept-Language, then the default locale — the same
        // one policy every app uses.
        const locale = resolveLocalePreference(
            request.cookies.get(LOCALE_COOKIE)?.value,
            request.headers.get('accept-language'),
            locales,
            defaultLocale,
        )
        const url = request.nextUrl.clone()
        url.pathname =
            pathname === '/' ? `/${locale}` : `/${locale}${pathname.startsWith('/') ? pathname : `/${pathname}`}`
        const response = NextResponse.redirect(url)
        // The target depends on Accept-Language and the NEXT_LOCALE cookie; without Vary a
        // shared cache can pin one locale's redirect for every visitor (#1404, cf. #441).
        response.headers.set('Vary', 'Accept-Language, Cookie')
        // Many CDNs mishandle Vary: Cookie; no-store keeps one locale's redirect out of
        // shared storage entirely (#1404 review).
        response.headers.set('Cache-Control', 'private, no-store')
        return response
    }

    // Validate locale segment: unknown `/xx/...` → fall through to app `notFound` via CSP next.
    // (Invalid langs are handled in [lang]/layout with notFound().)
    void locales

    return handleDirectwerkProxy(request)
}

// Inline literal: Next.js must statically parse `config` at build time, so it
// cannot be imported from `@directwerk/api`. Keep in sync with
// `directwerkProxyMatcher` (see packages/api/src/proxy/directwerkProxy.ts).
export const config = {
    matcher: [
        {
            source: '/((?!api|_next/static|_next/image|favicon.ico).*)',
            missing: [
                {type: 'header', key: 'next-router-prefetch'},
                {type: 'header', key: 'purpose', value: 'prefetch'},
            ],
        },
    ],
}

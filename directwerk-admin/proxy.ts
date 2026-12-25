import {NextResponse} from 'next/server'
import type {NextRequest} from 'next/server'

const REFRESH_COOKIE = 'dw_admin_refresh'

const PUBLIC_PATH_PREFIXES = [
    '/login',
    '/imprint',
    '/privacy',
    // Issue #436: '/api/auth/refresh' was unreachable here — the proxy matcher excludes /api
    // entirely, so isPublicPath is never consulted for it.
]

function isPublicPath(pathname: string): boolean {
    return PUBLIC_PATH_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
}

// Nonce-based strict script CSP (per the Next.js Content Security Policy guide).
// Next.js applies the script nonce to framework bundles; style-src keeps
// 'unsafe-inline' because React style={{…}} attributes and @directwerk/ui
// components (sidebar, progress, brand-theme) set inline styles that nonces
// do not cover. CSS injection is far less risky than script XSS.
export function proxy(request: NextRequest) {
    const {pathname} = request.nextUrl

    // UX-only redirect: cookie presence is client-forgeable, so this never
    // authorizes anything. Real enforcement lives in the brokering routes
    // (tenant-login/tenant-refresh validate the platform session upstream)
    // and in upstream role checks.
    if (
        !isPublicPath(pathname) &&
        !pathname.startsWith('/_next/') &&
        pathname !== '/favicon.ico' &&
        !request.cookies.has(REFRESH_COOKIE)
    ) {
        const loginUrl = request.nextUrl.clone()
        loginUrl.pathname = '/login'
        loginUrl.search = ''
        loginUrl.searchParams.set('next', pathname + request.nextUrl.search)
        const response = NextResponse.redirect(loginUrl)
        // The redirect is selected by the refresh cookie, so cache keys must include it and
        // shared caches must not store the response (#1404 review).
        response.headers.set('Vary', 'Cookie')
        response.headers.set('Cache-Control', 'private, no-store')
        return response
    }

    const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
    const isDev = process.env.NODE_ENV === 'development'

    // Optional Umami analytics origin. Under `strict-dynamic`, host
    // allowlists are ignored and the un-nonced third-party Umami scripts
    // would be blocked — so when a cross-origin Umami host is configured we
    // fall back to an explicit host allowlist (nonce + host) instead.
    let umamiOrigin: string | null = null
    const configuredUmami = process.env.NEXT_PUBLIC_UMAMI_URL
    if (configuredUmami !== undefined && configuredUmami.length > 0) {
        try {
            const parsed = new URL(configuredUmami)
            if (parsed.protocol === 'https:') {
                umamiOrigin = parsed.origin
            }
        } catch {
            umamiOrigin = null
        }
    }

    const scriptSrc =
        umamiOrigin !== null
            ? `script-src 'self' 'nonce-${nonce}' ${umamiOrigin}${isDev ? " 'unsafe-eval'" : ''}`
            : `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`
    const connectSrc =
        umamiOrigin !== null ? `connect-src 'self' ${umamiOrigin}` : "connect-src 'self'"

    const cspHeader = [
        "default-src 'self'",
        scriptSrc,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self' https://use.typekit.net",
        connectSrc,
        "frame-ancestors 'none'",
        "base-uri 'self'",
        "form-action 'self'",
    ].join('; ')

    const requestHeaders = new Headers(request.headers)
    requestHeaders.set('x-nonce', nonce)
    requestHeaders.set('Content-Security-Policy', cspHeader)

    const response = NextResponse.next({
        request: {
            headers: requestHeaders,
        },
    })
    response.headers.set('Content-Security-Policy', cspHeader)
    // #533: X-Frame-Options, HSTS, X-Content-Type-Options, Referrer-Policy and
    // Permissions-Policy come from the shared next.config headers (issue #331) —
    // re-setting them here only risked conflicting values.
    // Avoid cached HTML referencing server-action IDs from a previous deploy.
    response.headers.set('Cache-Control', 'no-store, must-revalidate')

    return response
}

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

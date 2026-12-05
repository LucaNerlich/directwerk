import {NextRequest} from 'next/server'
import {describe, expect, it} from 'vitest'

import {config, proxy} from './proxy'

describe('proxy', () => {
    it('sets matching nonce CSP headers on locale-prefixed pages', () => {
        const response = proxy(new NextRequest('http://tenant.local/de/episodes'))

        const responseCsp = response.headers.get('Content-Security-Policy')
        expect(responseCsp).toContain("default-src 'self'")
        expect(responseCsp).toContain('nonce-')

        const forwardedNonce = response.headers.get('x-middleware-request-x-nonce')
        const forwardedCsp = response.headers.get(
            'x-middleware-request-content-security-policy',
        )
        expect(forwardedCsp).toBe(responseCsp)
        expect(forwardedNonce).not.toBeNull()
        expect(responseCsp).toContain(`'nonce-${forwardedNonce}'`)
    })

    it('stamps the path locale for the root layout (#341)', () => {
        // The root layout reads x-locale to render <html lang> server-side, so this is what makes
        // server-rendered /en documents declare lang="en".
        const en = proxy(new NextRequest('http://tenant.local/en/pricing'))
        expect(en.headers.get('x-middleware-request-x-locale')).toBe('en')

        const de = proxy(new NextRequest('http://tenant.local/de/episodes'))
        expect(de.headers.get('x-middleware-request-x-locale')).toBe('de')
    })

    it('redirects unprefixed UI paths to the default locale', () => {
        const response = proxy(new NextRequest('http://tenant.local/account'))
        expect(response.status).toBeGreaterThanOrEqual(300)
        expect(response.status).toBeLessThan(400)
        expect(response.headers.get('location')).toBe('http://tenant.local/de/account')
        expect(response.headers.get('vary')).toBe('Accept-Language, Cookie')
        expect(response.headers.get('cache-control')).toBe('private, no-store')
    })

    it('redirects `/` using Accept-Language when no locale cookie', () => {
        const response = proxy(
            new NextRequest('http://tenant.local/', {
                headers: {'accept-language': 'en-US,en;q=0.9'},
            }),
        )
        expect(response.headers.get('location')).toBe('http://tenant.local/en')
    })

    it('prefers NEXT_LOCALE cookie over Accept-Language', () => {
        const response = proxy(
            new NextRequest('http://tenant.local/pricing', {
                headers: {
                    'accept-language': 'en-US,en;q=0.9',
                    cookie: 'NEXT_LOCALE=de',
                },
            }),
        )
        expect(response.headers.get('location')).toBe('http://tenant.local/de/pricing')
    })

    it('excludes only the exact metadata routes, not any lookalike path', () => {
        // #708 review: unescaped dots and no anchor used to exclude /sitemapAxml too.
        const source = config.matcher[0]?.source ?? ''

        expect(source).toContain('favicon\\.ico')
        expect(source).toContain('(?:sitemap\\.xml|robots\\.txt)(?:/|$)')
    })

    it('skips nested feeds paths in the matcher (RSS protocol surface)', () => {
        expect(config).toEqual({
            matcher: [
                {
                    source: '/((?!api|feeds/|_next/static|_next/image|favicon\\.ico|(?:sitemap\\.xml|robots\\.txt)(?:/|$)).*)',
                    missing: [
                        {type: 'header', key: 'next-router-prefetch'},
                        {type: 'header', key: 'purpose', value: 'prefetch'},
                    ],
                },
            ],
        })
    })
})

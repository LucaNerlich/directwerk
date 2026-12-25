import path from 'node:path'
import macros from 'unplugin-parcel-macros'
import {fileURLToPath} from 'node:url'

import {extraOptimizePackageImports} from './optimizePackageImports'

const directwerkTranspilePackages = ['@directwerk/ui', '@directwerk/api'] as const

const monorepoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..')

/**
 * Per-request CSP for apps that keep access tokens in sessionStorage. Callers
 * must set this on both the incoming request and outgoing response so Next.js
 * can apply the nonce to its generated scripts.
 */
export function createDirectwerkContentSecurityPolicy(
    nonce: string,
    isDevelopment: boolean,
): string {
    return [
        "default-src 'self'",
        `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ''}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data: https://use.typekit.net",
        `connect-src 'self' https:${isDevelopment ? ' http: ws: wss:' : ''}`,
        "media-src 'self' blob: https:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        ...(isDevelopment ? [] : ['upgrade-insecure-requests']),
    ].join('; ')
}

/**
 * Baseline response headers applied to every page/API route. These are
 * deliberately CSP-free: apps that need CSP add it at their own response
 * boundary, using a per-request proxy nonce or app-specific headers.
 *
 * Exported so every app — including `homepage`, which keeps its own static
 * CSP — can spread the same set instead of re-declaring it (#533).
 */
export function directwerkSecurityHeaders(): {key: string; value: string}[] {
    return [
        {key: 'X-Content-Type-Options', value: 'nosniff'},
        {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
        {key: 'X-Frame-Options', value: 'DENY'},
        // Issue #331: the baseline claimed to be the shared security-header set but omitted
        // HSTS, so the two token-holding tenant apps shipped none. No-op over plain-HTTP dev.
        {key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains'},
        {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
        },
    ]
}

/**
 * Issue #397: the `frameOptions` option was removed. It could not change the real policy for
 * any app that uses {@link createDirectwerkContentSecurityPolicy}, which hardcodes
 * `frame-ancestors 'none'` — so responses carried `X-Frame-Options: SAMEORIGIN` *and*
 * `frame-ancestors 'none'`. The frame policy now has one value, matching the CSP.
 *
 * Shared Next.js defaults for Directwerk apps (no `next` import — apps spread into NextConfig).
 */
export function createDirectwerkNextConfig() {
    return {
        reactCompiler: true,
        webpack(config: {plugins: unknown[]; optimization: {splitChunks?: {cacheGroups?: Record<string, unknown>}}}) {
            config.plugins.push(macros.webpack())
            config.optimization.splitChunks ||= {}
            config.optimization.splitChunks.cacheGroups ||= {}
            config.optimization.splitChunks.cacheGroups.s2 = {
                name: 's2-styles',
                test(module: {type?: string; identifier?: () => string}) {
                    return (
                        (module.type === 'css/mini-extract' &&
                            module.identifier?.().includes('@react-spectrum/s2')) ||
                        /macro-(.*?)\.css/.test(module.identifier?.() ?? '')
                    )
                },
                chunks: 'all',
                enforce: true,
            }
            return config
        },
        transpilePackages: [...directwerkTranspilePackages],
        outputFileTracingRoot: monorepoRoot,
        experimental: {
            optimizePackageImports: [...extraOptimizePackageImports],
        },
        async headers() {
            return [
                {
                    source: '/:path*',
                    headers: directwerkSecurityHeaders(),
                },
            ]
        },
    }
}

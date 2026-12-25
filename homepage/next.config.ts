import path from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'

import type { NextConfig } from 'next'

import {directwerkSecurityHeaders} from '../packages/next-config/security'
import {extraOptimizePackageImports} from '../packages/next-config/optimizePackageImports'
import {resolveApiBaseUrl} from './lib/marketing/apiUrl'

const requireModule = createRequire(import.meta.url)
let macroPlugin: unknown

const monorepoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

// Contact form + ALTCHA talk to the API origin (localhost in dev). Production
// builds must set NEXT_PUBLIC_API_URL or the build fails (see apiUrl.ts).
const apiOrigin = resolveApiBaseUrl()
const apiWsOrigin = apiOrigin.startsWith('http://')
    ? apiOrigin.replace('http://', 'ws://')
    : apiOrigin.replace('https://', 'wss://')

// Optional Umami analytics origin — without an explicit entry the CSP below
// blocks the configured script.js/recorder.js exactly when enabled.
let umamiOrigin = ''
try {
    const configuredUmami = process.env.NEXT_PUBLIC_UMAMI_URL ?? ''
    if (configuredUmami.length > 0) {
        const parsed = new URL(configuredUmami)
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            umamiOrigin = ` ${parsed.origin}`
        }
    }
} catch {
    umamiOrigin = ''
}

const nextConfig: NextConfig = {
    reactCompiler: true,
    webpack(config) {
        if (!macroPlugin) {
            const macros = requireModule('unplugin-parcel-macros') as {webpack(): unknown}
            macroPlugin = macros.webpack()
        }
        config.plugins.push(macroPlugin)
        return config
    },
    transpilePackages: ['@directwerk/ui'],
    outputFileTracingRoot: monorepoRoot,
    experimental: {
        optimizePackageImports: [...extraOptimizePackageImports],
        // Keep Next's security-upgrade nudge from aborting production builds.
        agentUpgrade: 'security',
    },
    // Imprint is served in-app under /[lang]/imprint (DE/EN via @directwerk/legal).
    // Unprefixed /imprint is redirected by proxy.ts to /de/imprint or /en/imprint.
    async headers() {
        // NOTE: script-src uses 'unsafe-inline' (no nonce middleware here).
        // This page is statically prerendered, so per-request nonces cannot
        // work — the HTML is built once at build time. A static nonce-less
        // CSP ('self' only) blocks Next.js's own inline bootstrap scripts and
        // leaves a fully static, non-hydrated page; 'strict-dynamic' is worse
        // (it also disables 'self' for runtime-injected chunks). The marketing
        // site renders no user input, so inline-script risk stays minimal.
        return [
            {
                source: '/:path*',
                headers: [
                    {
                        key: 'Content-Security-Policy',
                        value: [
                            "default-src 'self'",
                            "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'" + umamiOrigin,
                            "style-src 'self' 'unsafe-inline'",
                            // Issue #440: a bare https: permitted exfiltration to any host and negated the
                            // explicit apiOrigin/umamiOrigin allow-list below.
                            "img-src 'self' data:",
                            "font-src 'self' https://use.typekit.net",
                            "connect-src 'self' " + apiOrigin + ' ' + apiWsOrigin + umamiOrigin,
                            "worker-src 'self' blob:",
                            "frame-ancestors 'none'",
                            "base-uri 'self'",
                            "form-action 'self'",
                        ].join('; '),
                    },
                    // #533: one shared baseline, so the marketing origin ships HSTS too.
                    ...directwerkSecurityHeaders(),
                ],
            },
        ]
    },
}

export default nextConfig

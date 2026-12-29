import path from 'node:path'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'

import {directwerkSecurityHeaders} from './security'

const requireModule = createRequire(import.meta.url)

const directwerkTranspilePackages = ['@directwerk/ui', '@directwerk/api'] as const

// The macro plugin is only needed for webpack builds. Loading it lazily keeps
// `next start` working in production, where this package's build dependencies
// are not installed.
let macroPlugin: unknown
function getMacroPlugin() {
    if (!macroPlugin) {
        const macros = requireModule('unplugin-parcel-macros') as {webpack(): unknown}
        macroPlugin = macros.webpack()
    }
    return macroPlugin
}

const monorepoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..')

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
            config.plugins.push(getMacroPlugin())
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
            // Next.js 16+ already optimizes many popular packages by default.
            optimizePackageImports: [
                '@tiptap/react',
                '@tiptap/starter-kit',
                '@tiptap/extension-link',
                '@directwerk/api/validation',
                '@directwerk/api/client',
            ],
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

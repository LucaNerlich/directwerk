import path from 'node:path'
import macros from 'unplugin-parcel-macros'
import {fileURLToPath} from 'node:url'

import {directwerkSecurityHeaders} from './security'
import {extraOptimizePackageImports} from './optimizePackageImports'

export {createDirectwerkContentSecurityPolicy, directwerkSecurityHeaders} from './security'

const directwerkTranspilePackages = ['@directwerk/ui', '@directwerk/api'] as const

// One instance shared between Next's server and client webpack builds.
const macroPlugin = macros.webpack()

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
            config.plugins.push(macroPlugin)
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

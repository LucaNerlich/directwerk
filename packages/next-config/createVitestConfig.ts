import path from 'node:path'
import {fileURLToPath} from 'node:url'

import macros from 'unplugin-parcel-macros'

/** Shared Vitest defaults for Directwerk apps. Pass the app config's `import.meta.url`. */
export function createVitestConfig(configUrl: string) {
    return {
        plugins: [macros.vite()],
        resolve: {
            alias: {
                '@': path.dirname(fileURLToPath(configUrl)),
            },
        },
        test: {
            server: {deps: {inline: [/@react-spectrum\/s2/, /react-aria-components/]}},
            environment: 'jsdom' as const,
            setupFiles: [
                fileURLToPath(new URL('./vitestStorage.ts', import.meta.url)),
                './vitest.setup.ts',
            ],
        },
    }
}

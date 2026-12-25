import macros from 'unplugin-parcel-macros'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

import {defineConfig} from 'vitest/config'

const rootDir = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
    plugins: [macros.vite()],
    resolve: {
        alias: {
            '@': rootDir,
        },
    },
    test: {
        server: {deps: {inline: [/@react-spectrum\/s2/, /react-aria-components/]}},
        environment: 'jsdom',
        setupFiles: ['./vitest.setup.ts'],
    },
})

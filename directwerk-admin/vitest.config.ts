import macros from 'unplugin-parcel-macros'
import {defineConfig} from 'vitest/config'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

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

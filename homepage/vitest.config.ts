import macros from 'unplugin-parcel-macros'
import {fileURLToPath} from 'node:url'

import {defineConfig} from 'vitest/config'

export default defineConfig({
    plugins: [macros.vite()],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./', import.meta.url)),
        },
    },
    test: {
        server: {deps: {inline: [/@react-spectrum\/s2/, /react-aria-components/]}},
        environment: 'jsdom',
        setupFiles: ['./vitest.setup.ts'],
    },
})

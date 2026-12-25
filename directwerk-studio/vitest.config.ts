import macros from 'unplugin-parcel-macros'
import {defineConfig} from 'vitest/config'
import path from 'node:path'

export default defineConfig({
    plugins: [macros.vite()],
    test: {
        server: {deps: {inline: [/@react-spectrum\/s2/, /react-aria-components/]}},
        environment: 'jsdom',
        setupFiles: ['./vitest.setup.ts'],
    },
    resolve: {
        alias: {
            '@': path.resolve(__dirname, '.'),
        },
    },
})

import macros from 'unplugin-parcel-macros'
import {defineConfig} from 'vitest/config'

export default defineConfig({
    plugins: [macros.vite()],
    test: {
        server: {deps: {inline: [/@react-spectrum\/s2/, /react-aria-components/]}},
        environment: 'jsdom',
        setupFiles: ['./vitest.setup.ts'],
    },
})

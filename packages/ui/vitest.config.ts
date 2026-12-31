import {fileURLToPath} from 'node:url'
import macros from 'unplugin-parcel-macros'
import {defineConfig} from 'vitest/config'

export default defineConfig({
    plugins: [macros.vite()],
    test: {
        server: {deps: {inline: [/@react-spectrum\/s2/, /react-aria-components/]}},
        environment: 'jsdom',
        setupFiles: [
            fileURLToPath(new URL('../next-config/vitestStorage.ts', import.meta.url)),
            './vitest.setup.ts',
        ],
    },
})

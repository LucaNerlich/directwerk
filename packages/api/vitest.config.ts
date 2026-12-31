import {fileURLToPath} from 'node:url'
import {defineConfig} from 'vitest/config'

export default defineConfig({
    test: {
        environment: 'jsdom',
        include: ['tests/**/*.test.ts'],
        setupFiles: [fileURLToPath(new URL('../next-config/vitestStorage.ts', import.meta.url))],
    },
    resolve: {
        alias: {
            'server-only': new URL('./vitest.server-only.ts', import.meta.url).pathname,
        },
    },
})

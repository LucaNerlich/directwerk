import {describe, expect, it} from 'vitest'

import {themeInitScript} from './theme-init-script'

describe('themeInitScript', () => {
    it('emits a bootstrap script that reads the given storage key', () => {
        const script = themeInitScript('dw.test.theme')
        expect(script).toContain('"dw.test.theme"')
        expect(script).toContain('prefers-color-scheme: dark')
        expect(script).toContain('classList.add')
    })
})

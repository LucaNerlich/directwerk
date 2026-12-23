import {render} from '@testing-library/react'
import {describe, expect, it} from 'vitest'

import {LocaleProvider} from './LocaleProvider'
import {testDictionary} from './testDictionary'

describe('LocaleProvider', () => {
    it('updates <html lang> when the locale changes on a client navigation', () => {
        document.documentElement.lang = 'de'
        const {rerender} = render(
            <LocaleProvider lang="de" dictionary={testDictionary}>
                <div />
            </LocaleProvider>,
        )
        expect(document.documentElement.lang).toBe('de')

        rerender(
            <LocaleProvider lang="en" dictionary={testDictionary}>
                <div />
            </LocaleProvider>,
        )
        expect(document.documentElement.lang).toBe('en')
    })
})

import {describe, expect, it} from 'vitest'

import {t} from '@/lib/i18n/dictionary'

describe('t', () => {
    it('substitutes ${...} and {word} placeholders without rescanning values', () => {
        expect(t('Folge „${title}“ wurde veröffentlicht.', {title: 'Talk {Live}'})).toBe(
            'Folge „Talk {Live}“ wurde veröffentlicht.',
        )
        expect(t('Willkommen ${tenantName}.', {tenantName: 'Foo {tenantName}'})).toBe(
            'Willkommen Foo {tenantName}.',
        )
        expect(t('${current} von {total}', {current: 1, total: 4})).toBe('1 von 4')
    })

    it('keeps unknown placeholder empty and template unchanged without vars', () => {
        expect(t('A {missing} B', {})).toBe('A  B')
        expect(t('A {missing} B')).toBe('A {missing} B')
    })
})

import {describe, expect, it} from 'vitest'

import {validateAccessCodeForm} from '@/components/manage/AccessCodesClient'

describe('validateAccessCodeForm', () => {
    it('accepts a valid level, duration and count', () => {
        expect(
            validateAccessCodeForm({productId: '7', durationDays: '30', count: '5'}),
        ).toEqual({ok: true, productId: 7, durationDays: 30, count: 5})
    })

    it('rejects missing product, bad duration and out-of-range count', () => {
        expect(
            validateAccessCodeForm({productId: '', durationDays: '30', count: '1'}),
        ).toEqual({ok: false, error: 'Bitte eine Stufe wählen.'})
        expect(
            validateAccessCodeForm({productId: '7', durationDays: '0', count: '1'}),
        ).toMatchObject({ok: false})
        expect(
            validateAccessCodeForm({productId: '7', durationDays: '30', count: '101'}),
        ).toMatchObject({ok: false})
    })
})

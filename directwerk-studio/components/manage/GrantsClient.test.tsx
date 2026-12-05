import {describe, expect, it} from 'vitest'

import {reconcileProductSelection} from '@/components/manage/GrantsClient'
import type {SubscriptionProduct} from '@directwerk/api/types'

const product = (id: number, title: string): SubscriptionProduct => ({
    id,
    slug: `product-${id}`,
    title,
    offeringType: 'LEVEL',
    sortOrder: id,
    active: true,
    description: null,
    priceCents: 500,
    currency: 'EUR',
    billingInterval: 'MONTH',
    stripeProductId: null,
    stripePriceId: null,
})

const first = product(1, 'Fan')
const second = product(2, 'Supporter')

describe('reconcileProductSelection', () => {
    it('keeps an explicitly chosen product across a reload', () => {
        expect(reconcileProductSelection([first, second], String(second.id))).toEqual({
            productId: String(second.id),
            notice: null,
        })
    })

    it('defaults to the first product when nothing is chosen', () => {
        expect(reconcileProductSelection([first, second], '')).toEqual({
            productId: String(first.id),
            notice: null,
        })
    })

    it('warns and retargets when the chosen product disappears', () => {
        expect(reconcileProductSelection([first], String(second.id))).toEqual({
            productId: String(first.id),
            notice:
                'Das gewählte Produkt ist nicht mehr aktiv. Bitte ein Produkt erneut wählen.',
        })
    })

    it('returns an empty selection when no product is active', () => {
        expect(reconcileProductSelection([], String(second.id))).toEqual({
            productId: '',
            notice:
                'Das gewählte Produkt ist nicht mehr aktiv. Bitte ein Produkt erneut wählen.',
        })
    })
})

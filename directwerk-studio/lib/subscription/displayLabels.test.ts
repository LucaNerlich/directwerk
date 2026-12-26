import {describe, expect, it} from 'vitest'

import enDictionary from '../../dictionaries/en.json'
import {
    assetTypeLabel,
    mediaStatusLabel,
    offeringTypeLabel,
    productScopeLabel,
    subscriptionSourceLabel,
    subscriptionStatusLabel,
    visibilityLabel,
} from '@/lib/subscription/displayLabels'

describe('displayLabels', () => {
    it('defaults to German labels', () => {
        expect(subscriptionStatusLabel('ACTIVE')).toBe('Aktiv')
        expect(productScopeLabel('PODCAST_SERIES')).toBe('Sendung')
        expect(assetTypeLabel('IMAGE')).toBe('Bild')
    })

    it('uses the English dictionary labels', () => {
        const labels = enDictionary.common.labels
        expect(subscriptionSourceLabel('MANUAL', labels)).toBe('Grant')
        expect(subscriptionStatusLabel('PAST_DUE', labels)).toBe('Past due')
        expect(offeringTypeLabel('PACKAGE', labels)).toBe('Package')
        expect(productScopeLabel('ALL_PODCASTS', labels)).toBe('All podcasts')
        expect(assetTypeLabel('DOCUMENT', labels)).toBe('Document')
        expect(mediaStatusLabel('READY', labels)).toBe('Ready')
        expect(visibilityLabel('PRIVATE', labels)).toBe('Private')
    })
})

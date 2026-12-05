import {describe, expect, it} from 'vitest'

import {projectArticleListRow} from '@/lib/publicContent/articleListProjection'
import type {PublicArticle} from '@directwerk/api/types'

const base: PublicArticle = {
    id: 1,
    slug: 'post',
    title: 'Post',
    accessPolicy: 'FREE',
    publishedAt: null,
    body: '<p>Full body</p>',
    excerpt: 'Teaser',
    seoDescription: null,
    heroAssetId: null,
    heroImageUrl: null,
    categories: [],
    requiredLevelSortOrder: null,
}

describe('projectArticleListRow (#1415)', () => {
    it('drops the body and marks a free article as unlocked', () => {
        const row = projectArticleListRow(base)

        expect(row).not.toHaveProperty('body')
        expect(row.bodyUnlocked).toBe(true)
        expect(row.excerpt).toBe('Teaser')
    })

    it('marks a gated article as locked', () => {
        expect(
            projectArticleListRow({...base, body: null, accessPolicy: 'PAID'})
                .bodyUnlocked,
        ).toBe(false)
    })

    it('keeps an empty free body unlocked instead of treating it as gated', () => {
        expect(projectArticleListRow({...base, body: ''}).bodyUnlocked).toBe(true)
    })
})

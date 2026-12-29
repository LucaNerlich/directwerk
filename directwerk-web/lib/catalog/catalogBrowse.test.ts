import {describe, expect, it} from 'vitest'

import {makePublicArticle, makePublicCategory, makePublicEpisode, makePublicFormat} from '@/lib/test/fixtures'

import {
    browseArticles,
    browseEpisodes,
    collectCategories,
    collectFormats,
    groupByCategory,
    hasActiveBrowse,
    toggleId,
} from '@/lib/catalog/catalogBrowse'

const lore = makePublicCategory({id: 1, slug: 'lore', name: 'Lore'})
const raids = makePublicCategory({id: 2, slug: 'raids', name: 'Raids'})
const interview = makePublicFormat({id: 10, slug: 'interview', name: 'Interview'})

describe('catalogBrowse', () => {
    it('collects unique category and format chips sorted by name', () => {
        const items = [
            makePublicArticle({id: 1, slug: 'a', title: 'A', categories: [raids, lore]}),
            makePublicArticle({id: 2, slug: 'b', title: 'B', categories: [lore]}),
        ]
        expect(collectCategories(items).map((t) => t.slug)).toEqual(['lore', 'raids'])

        const eps = [
            makePublicEpisode({id: 1, slug: 'e1', title: 'E1', formats: [interview]}),
            makePublicEpisode({id: 2, slug: 'e2', title: 'E2', formats: [interview]}),
        ]
        expect(collectFormats(eps)).toHaveLength(1)
    })

    it('filters articles by category then fuzzy-matches title', () => {
        const items = [
            makePublicArticle({id: 1, slug: 'hyjal', title: 'Mount Hyjal', categories: [raids]}),
            makePublicArticle({id: 2, slug: 'lore-a', title: 'Ancient Lore', categories: [lore]}),
            makePublicArticle({id: 3, slug: 'other', title: 'Hyjal notes', categories: [lore]}),
        ]
        const filtered = browseArticles(items, {
            query: 'hyjal',
            categoryIds: new Set([lore.id]),
        })
        expect(filtered.map((a) => a.slug)).toEqual(['other'])
    })

    it('filters episodes by format and category', () => {
        const items = [
            makePublicEpisode({
                id: 1,
                slug: 'a',
                title: 'Raid talk',
                categories: [raids],
                formats: [interview],
            }),
            makePublicEpisode({
                id: 2,
                slug: 'b',
                title: 'Lore chat',
                categories: [lore],
                formats: [interview],
            }),
            makePublicEpisode({
                id: 3,
                slug: 'c',
                title: 'Raid solo',
                categories: [raids],
                formats: [],
            }),
        ]
        const filtered = browseEpisodes(items, {
            query: '',
            categoryIds: new Set([raids.id]),
            formatIds: new Set([interview.id]),
        })
        expect(filtered.map((e) => e.slug)).toEqual(['a'])
    })

    it('groups by category with multi-appear and uncategorized bucket', () => {
        const items = [
            makePublicArticle({id: 1, slug: 'both', title: 'Both', categories: [lore, raids]}),
            makePublicArticle({id: 2, slug: 'none', title: 'None', categories: []}),
        ]
        const groups = groupByCategory(items, 'Uncategorized')
        expect(groups.map((g) => g.key)).toEqual([
            'category-1',
            'category-2',
            'uncategorized',
        ])
        expect(groups[0]?.items.map((i) => i.slug)).toEqual(['both'])
        expect(groups[1]?.items.map((i) => i.slug)).toEqual(['both'])
        expect(groups[2]?.items.map((i) => i.slug)).toEqual(['none'])
    })

    it('when category filter is active, only emits groups for selected ids', () => {
        const items = [
            makePublicArticle({id: 1, slug: 'both', title: 'Both', categories: [lore, raids]}),
            makePublicArticle({id: 2, slug: 'lore-only', title: 'Lore only', categories: [lore]}),
        ]
        const groups = groupByCategory(items, 'Uncategorized', {
            categoryIds: new Set([lore.id]),
        })
        expect(groups.map((g) => g.key)).toEqual(['category-1'])
        expect(groups[0]?.items.map((i) => i.slug)).toEqual(['both', 'lore-only'])
    })

    it('toggleId and hasActiveBrowse helpers', () => {
        expect(hasActiveBrowse('', new Set())).toBe(false)
        expect(hasActiveBrowse(' x ', new Set())).toBe(true)
        expect(hasActiveBrowse('', new Set([1]))).toBe(true)
        expect([...toggleId(new Set([1]), 2)].sort()).toEqual([1, 2])
        expect([...toggleId(new Set([1, 2]), 1)]).toEqual([2])
    })
})

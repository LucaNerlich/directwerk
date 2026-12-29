import {describe, expect, it} from 'vitest'

import {buildArticleJsonLd, buildPodcastEpisodeJsonLd, serializeJsonLd} from './jsonLd'
import {makePublicArticle, makePublicEpisode} from '@/lib/test/fixtures'

describe('serializeJsonLd', () => {
    it('escapes a closing-script payload in article data', () => {
        const title = '</script><script>alert("json-ld-xss")</script>'
        const jsonLd = buildArticleJsonLd({
            article: makePublicArticle({slug: 'test-article', title}),
            origin: 'https://tenant.example',
        })

        const serialized = serializeJsonLd(jsonLd)

        expect(serialized).not.toContain('<')
        expect(serialized).toContain('\\u003c/script\\u003e')
        expect(JSON.parse(serialized)).toMatchObject({headline: title})
    })

    it('escapes every HTML-sensitive and line-separator character', () => {
        expect(serializeJsonLd({value: '<>&\u2028\u2029'})).toContain(
            '\\u003c\\u003e\\u0026\\u2028\\u2029',
        )
    })
})

describe('buildPodcastEpisodeJsonLd', () => {
    it('links the series without a slug-shaped name', () => {
        const episode = makePublicEpisode({
            seriesId: 2,
            seriesSlug: 'main-show',
            slug: 'ep-1',
            title: 'Episode 1',
            description: 'Show notes',
            durationSeconds: 600,
        })

        const json = buildPodcastEpisodeJsonLd({
            episode,
            origin: 'https://alpha.example.test',
            lang: 'de',
        })

        expect(json.partOfSeries).toEqual({
            '@type': 'PodcastSeries',
            url: 'https://alpha.example.test/de/episodes',
        })
        expect(json.partOfSeries).not.toHaveProperty('name')
    })
})

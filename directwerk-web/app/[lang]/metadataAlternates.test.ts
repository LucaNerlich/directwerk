import type {ResolvedMetadata} from 'next'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import type {PublicArticle, PublicEpisode, PublicNewsletterList} from '@directwerk/api/types'

const getTenantHost = vi.fn()
const fetchPublicEpisodeServer = vi.fn()
const fetchPublicArticleServer = vi.fn()
const fetchPublicNewsletterListServer = vi.fn()

vi.mock('@/lib/site/getTenantHost', () => ({
    getTenantHost: (...args: unknown[]) => getTenantHost(...args),
}))
vi.mock('@/lib/site/fetchPublicContentServer', () => ({
    fetchPublicArticlesServer: vi.fn(),
    fetchPublicEpisodesServer: vi.fn(),
    fetchPublicProductsServer: vi.fn(),
    fetchPublicEpisodeServer: (...args: unknown[]) => fetchPublicEpisodeServer(...args),
    fetchPublicArticleServer: (...args: unknown[]) => fetchPublicArticleServer(...args),
    fetchPublicNewsletterListServer: (...args: unknown[]) =>
        fetchPublicNewsletterListServer(...args),
}))

import {generateMetadata as generateHomeMetadata} from './page'
import {generateMetadata as generateEpisodeMetadata} from './episodes/[slug]/page'
import {generateMetadata as generateArticleMetadata} from './articles/[slug]/page'
import {generateMetadata as generateNewsletterMetadata} from './newsletter/[slug]/page'

const feedTypes = {
    'application/rss+xml': [
        {url: 'https://tenant.example/podcast.rss', title: 'Podcast'},
        {url: 'https://tenant.example/articles.rss', title: 'Articles'},
    ],
}

function layoutParent(): Promise<ResolvedMetadata> {
    return Promise.resolve({alternates: {types: feedTypes}} as unknown as ResolvedMetadata)
}

const episode: PublicEpisode = {
    id: 1,
    seriesId: 1,
    seriesSlug: 'series',
    episodeNumber: 1,
    slug: 'episode-1',
    title: 'Episode 1',
    description: null,
    durationSeconds: null,
    accessPolicy: 'FREE',
    requiredLevelSortOrder: null,
    publishedAt: null,
    audioCdnUrl: null,
    coverImageUrl: null,
    formats: [],
    categories: [],
}

const article: PublicArticle = {
    id: 1,
    slug: 'article-1',
    title: 'Article 1',
    body: null,
    excerpt: null,
    seoDescription: null,
    heroAssetId: null,
    heroImageUrl: null,
    accessPolicy: 'FREE',
    requiredLevelSortOrder: null,
    publishedAt: null,
    categories: [],
}

const newsletter: PublicNewsletterList = {
    slug: 'weekly',
    name: 'Weekly',
    description: null,
}

beforeEach(() => {
    vi.clearAllMocks()
    getTenantHost.mockResolvedValue('tenant.example')
    fetchPublicEpisodeServer.mockResolvedValue(episode)
    fetchPublicArticleServer.mockResolvedValue(article)
    fetchPublicNewsletterListServer.mockResolvedValue(newsletter)
})

describe('page metadata feed alternates', () => {
    it('home keeps the layout feed discovery types', async () => {
        const metadata = await generateHomeMetadata(
            {params: Promise.resolve({lang: 'de'})},
            layoutParent(),
        )

        expect(metadata.alternates).toEqual({
            canonical: '/de',
            languages: {de: '/de', en: '/en'},
            types: feedTypes,
        })
    })

    it('episode detail keeps the layout feed discovery types', async () => {
        const metadata = await generateEpisodeMetadata(
            {params: Promise.resolve({lang: 'de', slug: 'episode-1'})},
            layoutParent(),
        )

        expect(metadata.alternates).toEqual({
            canonical: '/de/episodes/episode-1',
            languages: {
                de: '/de/episodes/episode-1',
                en: '/en/episodes/episode-1',
            },
            types: feedTypes,
        })
    })

    it('article detail keeps the layout feed discovery types', async () => {
        const metadata = await generateArticleMetadata(
            {params: Promise.resolve({lang: 'de', slug: 'article-1'})},
            layoutParent(),
        )

        expect(metadata.alternates).toEqual({
            canonical: '/de/articles/article-1',
            languages: {
                de: '/de/articles/article-1',
                en: '/en/articles/article-1',
            },
            types: feedTypes,
        })
    })

    it('newsletter detail keeps the layout feed discovery types', async () => {
        const metadata = await generateNewsletterMetadata(
            {params: Promise.resolve({lang: 'de', slug: 'weekly'})},
            layoutParent(),
        )

        expect(metadata.alternates).toEqual({
            canonical: '/de/newsletter/weekly',
            languages: {
                de: '/de/newsletter/weekly',
                en: '/en/newsletter/weekly',
            },
            types: feedTypes,
        })
    })
})

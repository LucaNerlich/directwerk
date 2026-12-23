import {beforeEach, describe, expect, it, vi} from 'vitest'

const {jsonRequest} = vi.hoisted(() => ({
    jsonRequest: vi.fn(),
}))

vi.mock('@/lib/api/transport', async () => {
    const {envelopeResult} = await import('@directwerk/api/envelope')
    return {jsonRequest, envelopeResult}
})

vi.mock('@/lib/publicContent/articleListProjection', async () => {
    const actual = await vi.importActual<
        typeof import('@/lib/publicContent/articleListProjection')
    >('@/lib/publicContent/articleListProjection')
    return {...actual, projectArticleListRow: vi.fn(actual.projectArticleListRow)}
})

const {listPublicArticles, listPublicEpisodes} = await import('@/lib/api/publicApi')
const {projectArticleListRow} = await import('@/lib/publicContent/articleListProjection')

function article(id: number) {
    return {
        id,
        slug: `a-${id}`,
        title: `Article ${id}`,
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
}

function episode(id: number) {
    return {
        id,
        seriesId: 1,
        seriesSlug: 'show',
        slug: `e-${id}`,
        title: `Episode ${id}`,
        description: null,
        durationSeconds: null,
        accessPolicy: 'FREE',
        requiredLevelSortOrder: null,
        publishedAt: null,
        audioCdnUrl: null,
    }
}

function page<T>(items: T[]) {
    return {statusCode: 200, data: items}
}

describe('public catalog paging (#1592)', () => {
    beforeEach(() => {
        jsonRequest.mockReset()
        vi.mocked(projectArticleListRow).mockClear()
    })

    it('pages public articles beyond the 200-row page size', async () => {
        const ids = Array.from({length: 201}, (_, index) => index + 1)
        jsonRequest
            .mockResolvedValueOnce(page(ids.slice(0, 200).map(article)))
            .mockResolvedValueOnce(page(ids.slice(200).map(article)))

        const articles = await listPublicArticles()

        expect(articles).toHaveLength(201)
        expect(articles[200]?.id).toBe(201)
        expect(articles[0]).not.toHaveProperty('body')
        expect(jsonRequest).toHaveBeenNthCalledWith(
            1,
            '/api/proxy/public/articles?limit=200&offset=0',
        )
        expect(jsonRequest).toHaveBeenNthCalledWith(
            2,
            '/api/proxy/public/articles?limit=200&offset=200',
        )
    })

    it('projects each article page before fetching the next', async () => {
        const firstPage = Array.from({length: 200}, (_, index) => article(index + 1))
        jsonRequest
            .mockImplementationOnce(async () => page(firstPage))
            .mockImplementationOnce(async () => {
                expect(projectArticleListRow).toHaveBeenCalledTimes(200)
                return page([])
            })

        await listPublicArticles()

        expect(projectArticleListRow).toHaveBeenCalledTimes(200)
    })

    it('pages public episodes beyond the 200-row page size', async () => {
        const ids = Array.from({length: 201}, (_, index) => index + 1)
        jsonRequest
            .mockResolvedValueOnce(page(ids.slice(0, 200).map(episode)))
            .mockResolvedValueOnce(page(ids.slice(200).map(episode)))

        const episodes = await listPublicEpisodes()

        expect(episodes).toHaveLength(201)
        expect(episodes[200]?.id).toBe(201)
        expect(jsonRequest).toHaveBeenNthCalledWith(
            1,
            '/api/proxy/public/episodes?limit=200&offset=0',
        )
        expect(jsonRequest).toHaveBeenNthCalledWith(
            2,
            '/api/proxy/public/episodes?limit=200&offset=200',
        )
    })
})

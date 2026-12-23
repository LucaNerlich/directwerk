import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

const studioGet = vi.fn()

vi.mock('@/lib/api/studioApiCore', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/api/studioApiCore')>()
    return {...actual, studioGet: (...args: unknown[]) => studioGet(...args)}
})

import {listSeries} from '@/lib/api/podcastApi'
import {listAllSeries} from '@/lib/api/listAllSeries'

function seriesPage(ids: number[]) {
    return ids.map((id) => ({
        id,
        slug: `show-${id}`,
        title: `Show ${id}`,
        status: 'DRAFT',
        rssUrl: null,
        availableActions: [],
    }))
}

beforeEach(() => {
    studioGet.mockReset()
})

afterEach(() => {
    vi.restoreAllMocks()
})

describe('listSeries pagination', () => {
    it('sends limit and offset for the BFF allowlist', async () => {
        studioGet.mockResolvedValue([])

        await listSeries({limit: 100, offset: 50})

        expect(studioGet).toHaveBeenCalledWith(
            '/api/proxy/series?limit=100&offset=50',
            expect.anything(),
            expect.any(String),
        )
    })

    it('keeps paginating past 100 series when URLSearchParams.size is undefined (Safari 16.4)', async () => {
        vi.spyOn(URLSearchParams.prototype, 'size', 'get').mockReturnValue(undefined as never)
        studioGet
            .mockResolvedValueOnce(seriesPage(Array.from({length: 100}, (_, index) => index + 1)))
            .mockResolvedValueOnce(seriesPage([101]))

        const result = await listAllSeries()

        expect(result).toHaveLength(101)
        expect(studioGet).toHaveBeenNthCalledWith(
            2,
            '/api/proxy/series?limit=100&offset=100',
            expect.anything(),
            expect.any(String),
        )
    })
})

import {beforeEach, describe, expect, it, vi} from 'vitest'

import type {SeriesSummary} from '@directwerk/api/types'

const listSeries = vi.fn()

vi.mock('@/lib/api/podcastApi', () => ({
    listSeries: (...args: unknown[]) => listSeries(...args),
}))

import {listAllSeries} from '@/lib/api/listAllSeries'

function series(id: number): SeriesSummary {
    return {
        id,
        slug: `show-${id}`,
        title: `Show ${id}`,
        status: 'DRAFT',
        rssUrl: null,
        availableActions: [],
    }
}

describe('listAllSeries (#1437)', () => {
    beforeEach(() => {
        listSeries.mockReset()
    })

    it('walks pages so series past the first page are included', async () => {
        const firstPage = Array.from({length: 100}, (_, index) => series(index + 1))
        const secondPage = [series(101)]
        listSeries.mockResolvedValueOnce(firstPage).mockResolvedValueOnce(secondPage)

        await expect(listAllSeries()).resolves.toEqual([...firstPage, ...secondPage])
        expect(listSeries).toHaveBeenNthCalledWith(1, {limit: 100, offset: 0})
        expect(listSeries).toHaveBeenNthCalledWith(2, {limit: 100, offset: 100})
    })

    it('stops at the page cap', async () => {
        listSeries.mockResolvedValue(
            Array.from({length: 100}, (_, index) => series(index + 1)),
        )

        const result = await listAllSeries(2)

        expect(result).toHaveLength(200)
        expect(listSeries).toHaveBeenCalledTimes(2)
    })
})

import {describe, expect, it, vi} from 'vitest'

import {collectAllPages} from './paging'

describe('collectAllPages', () => {
    it('pages until a short page and passes the maximum page size', async () => {
        const fetchPage = vi.fn()
            .mockResolvedValueOnce(['a', 'b'])
            .mockResolvedValueOnce(['c'])

        await expect(collectAllPages(fetchPage, 2)).resolves.toEqual(['a', 'b', 'c'])
        expect(fetchPage).toHaveBeenNthCalledWith(1, 0, 2)
        expect(fetchPage).toHaveBeenNthCalledWith(2, 2, 2)
    })

    it('stops on an empty first page', async () => {
        const fetchPage = vi.fn().mockResolvedValueOnce([])

        await expect(collectAllPages(fetchPage, 50)).resolves.toEqual([])
        expect(fetchPage).toHaveBeenCalledTimes(1)
    })
})

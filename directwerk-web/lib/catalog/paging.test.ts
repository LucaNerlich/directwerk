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

    it('keeps one bounded page when the server ignores the page params', async () => {
        // An older API returns the whole catalog regardless of limit/offset. The caller
        // must not loop on it (it would grow forever) and must not return everything.
        const wholeCatalog = Array.from({length: 250}, (_, index) => index)
        const fetchPage = vi.fn().mockResolvedValue(wholeCatalog)

        await expect(collectAllPages(fetchPage, 200)).resolves.toHaveLength(200)
        expect(fetchPage).toHaveBeenCalledTimes(1)
    })

    it('terminates when the server always returns a full page', async () => {
        // A server that honours the limit but not the offset would otherwise loop forever.
        const fetchPage = vi.fn().mockResolvedValue(['a', 'b'])

        await expect(collectAllPages(fetchPage, 2, 3)).resolves.toHaveLength(6)
        expect(fetchPage).toHaveBeenCalledTimes(3)
    })
})

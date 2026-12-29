import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

const studioGet = vi.fn()

vi.mock('@/lib/api/studioApiCore', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/lib/api/studioApiCore')>()
    return {...actual, studioGet: (...args: unknown[]) => studioGet(...args)}
})

import {listSeries} from '@/lib/api/podcastApi'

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

    it('keeps offset pagination working when URLSearchParams.size is undefined (Safari 16.4)', async () => {
        vi.spyOn(URLSearchParams.prototype, 'size', 'get').mockReturnValue(undefined as never)
        studioGet.mockResolvedValue([])

        await listSeries({limit: 100, offset: 100})

        expect(studioGet).toHaveBeenCalledWith(
            '/api/proxy/series?limit=100&offset=100',
            expect.anything(),
            expect.any(String),
        )
    })
})

import {afterEach, describe, expect, it, vi} from 'vitest'

import {
    clearAllCachedTenantData,
    clearCachedTenantData,
    fetchCachedTenantData,
} from '../src/client/useCachedTenantQuery'

describe('clearAllCachedTenantData', () => {
    afterEach(() => {
        clearAllCachedTenantData()
        vi.restoreAllMocks()
    })

    it('drops every namespace so a later account refetches instead of reusing cached data', async () => {
        const subscribers = vi.fn(async () => ['subscriber@example.com'])
        const products = vi.fn(async () => ['product'])

        await fetchCachedTenantData('tenant-subscribers', 'tenant.test', subscribers)
        await fetchCachedTenantData('tenant-products', 'tenant.test', products)
        await fetchCachedTenantData('tenant-subscribers', 'tenant.test', subscribers)

        expect(subscribers).toHaveBeenCalledTimes(1)
        expect(products).toHaveBeenCalledTimes(1)

        clearAllCachedTenantData()

        await fetchCachedTenantData('tenant-subscribers', 'tenant.test', subscribers)
        await fetchCachedTenantData('tenant-products', 'tenant.test', products)

        expect(subscribers).toHaveBeenCalledTimes(2)
        expect(products).toHaveBeenCalledTimes(2)
    })

    it('refetches after the optional max age', async () => {
        const fetcher = vi.fn(async () => 'value')
        const now = vi.spyOn(Date, 'now')
        now.mockReturnValue(1_000)

        await fetchCachedTenantData('studio-overview', 'tenant.test', fetcher, 50)
        now.mockReturnValue(1_049)
        await fetchCachedTenantData('studio-overview', 'tenant.test', fetcher, 50)
        now.mockReturnValue(1_050)
        await fetchCachedTenantData('studio-overview', 'tenant.test', fetcher, 50)

        expect(fetcher).toHaveBeenCalledTimes(2)
    })

    it('keeps a newer cached fetch when an older fetch rejects after clear', async () => {
        let rejectA: (error: Error) => void = () => {}
        const fetcherA = vi.fn(
            () => new Promise<string>((_, reject) => {
                rejectA = reject
            }),
        )
        const fetcherB = vi.fn(async () => 'fresh')

        const promiseA = fetchCachedTenantData('stale-rejection', 'tenant.test', fetcherA)
        const rejectionA = expect(promiseA).rejects.toThrow('boom')
        clearCachedTenantData('stale-rejection', 'tenant.test')
        await expect(
            fetchCachedTenantData('stale-rejection', 'tenant.test', fetcherB),
        ).resolves.toBe('fresh')

        rejectA(new Error('boom'))
        await rejectionA

        await expect(
            fetchCachedTenantData('stale-rejection', 'tenant.test', fetcherB),
        ).resolves.toBe('fresh')
        expect(fetcherB).toHaveBeenCalledTimes(1)
    })
})

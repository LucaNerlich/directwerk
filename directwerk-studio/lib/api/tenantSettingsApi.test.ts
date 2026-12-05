import {beforeEach, describe, expect, it, vi} from 'vitest'

const studioGet = vi.fn()

vi.mock('./studioApiCore', () => ({
    studioGet: (...args: unknown[]) => studioGet(...args),
    studioMutate: vi.fn(),
    jsonInit: vi.fn(),
}))

import {getSubscriberAccess} from './tenantSettingsApi'

beforeEach(() => {
    studioGet.mockReset()
    studioGet.mockResolvedValue({})
})

describe('getSubscriberAccess', () => {
    it('forwards the entitlement query when one is given', async () => {
        await getSubscriberAccess(4, {episodeId: 55})

        expect(studioGet).toHaveBeenCalledWith(
            '/api/proxy/tenant/subscribers/4/access?episodeId=55',
            expect.anything(),
            expect.any(String),
        )
    })

    it('omits the query when no explanation is requested', async () => {
        await getSubscriberAccess(4)

        expect(studioGet).toHaveBeenCalledWith(
            '/api/proxy/tenant/subscribers/4/access',
            expect.anything(),
            expect.any(String),
        )
    })
})

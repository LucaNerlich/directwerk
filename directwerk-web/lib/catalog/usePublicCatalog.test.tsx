import {cleanup, renderHook, waitFor} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import type {ReactNode} from 'react'

import {usePublicCatalog} from '@/lib/catalog/usePublicCatalog'
import {TestHookProviders} from '@/lib/i18n/testWrapper'
import {makeSiteConfig} from '@/lib/test/fixtures'

const siteConfig = makeSiteConfig({enabledModules: ['PODCAST']})

function wrapper({children}: {children: ReactNode}): React.JSX.Element {
    return <TestHookProviders siteConfig={siteConfig}>{children}</TestHookProviders>
}

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

describe('usePublicCatalog', () => {
    it('skips public fetch when anonymous SSR seed is present', () => {
        const loadPublic = vi.fn()
        const loadMine = vi.fn()
        const initialItems = [{id: 1}]

        const {result} = renderHook(
            () =>
                usePublicCatalog({
                    tenantHost: 'tenant.example',
                    isAuthenticated: false,
                    authRequiredMessage: 'auth',
                    loadErrorMessage: 'fail',
                    loadMine,
                    loadPublic,
                    initialItems,
                }),
            {wrapper},
        )

        expect(result.current.isLoading).toBe(false)
        expect(result.current.items).toEqual(initialItems)
        expect(loadPublic).not.toHaveBeenCalled()
        expect(loadMine).not.toHaveBeenCalled()
    })

    it('keeps the items when the secondary series request fails', async () => {
        const loadPublic = vi.fn().mockResolvedValue([{id: 1}])
        const loadSeries = vi.fn().mockRejectedValue(new Error('series down'))

        const {result} = renderHook(
            () =>
                usePublicCatalog({
                    tenantHost: 'tenant.example',
                    isAuthenticated: true,
                    authRequiredMessage: 'auth',
                    loadErrorMessage: 'fail',
                    loadMine: vi.fn().mockResolvedValue([{id: 1}]),
                    loadPublic,
                    loadSeries,
                }),
            {wrapper},
        )

        await waitFor(() => expect(result.current.isLoading).toBe(false))

        expect(result.current.items).toEqual([{id: 1}])
        expect(result.current.series).toEqual([])
        expect(result.current.errorMessage).toBeNull()
    })
})

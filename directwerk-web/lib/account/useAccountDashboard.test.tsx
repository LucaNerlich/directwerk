import {act, cleanup, renderHook, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {ReactNode} from 'react'

import {useAccountDashboard} from '@/lib/account/useAccountDashboard'
import {LocaleProvider} from '@/lib/i18n/LocaleProvider'
import {testDictionary} from '@/lib/i18n/testDictionary'
import {SiteConfigProvider} from '@/lib/site/SiteConfigProvider'

import type {PublicSiteConfig} from '@directwerk/api/types'

const router = {replace: vi.fn()}

/** #434: the hook now reads the site config from context instead of re-fetching it. */
let siteConfig: PublicSiteConfig

function wrapper({children}: {children: ReactNode}): React.JSX.Element {
    return (
        <LocaleProvider lang="de" dictionary={testDictionary}>
            <SiteConfigProvider config={siteConfig}>{children}</SiteConfigProvider>
        </LocaleProvider>
    )
}
const getAccess = vi.fn()
const getMe = vi.fn()
const getNotificationPreferences = vi.fn()
const listMySubscriptions = vi.fn()
const redeemAccessCode = vi.fn()

vi.mock('next/navigation', () => ({useRouter: () => router}))
vi.mock('@/lib/tenant/clientHost', () => ({
    getWebClientTenantHost: () => 'tenant.example',
}))
vi.mock('@/lib/api/client', () => ({
    createPortalSession: vi.fn(),
    getAccess: (...args: unknown[]) => getAccess(...args),
    getMe: (...args: unknown[]) => getMe(...args),
    getNotificationPreferences: (...args: unknown[]) =>
        getNotificationPreferences(...args),
    listMySubscriptions: (...args: unknown[]) => listMySubscriptions(...args),
    redeemAccessCode: (...args: unknown[]) => redeemAccessCode(...args),
    updateNotificationPreferences: vi.fn(),
}))

beforeEach(() => {
    getMe.mockResolvedValue({
        data: {
            email: 'reader@example.com',
            name: 'Reader',
            roles: ['SUBSCRIBER'],
            tenantId: 1,
        },
    })
    getAccess.mockResolvedValue({
        data: {
            activeLevels: [],
            maxLevelSortOrder: null,
            activePackages: [],
            roles: ['SUBSCRIBER'],
            tenantId: 1,
        },
    })
    getNotificationPreferences.mockResolvedValue({
        emailNotificationsEnabled: true,
        emailNotifyAvailable: true,
    })
    listMySubscriptions.mockResolvedValue([])
})

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

describe('useAccountDashboard', () => {
    it('loads account data when subscription module is enabled', async () => {
        siteConfig = {
            enabledModules: ['PODCAST_RSS', 'ARTICLE_RSS', 'SUBSCRIPTION'],
        } as PublicSiteConfig

        const {result} = renderHook(() => useAccountDashboard(), {wrapper})

        await waitFor(() => expect(result.current.isLoading).toBe(false))

        expect(listMySubscriptions).toHaveBeenCalledWith('tenant.example')
        expect(result.current.me?.email).toBe('reader@example.com')
        expect(result.current.subscriptions).toEqual([])
        expect(result.current.error).toBeNull()
    })

    it('skips subscriptions without failing when the module is disabled', async () => {
        siteConfig = {enabledModules: ['PODCAST_RSS', 'ARTICLE_RSS']} as PublicSiteConfig

        const {result} = renderHook(() => useAccountDashboard(), {wrapper})

        await waitFor(() => expect(result.current.isLoading).toBe(false))

        expect(listMySubscriptions).not.toHaveBeenCalled()
        expect(result.current.me?.email).toBe('reader@example.com')
        expect(result.current.subscriptions).toEqual([])
        expect(result.current.error).toBeNull()
    })

    it('redeems an access code and refreshes access and subscriptions', async () => {
        siteConfig = {
            enabledModules: ['PODCAST_RSS', 'SUBSCRIPTION'],
        } as PublicSiteConfig
        redeemAccessCode.mockResolvedValue({
            productId: 7,
            productTitle: 'Fan',
            accessUntil: '2026-02-01T00:00:00Z',
        })
        getAccess.mockResolvedValue({
            data: {
                activeLevels: [{id: 7, slug: 'fan', title: 'Fan', sortOrder: 1}],
                maxLevelSortOrder: 1,
                activePackages: [],
                roles: ['SUBSCRIBER'],
                tenantId: 1,
            },
        })
        listMySubscriptions.mockResolvedValue([
            {
                id: 9,
                productId: 7,
                productSlug: 'fan',
                productTitle: 'Fan',
                offeringType: 'LEVEL',
                status: 'ACTIVE',
                source: 'ACCESS_CODE',
                startedAt: '2026-01-01T00:00:00Z',
                endsAt: '2026-02-01T00:00:00Z',
            },
        ])

        const {result} = renderHook(() => useAccountDashboard(), {wrapper})
        await waitFor(() => expect(result.current.isLoading).toBe(false))

        let ok = false
        await act(async () => {
            ok = await result.current.handleRedeemAccessCode('abcd-efgh-jklm-npqr')
        })

        expect(ok).toBe(true)
        expect(redeemAccessCode).toHaveBeenCalledWith(
            'tenant.example',
            'abcd-efgh-jklm-npqr',
        )
        expect(result.current.access?.activeLevels[0]?.title).toBe('Fan')
        expect(result.current.subscriptions[0]?.source).toBe('ACCESS_CODE')
        expect(result.current.redeemMessageKind).toBe('success')
        expect(result.current.redeemMessage).toContain('Fan')
    })

    it('keeps redemption success when the follow-up refresh fails', async () => {
        siteConfig = {
            enabledModules: ['PODCAST_RSS', 'SUBSCRIPTION'],
        } as PublicSiteConfig
        redeemAccessCode.mockResolvedValue({
            productId: 7,
            productTitle: 'Fan',
            accessUntil: '2026-02-01T00:00:00Z',
        })
        const {result} = renderHook(() => useAccountDashboard(), {wrapper})
        await waitFor(() => expect(result.current.isLoading).toBe(false))

        getAccess.mockRejectedValueOnce(new Error('network'))

        let ok = false
        await act(async () => {
            ok = await result.current.handleRedeemAccessCode('abcd-efgh-jklm-npqr')
        })

        expect(ok).toBe(true)
        expect(result.current.redeemMessageKind).toBe('success')
        expect(result.current.redeemMessage).toContain('Fan')
    })

    it('maps already-redeemed code errors to friendly copy', async () => {
        siteConfig = {
            enabledModules: ['PODCAST_RSS', 'SUBSCRIPTION'],
        } as PublicSiteConfig
        redeemAccessCode.mockRejectedValue(
            Object.assign(new Error('BACKEND_MESSAGE'), {
                code: 'ACCESS_CODE_ALREADY_REDEEMED',
                status: 409,
            }),
        )

        const {result} = renderHook(() => useAccountDashboard(), {wrapper})
        await waitFor(() => expect(result.current.isLoading).toBe(false))

        let ok = true
        await act(async () => {
            ok = await result.current.handleRedeemAccessCode('abcd-efgh-jklm-npqr')
        })

        expect(ok).toBe(false)
        expect(result.current.redeemMessageKind).toBe('error')
        expect(result.current.redeemMessage).toBe('Dieser Code wurde bereits eingelöst.')
    })
})

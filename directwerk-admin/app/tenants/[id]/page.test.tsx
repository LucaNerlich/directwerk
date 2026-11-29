import {Suspense} from 'react'
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

const getPlatformData = vi.fn()
const useTenantPlatformQuery = vi.fn()
const usePlatformQuery = vi.fn()

vi.mock('server-only', () => ({}))
vi.mock('next/navigation', () => ({
    useRouter: () => ({push: vi.fn(), replace: vi.fn(), refresh: vi.fn()}),
    usePathname: () => '/tenants/9',
    useSearchParams: () => new URLSearchParams(),
}))
vi.mock('next/link', () => ({
    default: ({children, ...props}: {children: React.ReactNode}) => <a {...props}>{children}</a>,
}))
vi.mock('@/lib/api/client', () => ({
    getPlatformData: (...args: unknown[]) => getPlatformData(...args),
    getMembersEffectiveRights: vi.fn(),
    postPlatformData: vi.fn(),
}))
vi.mock('@/lib/api/usePlatformQuery', () => ({
    useTenantPlatformQuery: (...args: unknown[]) => useTenantPlatformQuery(...args),
    usePlatformQuery: (...args: unknown[]) => usePlatformQuery(...args),
}))

import TenantPage from './page'

function tenant() {
    return {
        name: 'Acme',
        slug: 'acme',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00Z',
        primaryDomain: null,
        domains: [],
        uploadLimits: {},
    }
}

function user(userId: number) {
    return {
        userId,
        email: `user-${userId}@example.com`,
        name: `User ${userId}`,
        roles: ['SUBSCRIBER'],
        status: 'ACTIVE',
        invitedAt: null,
        lastLoginAt: null,
    }
}

function pageData(overrides: Record<string, unknown> = {}) {
    return {
        tenant: tenant(),
        episodeCount: 3,
        subscriberCount: 5000,
        users: [],
        totalMembers: 120,
        ...overrides,
    }
}

function mockQueryResult(data: unknown) {
    useTenantPlatformQuery.mockReturnValue({
        data,
        error: null,
        isLoading: false,
        reload: vi.fn(),
        setData: vi.fn(),
    })
}

function memberCalls() {
    return useTenantPlatformQuery.mock.calls.filter((call) => {
        const options = call[2] as {queryKey?: string} | undefined
        return options?.queryKey?.startsWith('tenant:9:members') === true
    })
}

async function renderPage() {
    await act(async () => {
        render(<Suspense fallback={null}><TenantPage params={Promise.resolve({id: '9'})} /></Suspense>)
    })
}

describe('tenant detail member list (#1255)', () => {
    afterEach(() => {
        cleanup()
    })

    beforeEach(() => {
        getPlatformData.mockReset()
        useTenantPlatformQuery.mockReset()
        usePlatformQuery.mockReturnValue({data: null, error: null, isLoading: false, reload: vi.fn()})
    })

    it('loads one 50-member page instead of walking the directory', async () => {
        mockQueryResult(pageData())
        getPlatformData
            .mockResolvedValueOnce({tenant: tenant(), episodeCount: 3, subscriberCount: 5000})
            .mockResolvedValueOnce({content: [], totalElements: 120, page: 0, size: 50})

        await renderPage()
        await waitFor(() => expect(memberCalls()).toHaveLength(1))

        const fetcher = memberCalls()[0]?.[1] as () => Promise<unknown>
        await fetcher()

        expect(getPlatformData).toHaveBeenCalledWith('tenants/9/users?page=0&size=50')
        // The tenant detail plus exactly one member page, never a page walk.
        expect(getPlatformData).toHaveBeenCalledTimes(2)
    })

    it('asks for the next page when Next page is clicked', async () => {
        mockQueryResult(pageData({users: [user(1)]}))
        await renderPage()
        await waitFor(() => expect(memberCalls()).toHaveLength(1))

        fireEvent.click(screen.getByRole('button', {name: 'Next member page'}))

        await waitFor(() => expect(memberCalls()).toHaveLength(2))
        const options = memberCalls()[1]?.[2] as {queryKey?: string}
        expect(options.queryKey).toContain('members:1')

        getPlatformData
            .mockResolvedValueOnce({tenant: tenant(), episodeCount: 3, subscriberCount: 5000})
            .mockResolvedValueOnce({content: [], totalElements: 120, page: 1, size: 50})
        const fetcher = memberCalls()[1]?.[1] as () => Promise<unknown>
        await fetcher()

        expect(getPlatformData).toHaveBeenCalledWith('tenants/9/users?page=1&size=50')
    })

    it('disables both pager buttons when there is only one page', async () => {
        mockQueryResult(pageData({totalMembers: 10}))
        await renderPage()

        expect(screen.getByRole('button', {name: 'Next member page'})).toBeDisabled()
        expect(screen.getByRole('button', {name: 'Previous member page'})).toBeDisabled()
        expect(screen.getByText(/Showing 0 of 10 members/)).toBeInTheDocument()
    })
})

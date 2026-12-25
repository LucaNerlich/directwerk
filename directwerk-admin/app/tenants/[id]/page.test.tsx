import {Suspense} from 'react'
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

const getPlatformData = vi.fn()
const getPlatformTenantUsersPage = vi.fn()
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
    getPlatformTenantUsersPage: (...args: unknown[]) => getPlatformTenantUsersPage(...args),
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

function detail() {
    return {tenant: tenant(), episodeCount: 3, subscriberCount: 5000}
}

function membersPage(overrides: Record<string, unknown> = {}) {
    return {content: [], totalElements: 120, page: 0, size: 50, ...overrides}
}

function memberCalls() {
    return usePlatformQuery.mock.calls.filter((call) => {
        const options = call[1] as {queryKey?: string} | undefined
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
        getPlatformTenantUsersPage.mockReset()
        useTenantPlatformQuery.mockReset()
        usePlatformQuery.mockReset()
        useTenantPlatformQuery.mockReturnValue({
            data: detail(),
            error: null,
            isLoading: false,
            reload: vi.fn(),
            setData: vi.fn(),
        })
        usePlatformQuery.mockImplementation((_fetcher: unknown, options: {queryKey?: string}) => {
            const key = String(options?.queryKey ?? '')
            if (key.startsWith('tenant:9:members')) {
                return {data: membersPage(), error: null, isLoading: false, reload: vi.fn()}
            }
            return {data: null, error: null, isLoading: false, reload: vi.fn()}
        })
    })

    it('keeps the tenant detail query independent of the member page', async () => {
        await renderPage()
        await waitFor(() => expect(memberCalls()).toHaveLength(1))

        expect(useTenantPlatformQuery.mock.calls[0]?.[2]).toMatchObject({queryKey: 'tenant:9'})
        expect(memberCalls()[0]?.[1]).toMatchObject({queryKey: 'tenant:9:members:0'})
    })

    it('loads one bounded member page through the metadata-aware helper', async () => {
        await renderPage()
        await waitFor(() => expect(memberCalls()).toHaveLength(1))

        const fetcher = memberCalls()[0]?.[0] as () => Promise<unknown>
        getPlatformTenantUsersPage.mockResolvedValueOnce(membersPage())
        await fetcher()

        expect(getPlatformTenantUsersPage).toHaveBeenCalledWith('9', 0, 50)
        expect(getPlatformTenantUsersPage).toHaveBeenCalledTimes(1)
    })

    it('asks for the next page when Next page is clicked', async () => {
        await renderPage()
        await waitFor(() => expect(memberCalls()).toHaveLength(1))

        fireEvent.click(screen.getByRole('button', {name: 'Next member page'}))

        await waitFor(() => expect(memberCalls()).toHaveLength(2))
        expect(memberCalls()[1]?.[1]).toMatchObject({queryKey: 'tenant:9:members:1'})

        const fetcher = memberCalls()[1]?.[0] as () => Promise<unknown>
        getPlatformTenantUsersPage.mockResolvedValueOnce(membersPage({page: 1}))
        await fetcher()

        expect(getPlatformTenantUsersPage).toHaveBeenCalledWith('9', 1, 50)
    })

    it('does not show the empty state while members are loading', async () => {
        usePlatformQuery.mockImplementation((_fetcher: unknown, options: {queryKey?: string}) => {
            const key = String(options?.queryKey ?? '')
            if (key.startsWith('tenant:9:members')) {
                return {data: null, error: null, isLoading: true, reload: vi.fn()}
            }
            return {data: null, error: null, isLoading: false, reload: vi.fn()}
        })

        await renderPage()

        expect(screen.queryByText('No users')).not.toBeInTheDocument()
    })

    it('does not show the empty state when members fail to load', async () => {
        usePlatformQuery.mockImplementation((_fetcher: unknown, options: {queryKey?: string}) => {
            const key = String(options?.queryKey ?? '')
            if (key.startsWith('tenant:9:members')) {
                return {
                    data: null,
                    error: 'Could not load tenant members.',
                    isLoading: false,
                    reload: vi.fn(),
                }
            }
            return {data: null, error: null, isLoading: false, reload: vi.fn()}
        })

        await renderPage()

        expect(screen.getByText('Could not load tenant members.')).toBeInTheDocument()
        expect(screen.queryByText('No users')).not.toBeInTheDocument()
    })

    it('disables both pager buttons when there is only one page', async () => {
        usePlatformQuery.mockImplementation((_fetcher: unknown, options: {queryKey?: string}) => {
            const key = String(options?.queryKey ?? '')
            if (key.startsWith('tenant:9:members')) {
                return {data: membersPage({totalElements: 10}), error: null, isLoading: false, reload: vi.fn()}
            }
            return {data: null, error: null, isLoading: false, reload: vi.fn()}
        })

        await renderPage()

        expect(screen.getByRole('button', {name: 'Next member page'})).toBeDisabled()
        expect(screen.getByRole('button', {name: 'Previous member page'})).toBeDisabled()
        expect(screen.getByText(/Showing 0 of 10 members/)).toBeInTheDocument()
    })
})

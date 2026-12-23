import {act, cleanup, fireEvent, screen, waitFor} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {afterEach, describe, expect, it, vi} from 'vitest'

import SubscribersClient from '@/components/manage/SubscribersClient'
import {revokeSubscription} from '@/lib/api/subscriptionApi'
import {getSubscriberAccess, listSubscribers} from '@/lib/api/tenantSettingsApi'
import type {TenantSubscriber} from '@directwerk/api/types'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

vi.mock('next/navigation', () => ({useRouter: () => ({replace: vi.fn()})}))
const authRedirect = vi.fn(() => false)
vi.mock('@directwerk/api/auth/useAuthRequired', () => ({
    useAuthRequired: () => authRedirect,
}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/api/tenantSettingsApi', () => ({
    listSubscribers: vi.fn(),
    getSubscriberAccess: vi.fn(),
}))
vi.mock('@/lib/api/subscriptionApi', () => ({
    revokeSubscription: vi.fn(),
}))

function pageOf(...content: TenantSubscriber[]) {
    return {content, totalElements: content.length, page: 0, size: 50}
}

const member: TenantSubscriber = {
    userId: 4,
    email: 'member@example.com',
    name: 'Member',
    status: 'ACTIVE',
    subscriptions: [
        {
            id: 9,
            productId: 2,
            productSlug: 'supporter',
            productTitle: 'Supporter',
            status: 'ACTIVE',
            source: 'STRIPE',
            startedAt: '2026-08-01T00:00:00Z',
            endsAt: '2026-09-01T00:00:00Z',
            externalSubscriptionId: 'sub_abc',
        },
    ],
}

afterEach(() => {
    cleanup()
    vi.mocked(listSubscribers).mockReset()
    vi.mocked(getSubscriberAccess).mockReset()
    vi.mocked(revokeSubscription).mockReset()
})

describe('SubscribersClient', () => {
    it('shows an empty state pointing to products and grants', async () => {
        vi.mocked(listSubscribers).mockResolvedValue(pageOf())
        renderWithLocale(<SubscribersClient />)

        await waitFor(() =>
            expect(screen.getByText('Noch keine Abonnenten')).toBeInTheDocument(),
        )
        expect(screen.getByRole('button', {name: /Zu den Produkten/})).toHaveAttribute(
            'href',
            '/de/manage/products',
        )
        expect(screen.getByRole('button', {name: /Freischaltung vergeben/})).toHaveAttribute(
            'href',
            '/de/manage/grants',
        )
        expect(listSubscribers).toHaveBeenCalledWith(
            expect.objectContaining({page: 0, size: 50}),
        )
    })

    it('shows source, period, Stripe id, and revoke for an active membership', async () => {
        vi.mocked(listSubscribers).mockResolvedValue(pageOf(member))
        renderWithLocale(<SubscribersClient />)

        await waitFor(() =>
            expect(screen.getByText('member@example.com')).toBeInTheDocument(),
        )
        expect(screen.getByText('Supporter')).toBeInTheDocument()
        expect(screen.getByText(/Aktiv · Stripe · bis 2026-09-01 · sub_abc/)).toBeInTheDocument()
        expect(screen.getByRole('button', {name: 'Zugang beenden'})).toBeInTheDocument()
    })

    it('resets the revoke confirmation after a failed revoke', async () => {
        vi.mocked(listSubscribers).mockResolvedValue(pageOf(member))
        vi.mocked(revokeSubscription).mockRejectedValue(new Error('Widerruf fehlgeschlagen.'))

        renderWithLocale(<SubscribersClient />)
        await waitFor(() =>
            expect(screen.getByText('member@example.com')).toBeInTheDocument(),
        )
        fireEvent.click(screen.getByRole('button', {name: 'Zugang beenden'}))
        fireEvent.click(await screen.findByRole('button', {name: 'Wirklich beenden'}))

        expect(await screen.findByText('Widerruf fehlgeschlagen.')).toBeInTheDocument()
        expect(screen.getByRole('button', {name: 'Zugang beenden'})).toBeInTheDocument()
        expect(screen.queryByRole('button', {name: 'Wirklich beenden'})).not.toBeInTheDocument()
        expect(revokeSubscription).toHaveBeenCalledTimes(1)
    })

    it('sends server-side search to the directory endpoint', async () => {
        vi.mocked(listSubscribers).mockResolvedValue(pageOf(member))
        renderWithLocale(<SubscribersClient />)
        await screen.findByText('member@example.com')

        fireEvent.change(screen.getByLabelText('Suchen'), {target: {value: 'member'}})

        await waitFor(() =>
            expect(listSubscribers).toHaveBeenCalledWith(
                expect.objectContaining({page: 0, size: 50, q: 'member'}),
            ),
        )
    })

    it('keeps the search input and rows mounted while a search reload is pending', async () => {
        vi.mocked(listSubscribers).mockResolvedValue(pageOf(member))
        renderWithLocale(<SubscribersClient />)
        await screen.findByText('member@example.com')

        let resolveSearch!: (value: ReturnType<typeof pageOf>) => void
        vi.mocked(listSubscribers).mockReturnValue(
            new Promise((resolve) => {
                resolveSearch = resolve
            }),
        )
        const search = screen.getByLabelText('Suchen')
        search.focus()
        fireEvent.change(search, {target: {value: 'member'}})

        await waitFor(() =>
            expect(listSubscribers).toHaveBeenCalledWith(
                expect.objectContaining({page: 0, size: 50, q: 'member'}),
            ),
        )
        await act(async () => {})
        expect(screen.queryByText('Wird geladen…')).not.toBeInTheDocument()
        expect(search).toHaveFocus()
        expect(screen.getByText('member@example.com')).toBeInTheDocument()

        resolveSearch(pageOf())
        await waitFor(() =>
            expect(screen.queryByText('member@example.com')).not.toBeInTheDocument(),
        )
    })

    it('keeps the search input and rows mounted when a background search reload fails', async () => {
        vi.mocked(listSubscribers).mockResolvedValue(pageOf(member))
        renderWithLocale(<SubscribersClient />)
        await screen.findByText('member@example.com')

        vi.mocked(listSubscribers).mockRejectedValue(new Error('Laden fehlgeschlagen'))
        const search = screen.getByLabelText('Suchen')
        search.focus()
        fireEvent.change(search, {target: {value: 'member'}})

        expect(await screen.findByText('Laden fehlgeschlagen')).toBeInTheDocument()
        expect(screen.getByLabelText('Suchen')).toHaveFocus()
        expect(screen.getByText('member@example.com')).toBeInTheDocument()
    })

    it('opens the entitlement debugger with level summary', async () => {
        vi.mocked(listSubscribers).mockResolvedValue(pageOf(member))
        vi.mocked(getSubscriberAccess).mockResolvedValue({
            userId: 4,
            activeLevels: [
                {id: 2, slug: 'supporter', title: 'Supporter', sortOrder: 1},
            ],
            maxLevelSortOrder: 1,
            activePackages: [],
            check: null,
        })

        renderWithLocale(<SubscribersClient />)
        await screen.findByText('member@example.com')
        fireEvent.click(screen.getByRole('button', {name: 'Zugang prüfen'}))

        expect(
            await screen.findByText('Zugang prüfen: member@example.com'),
        ).toBeInTheDocument()
        expect(screen.getByText('Höchste aktive Stufe: 1')).toBeInTheDocument()
        expect(getSubscriberAccess).toHaveBeenCalledWith(4)
    })
})

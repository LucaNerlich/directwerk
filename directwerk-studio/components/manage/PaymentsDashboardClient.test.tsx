import {fireEvent, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {beforeEach, describe, expect, it, vi} from 'vitest'

import PaymentsDashboardClient from '@/components/manage/PaymentsDashboardClient'
import {getBillingDashboard, revokeSubscription} from '@/lib/api/subscriptionApi'
import type {BillingDashboard, BillingMembership} from '@directwerk/api/types'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

const mockRouter = {replace: vi.fn()}
vi.mock('next/navigation', () => ({useRouter: () => mockRouter}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/api/subscriptionApi', () => ({
    getBillingDashboard: vi.fn(),
    revokeSubscription: vi.fn(),
}))

function membership(overrides: Partial<BillingMembership> = {}): BillingMembership {
    return {
        id: 9,
        userId: 3,
        email: 'member@example.com',
        productId: 1,
        productSlug: 'supporter',
        productTitle: 'Supporter',
        status: 'ACTIVE',
        source: 'STRIPE',
        startedAt: '2026-08-01T00:00:00Z',
        endsAt: null,
        externalSubscriptionId: 'sub_1',
        ...overrides,
    }
}

function dashboard(overrides: Partial<BillingDashboard> = {}): BillingDashboard {
    return {
        stripe: {
            status: 'CONNECTED',
            moduleEnabled: true,
            message: 'Stripe ist verbunden und kann Zahlungen annehmen.',
            chargesEnabled: true,
            payoutsEnabled: true,
            detailsSubmitted: true,
        },
        stats: {
            activeSubscriptions: 4,
            activePaidSubscriptions: 2,
            activeGrantSubscriptions: 2,
            uniqueActiveMembers: 3,
            newThisMonth: 1,
            canceledThisMonth: 0,
            pastDueSubscriptions: 1,
            incompleteSubscriptions: 0,
            totalMemberships: 5,
            monthlyTotals: [{ currency: 'EUR', amountCents: 1980 }],
        },
        memberships: [membership()],
        ...overrides,
    }
}

describe('PaymentsDashboardClient', () => {
    beforeEach(() => {
        vi.mocked(getBillingDashboard).mockReset()
        vi.mocked(revokeSubscription).mockReset()
        vi.mocked(getBillingDashboard).mockResolvedValue(dashboard())
    })

    it('renders payment stats and memberships', async () => {
        renderWithLocale(<PaymentsDashboardClient />)
        await waitFor(() => expect(screen.getByText('member@example.com')).toBeInTheDocument())
        expect(screen.getByText('Zahlungen & Mitgliedschaften')).toBeInTheDocument()
        expect(screen.getByText('Verbunden')).toBeInTheDocument()
        expect(screen.getAllByText('Zahlungsrückstand').length).toBeGreaterThan(0)
        expect(screen.getByRole('link', {name: 'Stripe'})).toHaveAttribute(
            'href', '/de/settings/stripe',
        )
        expect(screen.getByRole('button', {name: 'Zugang beenden'})).toBeInTheDocument()
    })

    it('explains the truncated list without promising the newest rows', async () => {
        renderWithLocale(<PaymentsDashboardClient />)

        const notice = await screen.findByText(/zeigt 1 von 5 Mitgliedschaften/)
        expect(notice).toHaveTextContent(/nach\s+Status sortiert/)
        expect(
            screen.getByRole('link', {name: 'Alle Mitglieder durchsuchen'}),
        ).toHaveAttribute('href', expect.stringMatching(/manage\/subscribers$/))
    })

    it('hides the truncation notice when every membership is shown', async () => {
        vi.mocked(getBillingDashboard).mockResolvedValue(
            dashboard({stats: {...dashboard().stats, totalMemberships: 1}}),
        )
        renderWithLocale(<PaymentsDashboardClient />)

        await screen.findByText('member@example.com')
        expect(screen.queryByText(/von 1 Mitgliedschaften/)).not.toBeInTheDocument()
    })

    it('searches memberships on the server and keeps the search visible when nothing matches', async () => {
        const user = userEvent.setup()
        vi.mocked(getBillingDashboard)
            .mockResolvedValueOnce(dashboard())
            .mockResolvedValueOnce(
                dashboard({
                    memberships: [],
                    stats: {...dashboard().stats, totalMemberships: 5},
                }),
            )
        renderWithLocale(<PaymentsDashboardClient />)

        await screen.findByText('member@example.com')
        const search = screen.getByRole('searchbox')
        await user.type(search, 'old@example.com')

        await waitFor(() =>
            expect(getBillingDashboard).toHaveBeenLastCalledWith('old@example.com'),
        )
        expect(
            await screen.findByText('Keine Mitgliedschaften für diesen Filter'),
        ).toBeInTheDocument()
        expect(screen.getByRole('searchbox')).toHaveValue('old@example.com')
    })

    it('revokes an active membership after confirmation', async () => {
        const canceled = dashboard({
            memberships: [membership({status: 'CANCELED'})],
            stats: {
                ...dashboard().stats,
                activeSubscriptions: 3,
                canceledThisMonth: 1,
            },
        })
        vi.mocked(revokeSubscription).mockImplementation(async () => {
            vi.mocked(getBillingDashboard).mockResolvedValue(canceled)
            return {
                id: 9,
                userId: 3,
                email: 'member@example.com',
                productId: 1,
                productSlug: 'supporter',
                productTitle: 'Supporter',
                status: 'CANCELED',
                source: 'STRIPE',
                externalSubscriptionId: 'sub_123',
            }
        })

        renderWithLocale(<PaymentsDashboardClient />)
        await waitFor(() => expect(screen.getByText('member@example.com')).toBeInTheDocument())
        fireEvent.click(screen.getByRole('button', {name: 'Zugang beenden'}))
        expect(
            await screen.findByText(
                'Nochmal bestätigen: das Stripe-Abo wird gekündigt und der Zugang entfällt sofort.',
            ),
        ).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', {name: 'Wirklich beenden'}))

        await waitFor(() =>
            expect(revokeSubscription).toHaveBeenCalledWith(9),
        )
        expect(await screen.findByText('Zugang beendet: member@example.com')).toBeInTheDocument()
        expect(screen.getByText(/Supporter · Gekündigt · Stripe/)).toBeInTheDocument()
        expect(screen.queryByRole('button', {name: 'Zugang beenden'})).not.toBeInTheDocument()
    })

    it('reports a failed refresh separately from a successful revoke', async () => {
        vi.mocked(getBillingDashboard)
            .mockResolvedValueOnce(dashboard())
            .mockRejectedValueOnce(new Error('refresh down'))
        vi.mocked(revokeSubscription).mockResolvedValue({
            id: 9,
            userId: 3,
            email: 'member@example.com',
            productId: 1,
            productSlug: 'supporter',
            productTitle: 'Supporter',
            status: 'CANCELED',
            source: 'STRIPE',
            externalSubscriptionId: 'sub_123',
        })

        renderWithLocale(<PaymentsDashboardClient />)
        await waitFor(() => expect(screen.getByText('member@example.com')).toBeInTheDocument())
        fireEvent.click(screen.getByRole('button', {name: 'Zugang beenden'}))
        fireEvent.click(await screen.findByRole('button', {name: 'Wirklich beenden'}))

        expect(await screen.findByText('Zugang beendet: member@example.com')).toBeInTheDocument()
        expect(screen.queryByText('Widerruf fehlgeschlagen.')).not.toBeInTheDocument()
    })

    it('resets the revoke confirmation after a failed revoke', async () => {
        vi.mocked(revokeSubscription).mockRejectedValue(new Error('Widerruf fehlgeschlagen.'))

        renderWithLocale(<PaymentsDashboardClient />)
        await waitFor(() => expect(screen.getByText('member@example.com')).toBeInTheDocument())
        fireEvent.click(screen.getByRole('button', {name: 'Zugang beenden'}))
        fireEvent.click(await screen.findByRole('button', {name: 'Wirklich beenden'}))

        expect(await screen.findByText('Widerruf fehlgeschlagen.')).toBeInTheDocument()
        expect(screen.getByRole('button', {name: 'Zugang beenden'})).toBeInTheDocument()
        expect(screen.queryByRole('button', {name: 'Wirklich beenden'})).not.toBeInTheDocument()
        expect(revokeSubscription).toHaveBeenCalledTimes(1)
    })
})

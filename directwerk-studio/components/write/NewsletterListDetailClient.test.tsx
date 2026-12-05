import {cleanup, screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {renderWithLocale} from '@/lib/i18n/testUtils'
import NewsletterListDetailClient from '@/components/write/NewsletterListDetailClient'
import {
    listNewsletterLists,
    listNewsletterSubscriptions,
} from '@/lib/api/newsletterListsApi'
import type {NewsletterListSummary} from '@directwerk/api/types'

vi.mock('next/navigation', () => ({
    useParams: () => ({listId: '5'}),
}))
vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))
vi.mock('@directwerk/api/auth/useAuthRequired', () => {
    const authRedirect = () => false
    return {useAuthRequired: () => authRedirect}
})
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/site/SiteConfigProvider', () => ({
    useSiteConfig: () => ({
        enabledModules: [],
        emailNotifyAvailable: false,
        publicSiteUrl: null,
        publicRssUrl: null,
    }),
}))
vi.mock('@/lib/api/newsletterListsApi', () => ({
    listNewsletterLists: vi.fn(),
    listNewsletterSubscriptions: vi.fn(),
    updateNewsletterList: vi.fn(),
    archiveNewsletterList: vi.fn(),
    removeNewsletterSubscription: vi.fn(),
}))

const list: NewsletterListSummary = {
    id: 5,
    slug: 'weekly',
    name: 'Weekly',
    description: null,
    status: 'ACTIVE',
    activeCount: 0,
    pendingCount: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
}

describe('NewsletterListDetailClient', () => {
    beforeEach(() => {
        vi.mocked(listNewsletterLists).mockReset()
        vi.mocked(listNewsletterSubscriptions).mockReset().mockResolvedValue([])
    })

    afterEach(() => cleanup())

    it('shows the German list error without fetching subscribers', async () => {
        vi.mocked(listNewsletterLists).mockRejectedValueOnce(new Error('upstream 500'))

        renderWithLocale(<NewsletterListDetailClient />)

        expect(await screen.findByText('Liste konnte nicht geladen werden.')).toBeInTheDocument()
        expect(screen.getByText('Zurück').closest('a')).toHaveAttribute('href', '/de/write/lists')
        expect(listNewsletterSubscriptions).not.toHaveBeenCalled()
        expect(screen.queryByText('Abonnenten konnten nicht geladen werden.')).not.toBeInTheDocument()
    })

    it('retries the list error', async () => {
        const user = userEvent.setup()
        vi.mocked(listNewsletterLists)
            .mockRejectedValueOnce(new Error('upstream 500'))
            .mockResolvedValueOnce([list])

        renderWithLocale(<NewsletterListDetailClient />)
        await user.click(await screen.findByRole('button', {name: 'Liste erneut laden'}))

        await waitFor(() => expect(listNewsletterLists).toHaveBeenCalledTimes(2))
        expect(await screen.findByDisplayValue('Weekly')).toBeInTheDocument()
    })

    it('shows not-found when the list is missing', async () => {
        vi.mocked(listNewsletterLists).mockResolvedValueOnce([])

        renderWithLocale(<NewsletterListDetailClient />)

        expect(await screen.findByText('Liste nicht gefunden.')).toBeInTheDocument()
        expect(screen.getByText('Zurück').closest('a')).toHaveAttribute('href', '/de/write/lists')
        expect(listNewsletterSubscriptions).not.toHaveBeenCalled()
    })

    it('retries only the subscriber query when it fails', async () => {
        const user = userEvent.setup()
        vi.mocked(listNewsletterLists).mockResolvedValue([list])
        vi.mocked(listNewsletterSubscriptions)
            .mockRejectedValueOnce(new Error('upstream 500'))
            .mockResolvedValueOnce([])

        renderWithLocale(<NewsletterListDetailClient />)

        expect(
            await screen.findByText('Abonnenten konnten nicht geladen werden.'),
        ).toBeInTheDocument()
        await user.click(
            screen.getByRole('button', {name: 'Abonnenten erneut laden'}),
        )

        await waitFor(() => expect(listNewsletterSubscriptions).toHaveBeenCalledTimes(2))
        expect(await screen.findByText('Noch keine Anmeldungen.')).toBeInTheDocument()
    })
})

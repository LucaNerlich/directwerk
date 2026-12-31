import {screen, waitFor} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {afterEach, describe, expect, it, vi} from 'vitest'

import SeriesPageClient from '@/components/podcast/SeriesPageClient'
import {listSeries} from '@/lib/api/podcastApi'
import type {SeriesSummary} from '@directwerk/api/types'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))
vi.mock('next/navigation', () => ({
    useRouter: () => ({replace: vi.fn()}),
    usePathname: () => '/de/podcast/series',
}))
vi.mock('@directwerk/api/auth/useAuthRequired', () => {
    const authRedirect = () => false
    return {useAuthRequired: () => authRedirect}
})
vi.mock('@/lib/api/podcastApi', () => ({
    listSeries: vi.fn(),
    publishSeries: vi.fn(),
    unpublishSeries: vi.fn(),
}))

const shows: SeriesSummary[] = [
    {
        id: 1,
        slug: 'alpha',
        title: 'Alpha Show',
        status: 'DRAFT',
        rssUrl: null,
        availableActions: ['PUBLISH'],
    },
    {
        id: 2,
        slug: 'beta',
        title: 'Beta Show',
        status: 'PUBLISHED',
        rssUrl: null,
        availableActions: ['UNPUBLISH'],
    },
]

describe('SeriesPageClient', () => {
    afterEach(() => {
        vi.clearAllMocks()
    })

    it('sends series search queries to the server', async () => {
        vi.mocked(listSeries).mockResolvedValueOnce(shows).mockResolvedValueOnce([])
        renderWithLocale(<SeriesPageClient />)

        await screen.findByText('Alpha Show')
        const user = userEvent.setup()
        await user.type(
            screen.getByRole('searchbox', {name: 'Sendungen durchsuchen'}),
            'alpha',
        )

        await waitFor(() =>
            expect(listSeries).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    limit: 100,
                    offset: 0,
                    q: 'alpha',
                }),
            ),
        )
        expect(await screen.findByText('Keine Treffer')).toBeInTheDocument()
        expect(
            screen.getByRole('searchbox', {name: 'Sendungen durchsuchen'}),
        ).toBeInTheDocument()
    })
})

import {screen, waitFor} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import PodcastDeskClient from '@/components/podcast/PodcastDeskClient'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {listEpisodes, listSeries} from '@/lib/api/podcastApi'
import {listFormats} from '@/lib/api/catalogApi'
import type {EpisodeDetail, Me} from '@directwerk/api/types'
import {MeProvider} from '@/lib/auth/MeProvider'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

const routerMock = vi.hoisted(() => ({replace: vi.fn()}))
vi.mock('next/navigation', () => ({useRouter: () => routerMock}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/api/podcastApi', () => ({
    listSeries: vi.fn().mockResolvedValue([]),
    listEpisodes: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/lib/api/catalogApi', () => ({
    listFormats: vi.fn().mockResolvedValue([]),
}))

const adminMe: Me = {
    userId: 1,
    email: 'admin@example.test',
    name: 'Admin',
    roles: ['TENANT_ADMIN'],
    tenantId: 1,
}

const editorMe: Me = {
    userId: 2,
    email: 'editor@example.test',
    name: 'Editor',
    roles: ['EDITOR'],
    tenantId: 1,
}

describe('PodcastDeskClient', () => {
    it('guides first-run setup toward creating a series', async () => {
        renderWithLocale(<PodcastDeskClient />)
        await waitFor(() =>
            expect(screen.getByRole('heading', {name: 'Inhalte erstellen'})).toBeInTheDocument(),
        )
        const seriesLinks = screen.getAllByRole('link', {name: 'Sendung anlegen'})
        expect(seriesLinks[0]).toHaveAttribute('href', '/de/podcast/series/new')
        expect(screen.getByText('So entsteht eine Folge')).toBeInTheDocument()
    })

    it('links to all episodes when more than five drafts exist', async () => {
        vi.mocked(listSeries).mockResolvedValueOnce([
            {
                id: 1,
                slug: 'show',
                title: 'Show',
                status: 'PUBLISHED',
                rssUrl: null,
                availableActions: ['EDIT', 'UNPUBLISH'],
            },
        ])
        vi.mocked(listFormats).mockResolvedValueOnce([])
        const drafts: EpisodeDetail[] = Array.from({length: 6}, (_, index) => ({
            id: index + 1,
            slug: `episode-${index + 1}`,
            title: `Episode ${index + 1}`,
            status: 'DRAFT',
            accessPolicy: 'FREE',
            publishedAt: null,
            seriesId: 1,
            seriesSlug: 'show',
            description: null,
            episodeNumber: index + 1,
            audioAssetId: null,
            coverAssetId: null,
            coverImageUrl: null,
            enclosureEnabled: true,
            requiredLevelSortOrder: null,
            scheduledAt: null,
            emailNotifiedAt: null,
            createdBy: null,
            formats: [],
            categories: [],
            availableActions: [],
        }))
        vi.mocked(listEpisodes).mockResolvedValueOnce(drafts)

        renderWithLocale(<PodcastDeskClient />)
        await waitFor(() =>
            expect(screen.getByRole('link', {name: 'Alle Folgen anzeigen'})).toHaveAttribute(
                'href', '/de/podcast/episodes',
            ),
        )
    })

    it('offers RSS import once a sendung exists', async () => {
        vi.mocked(listSeries).mockResolvedValueOnce([
            {
                id: 1,
                slug: 'show',
                title: 'Show',
                status: 'PUBLISHED',
                rssUrl: null,
                availableActions: ['EDIT', 'UNPUBLISH'],
            },
        ])
        vi.mocked(listFormats).mockResolvedValueOnce([])
        vi.mocked(listEpisodes).mockResolvedValueOnce([])

        renderWithLocale(<PodcastDeskClient />)
        await waitFor(() =>
            expect(screen.getAllByRole('link', {name: 'RSS importieren'})[0]).toHaveAttribute(
                'href', '/de/podcast/import',
            ),
        )
    })

    it('offers the admin-only format creation step to TENANT_ADMIN', async () => {
        renderWithLocale(
            <MeProvider me={adminMe}>
                <PodcastDeskClient />
            </MeProvider>,
        )
        const createButtons = await screen.findAllByRole('link', {name: 'Formate anlegen'})
        expect(createButtons[0]).toHaveAttribute('href', '/de/podcast/formats/new')
    })

    it('hides the admin-only format creation step from EDITOR', async () => {
        renderWithLocale(
            <MeProvider me={editorMe}>
                <PodcastDeskClient />
            </MeProvider>,
        )
        expect(await screen.findByRole('heading', {name: 'Inhalte erstellen'})).toBeInTheDocument()
        expect(screen.queryByRole('link', {name: 'Formate anlegen'})).not.toBeInTheDocument()
    })
})

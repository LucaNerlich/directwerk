import {screen, waitFor} from '@testing-library/react'
import type {ReactNode} from 'react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import EpisodeListClient from '@/components/podcast/EpisodeListClient'
import {listCategories, listFormats} from '@/lib/api/catalogApi'
import {
    listEpisodes,
    listSeries,
    updateEpisode,
} from '@/lib/api/podcastApi'
import type {EpisodeDetail, Me} from '@directwerk/api/types'
import {MeProvider} from '@/lib/auth/MeProvider'

const captured = vi.hoisted(() => ({props: null as unknown as Record<string, unknown>}))

vi.mock('@/components/publication/PublicationListClient', () => ({
    default: (props: Record<string, unknown>) => {
        captured.props = props
        return null
    },
}))
vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))
vi.mock('next/navigation', () => ({useRouter: () => ({replace: vi.fn()})}))
vi.mock('@directwerk/api/auth/useAuthRequired', () => {
    const authRedirect = () => false
    return {useAuthRequired: () => authRedirect}
})
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/api/podcastApi', () => ({
    listEpisodes: vi.fn(),
    listSeries: vi.fn(),
    updateEpisode: vi.fn(),
    publishEpisode: vi.fn(),
    unpublishEpisode: vi.fn(),
    cancelScheduleEpisode: vi.fn(),
    unarchiveEpisode: vi.fn(),
    deleteEpisode: vi.fn(),
    bulkPublishEpisodes: vi.fn(),
    bulkUnpublishEpisodes: vi.fn(),
    bulkDeleteEpisodes: vi.fn(),
}))
vi.mock('@/lib/api/catalogApi', () => ({
    listFormats: vi.fn(),
    listCategories: vi.fn(),
    replaceEpisodeFormats: vi.fn(),
    replaceEpisodeCategories: vi.fn(),
}))

const episode = {
    id: 11,
    slug: 'folge-1',
    title: 'Folge 1',
    status: 'DRAFT',
    accessPolicy: 'FREE',
    publishedAt: null,
    seriesId: 1,
    seriesSlug: 'show',
    description: null,
    episodeNumber: 1,
    audioAssetId: null,
    coverAssetId: null,
    coverImageUrl: null,
    enclosureEnabled: true,
    requiredLevelSortOrder: null,
    scheduledAt: null,
    emailNotifiedAt: null,
    formats: [],
    categories: [],
} as unknown as EpisodeDetail

const editorMe: Me = {
    userId: 2,
    email: 'editor@example.test',
    name: 'Editor',
    roles: ['EDITOR'],
    tenantId: 1,
}

async function applyAccessPolicy(
    operation: Record<string, unknown>,
): Promise<void> {
    const bulkEdit = captured.props.bulkEdit as {
        onApply: (input: {
            operation: Record<string, unknown>
            eligible: EpisodeDetail[]
            runBulkEdit: (
                eligible: EpisodeDetail[],
                apply: (id: number) => Promise<EpisodeDetail>,
            ) => Promise<void>
        }) => Promise<void>
    }
    await bulkEdit.onApply({
        operation,
        eligible: [episode],
        runBulkEdit: async (eligible, apply) => {
            for (const item of eligible) {
                await apply(item.id)
            }
        },
    })
}

describe('EpisodeListClient bulk access edit', () => {
    beforeEach(() => {
        captured.props = null as unknown as Record<string, unknown>
        vi.mocked(listSeries).mockResolvedValue([
            {
                id: 1,
                slug: 'show',
                title: 'Show',
                status: 'PUBLISHED',
                rssUrl: null,
                availableActions: [],
            },
        ])
        vi.mocked(listFormats).mockResolvedValue([])
        vi.mocked(listCategories).mockResolvedValue([])
        vi.mocked(listEpisodes).mockResolvedValue([])
        vi.mocked(updateEpisode).mockResolvedValue(episode)
    })

    afterEach(() => {
        vi.clearAllMocks()
    })

    it('sends the level for a PAID bulk edit', async () => {
        renderWithLocale(<EpisodeListClient />)
        await waitFor(() => expect(captured.props).not.toBeNull())

        await applyAccessPolicy({
            kind: 'accessPolicy',
            accessPolicy: 'PAID',
            requiredLevelSortOrder: 10,
        })

        expect(updateEpisode).toHaveBeenCalledWith(11, {
            accessPolicy: 'PAID',
            requiredLevelSortOrder: 10,
        })
    })

    it('sends level 0 for a FREE bulk edit', async () => {
        renderWithLocale(<EpisodeListClient />)
        await waitFor(() => expect(captured.props).not.toBeNull())

        await applyAccessPolicy({
            kind: 'accessPolicy',
            accessPolicy: 'FREE',
            requiredLevelSortOrder: null,
        })

        expect(updateEpisode).toHaveBeenCalledWith(11, {
            accessPolicy: 'FREE',
            requiredLevelSortOrder: 0,
        })
    })

    it('enables server-backed search on the episode list', async () => {
        renderWithLocale(<EpisodeListClient />)
        await waitFor(() => expect(captured.props).not.toBeNull())

        const page = captured.props.page as {
            serverSearch?: boolean
            load: (page: {
                limit: number
                offset: number
                sort: string
                q?: string
            }) => Promise<unknown>
        }
        expect(page.serverSearch).toBe(true)
        await page.load({limit: 100, offset: 0, sort: 'CREATED', q: 'old'})
        expect(listEpisodes).toHaveBeenCalledWith({
            limit: 100,
            offset: 0,
            sort: 'CREATED',
            q: 'old',
        })
    })

    it('hides the create-format link from EDITOR when no formats exist', async () => {
        renderWithLocale(
            <MeProvider me={editorMe}>
                <EpisodeListClient />
            </MeProvider>,
        )
        await waitFor(() => expect(captured.props).not.toBeNull())

        const renderAboveList = captured.props.renderAboveList as () => ReactNode
        renderWithLocale(<>{renderAboveList()}</>)

        expect(screen.getByText(/Noch keine Formate/)).toBeInTheDocument()
        expect(
            screen.queryByRole('link', {name: 'Formate anlegen'}),
        ).not.toBeInTheDocument()
    })
})

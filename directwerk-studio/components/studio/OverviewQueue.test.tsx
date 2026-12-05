import {cleanup, screen, waitFor} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import OverviewQueue from '@/components/studio/OverviewQueue'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import type {StudioOverview} from '@directwerk/api/types'

vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

const overviewState = vi.hoisted(() => ({current: null as unknown}))
const reloadMock = vi.fn()

vi.mock('@/lib/studio/useStudioOverview', () => ({
    useStudioOverview: () => ({
        ...(overviewState.current as {data: StudioOverview | null; error: string | null; loading: boolean}),
        reload: reloadMock,
    }),
}))

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    overviewState.current = null
})

function overview(overrides: Partial<StudioOverview> = {}): StudioOverview {
    return {
        articles: {total: 0, draft: 0, scheduled: 0, published: 0},
        episodes: {total: 0, draft: 0, scheduled: 0, published: 0},
        series: {total: 0, draft: 0, scheduled: 0, published: 0},
        hasPublishedContent: false,
        articleQueue: [],
        episodeQueue: [],
        seriesQueue: [],
        ...overrides,
    }
}

function respondWith(data: StudioOverview | null, error: string | null = null): void {
    overviewState.current = {data, error, loading: false}
}

describe('OverviewQueue', () => {
    it('shows first-series empty state and draft queues', async () => {
        respondWith(overview())

        renderWithLocale(<OverviewQueue desks={['WRITE', 'PODCAST']} />)

        await waitFor(() =>
            expect(screen.getByRole('link', {name: 'Erste Sendung anlegen'})).toHaveAttribute(
                'href',
                '/de/podcast/series/new',
            ),
        )
        expect(screen.getByRole('link', {name: 'Ersten Beitrag schreiben'})).toHaveAttribute(
            'href',
            '/de/write/articles/new',
        )
        expect(screen.queryByRole('link', {name: 'Erste Folge anlegen'})).not.toBeInTheDocument()
    })

    it('lists draft episodes and series awaiting publish', async () => {
        respondWith(
            overview({
                episodes: {total: 1, draft: 1, scheduled: 0, published: 0},
                series: {total: 1, draft: 1, scheduled: 0, published: 0},
                episodeQueue: [
                    {
                        id: 9,
                        title: 'Unveröffentlichte Folge',
                        status: 'DRAFT',
                        accessPolicy: 'FREE',
                        publishedAt: null,
                    },
                ],
                seriesQueue: [
                    {
                        id: 3,
                        title: 'Entwurfs-Sendung',
                        status: 'DRAFT',
                        accessPolicy: null,
                        publishedAt: null,
                    },
                ],
            }),
        )

        renderWithLocale(<OverviewQueue desks={['PODCAST']} />)

        await waitFor(() =>
            expect(screen.getByRole('link', {name: /Entwurfs-Sendung/})).toHaveAttribute(
                'href',
                '/de/podcast/series/3',
            ),
        )
        expect(screen.getByRole('link', {name: /Unveröffentlichte Folge/})).toHaveAttribute(
            'href',
            '/de/podcast/episodes/9',
        )
        expect(screen.getAllByRole('button', {name: 'Raster'})).toHaveLength(1)
    })

    it('links to the full list when the queue is capped', async () => {
        const queue = Array.from({length: 10}, (_, index) => ({
            id: index + 1,
            title: `Article ${index}`,
            status: 'DRAFT' as const,
            accessPolicy: 'FREE' as const,
            publishedAt: null,
        }))
        respondWith(
            overview({
                articles: {total: 25, draft: 25, scheduled: 0, published: 0},
                articleQueue: queue,
            }),
        )

        renderWithLocale(<OverviewQueue desks={['WRITE']} />)

        await waitFor(() =>
            expect(screen.getByRole('link', {name: 'Alle anzeigen'})).toHaveAttribute(
                'href',
                '/de/write/articles',
            ),
        )
    })

    it('does not render a disabled desk queue', async () => {
        respondWith(
            overview({
                episodes: {total: 1, draft: 1, scheduled: 0, published: 0},
                series: {total: 1, draft: 1, scheduled: 0, published: 0},
                episodeQueue: [
                    {
                        id: 9,
                        title: 'Versteckte Folge',
                        status: 'DRAFT',
                        accessPolicy: 'FREE',
                        publishedAt: null,
                    },
                ],
                seriesQueue: [
                    {
                        id: 3,
                        title: 'Versteckte Sendung',
                        status: 'DRAFT',
                        accessPolicy: null,
                        publishedAt: null,
                    },
                ],
            }),
        )

        renderWithLocale(<OverviewQueue desks={['WRITE']} />)

        expect(screen.queryByRole('link', {name: /Versteckte Folge/})).not.toBeInTheDocument()
        expect(screen.queryByRole('link', {name: /Versteckte Sendung/})).not.toBeInTheDocument()
        expect(screen.queryByRole('button', {name: 'Raster'})).not.toBeInTheDocument()
    })

    it('prompts for the first episode once a series exists', async () => {
        respondWith(
            overview({
                series: {total: 1, draft: 0, scheduled: 0, published: 1},
            }),
        )

        renderWithLocale(<OverviewQueue desks={['PODCAST']} />)

        await waitFor(() =>
            expect(screen.getByRole('link', {name: 'Erste Folge anlegen'})).toHaveAttribute(
                'href',
                '/de/podcast/episodes/new',
            ),
        )
    })
})

import {cleanup, render, screen} from '@testing-library/react'
import {afterEach, describe, expect, it, vi} from 'vitest'

import EpisodeDetailPage from '@/app/[lang]/episodes/[slug]/page'

const fetchPublicEpisodeServer = vi.fn()
const getTenantHost = vi.fn()

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
})

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND')
    },
}))
vi.mock('@/lib/site/getTenantHost', () => ({
    getTenantHost: (...args: unknown[]) => getTenantHost(...args),
}))
vi.mock('@/lib/site/fetchPublicContentServer', () => ({
    fetchPublicEpisodeServer: (...args: unknown[]) =>
        fetchPublicEpisodeServer(...args),
}))
vi.mock('./episode-detail-client', () => ({
    default: ({slug}: {slug: string}) => (
        <p data-testid="episode-shell">{slug}</p>
    ),
}))

describe('EpisodeDetailPage', () => {
    it('renders notFound when the episode definitively does not exist', async () => {
        getTenantHost.mockResolvedValue('tenant.example')
        fetchPublicEpisodeServer.mockResolvedValue(null)

        await expect(
            EpisodeDetailPage({
                params: Promise.resolve({lang: 'de', slug: 'does-not-exist'}),
            }),
        ).rejects.toThrow('NEXT_NOT_FOUND')
    })

    it('renders the client shell when the lookup fails', async () => {
        getTenantHost.mockResolvedValue('tenant.example')
        fetchPublicEpisodeServer.mockRejectedValue(new Error('upstream down'))

        render(
            await EpisodeDetailPage({
                params: Promise.resolve({lang: 'de', slug: 'weekly'}),
            }),
        )

        expect(screen.getByTestId('episode-shell')).toHaveTextContent('weekly')
    })
})

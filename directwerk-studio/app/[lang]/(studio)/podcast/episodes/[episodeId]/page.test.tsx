import {render, screen} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import EpisodeDetailPage from '@/app/[lang]/(studio)/podcast/episodes/[episodeId]/page'

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND')
    },
}))
vi.mock('@/lib/dynamic/studioHeavy', () => ({
    EpisodeEditor: ({episodeId}: {episodeId: number}) => (
        <p data-testid="episode-id">{episodeId}</p>
    ),
}))

describe('EpisodeDetailPage', () => {
    it.each(['0', '007', '0x10', '1e3', '-1', 'abc'])(
        'rejects non-canonical episode id %s',
        async (episodeId) => {
            await expect(
                EpisodeDetailPage({params: Promise.resolve({episodeId})}),
            ).rejects.toThrow('NEXT_NOT_FOUND')
        },
    )

    it('accepts a canonical positive decimal episode id', async () => {
        render(
            await EpisodeDetailPage({
                params: Promise.resolve({episodeId: '123'}),
            }),
        )

        expect(screen.getByTestId('episode-id')).toHaveTextContent('123')
    })
})

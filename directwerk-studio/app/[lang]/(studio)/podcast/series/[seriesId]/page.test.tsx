import {render, screen} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import SeriesDetailPage from '@/app/[lang]/(studio)/podcast/series/[seriesId]/page'

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND')
    },
}))
vi.mock('@/components/podcast/SeriesEditor', () => ({
    default: ({seriesId}: {seriesId: number}) => (
        <p data-testid="series-id">{seriesId}</p>
    ),
}))

describe('SeriesDetailPage', () => {
    it.each(['0', '007', '0x10', '1e3', '-1', 'abc'])(
        'rejects non-canonical series id %s',
        async (seriesId) => {
            await expect(
                SeriesDetailPage({params: Promise.resolve({seriesId})}),
            ).rejects.toThrow('NEXT_NOT_FOUND')
        },
    )

    it('accepts a canonical positive decimal series id', async () => {
        render(
            await SeriesDetailPage({
                params: Promise.resolve({seriesId: '123'}),
            }),
        )

        expect(screen.getByTestId('series-id')).toHaveTextContent('123')
    })
})

import {render, screen} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import FormatPage from '@/app/[lang]/(studio)/podcast/formats/[formatId]/page'

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND')
    },
}))
vi.mock('@/components/podcast/FormatEditor', () => ({
    default: ({formatId}: {formatId: number}) => (
        <p data-testid="format-id">{formatId}</p>
    ),
}))

describe('FormatPage', () => {
    it.each(['0', '007', '0x10', '1e3', '-1', 'abc'])(
        'rejects non-canonical format id %s',
        async (formatId) => {
            await expect(
                FormatPage({params: Promise.resolve({formatId})}),
            ).rejects.toThrow('NEXT_NOT_FOUND')
        },
    )

    it('accepts a canonical positive decimal format id', async () => {
        render(
            await FormatPage({
                params: Promise.resolve({formatId: '123'}),
            }),
        )

        expect(screen.getByTestId('format-id')).toHaveTextContent('123')
    })
})

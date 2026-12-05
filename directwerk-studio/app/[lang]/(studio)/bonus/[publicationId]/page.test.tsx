import {render, screen} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import BonusPublicationPage from '@/app/[lang]/(studio)/bonus/[publicationId]/page'

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND')
    },
}))
vi.mock('@/components/media/DigitalPublicationEditor', () => ({
    default: ({publicationId}: {publicationId: number}) => (
        <p data-testid="publication-id">{publicationId}</p>
    ),
}))

describe('BonusPublicationPage', () => {
    it.each(['0', '01', '001', '-1', 'abc'])('rejects non-canonical publication id %s', async (publicationId) => {
        await expect(
            BonusPublicationPage({params: Promise.resolve({publicationId})}),
        ).rejects.toThrow('NEXT_NOT_FOUND')
    })

    it('accepts a canonical positive decimal publication id', async () => {
        render(await BonusPublicationPage({params: Promise.resolve({publicationId: '123'})}))

        expect(screen.getByTestId('publication-id')).toHaveTextContent('123')
    })
})

import {render, screen} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import ArticleDetailPage from '@/app/[lang]/(studio)/write/articles/[articleId]/page'

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND')
    },
}))
vi.mock('@/lib/dynamic/studioHeavy', () => ({
    ArticleEditor: ({articleId}: {articleId: number}) => (
        <p data-testid="article-id">{articleId}</p>
    ),
}))

describe('ArticleDetailPage', () => {
    it.each(['0', '007', '0x10', '1e3', '-1', 'abc'])(
        'rejects non-canonical article id %s',
        async (articleId) => {
            await expect(
                ArticleDetailPage({params: Promise.resolve({articleId})}),
            ).rejects.toThrow('NEXT_NOT_FOUND')
        },
    )

    it('accepts a canonical positive decimal article id', async () => {
        render(
            await ArticleDetailPage({
                params: Promise.resolve({articleId: '123'}),
            }),
        )

        expect(screen.getByTestId('article-id')).toHaveTextContent('123')
    })
})

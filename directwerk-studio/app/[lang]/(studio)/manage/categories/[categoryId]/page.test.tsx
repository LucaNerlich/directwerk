import {render, screen} from '@testing-library/react'
import {describe, expect, it, vi} from 'vitest'

import CategoryPage from '@/app/[lang]/(studio)/manage/categories/[categoryId]/page'

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND')
    },
}))
vi.mock('@/components/manage/CategoryEditor', () => ({
    default: ({categoryId}: {categoryId: number}) => (
        <p data-testid="category-id">{categoryId}</p>
    ),
}))

describe('CategoryPage', () => {
    it.each(['0', '007', '0x10', '1e3', '-1', 'abc'])(
        'rejects non-canonical category id %s',
        async (categoryId) => {
            await expect(
                CategoryPage({params: Promise.resolve({categoryId})}),
            ).rejects.toThrow('NEXT_NOT_FOUND')
        },
    )

    it('accepts a canonical positive decimal category id', async () => {
        render(
            await CategoryPage({
                params: Promise.resolve({categoryId: '123'}),
            }),
        )

        expect(screen.getByTestId('category-id')).toHaveTextContent('123')
    })
})

import {render, screen} from '@testing-library/react'
import type {ReactNode} from 'react'
import {describe, expect, it, vi} from 'vitest'

import ProductPage from '@/app/[lang]/(studio)/manage/products/[productId]/page'

vi.mock('next/navigation', () => ({
    notFound: () => {
        throw new Error('NEXT_NOT_FOUND')
    },
}))
vi.mock('@/components/studio/SubscriptionModuleGate', () => ({
    default: ({children}: {children: ReactNode}) => children,
}))
vi.mock('@/components/studio/TenantAdminGuard', () => ({
    default: ({children}: {children: ReactNode}) => children,
}))
vi.mock('@/components/manage/ProductEditor', () => ({
    default: ({productId}: {productId: number}) => (
        <p data-testid="product-id">{productId}</p>
    ),
}))

describe('ProductPage', () => {
    it.each(['0', '007', '0x10', '1e3', '-1', 'abc'])(
        'rejects non-canonical product id %s',
        async (productId) => {
            await expect(
                ProductPage({params: Promise.resolve({productId})}),
            ).rejects.toThrow('NEXT_NOT_FOUND')
        },
    )

    it('accepts a canonical positive decimal product id', async () => {
        render(
            await ProductPage({
                params: Promise.resolve({productId: '123'}),
            }),
        )

        expect(screen.getByTestId('product-id')).toHaveTextContent('123')
    })
})

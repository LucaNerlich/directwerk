import {fireEvent, screen, waitFor, within} from '@testing-library/react'
import {renderWithLocale} from '@/lib/i18n/testUtils'
import {describe, expect, it, vi} from 'vitest'

import ProductEditor from '@/components/manage/ProductEditor'
import {createProduct, deactivateProduct, listProducts, syncProductStripe, updateProduct} from '@/lib/api/subscriptionApi'
import type {SubscriptionProduct} from '@directwerk/api/types'

// Stable across renders, like the real Next.js useRouter().
const mockRouter = {replace: vi.fn()}
vi.mock('next/link', () => ({
    default: ({children, href, ...props}: {children?: React.ReactNode; href: string; [key: string]: unknown}) => (
        <a href={href} {...props}>{children}</a>
    ),
}))

vi.mock('next/navigation', () => ({useRouter: () => mockRouter}))
vi.mock('@directwerk/api/auth/useAuthRequired', () => ({
    useAuthRequired: () => () => false,
}))
vi.mock('@directwerk/api/tenant', () => ({getClientTenantHost: () => 'tenant.test'}))
vi.mock('@/lib/api/subscriptionApi', () => ({
    createProduct: vi.fn(),
    updateProduct: vi.fn(),
    deactivateProduct: vi.fn(),
    listProducts: vi.fn().mockResolvedValue([]),
    syncProductStripe: vi.fn(),
    listPublicLevels: vi.fn().mockResolvedValue([]),
}))

describe('ProductEditor load error', () => {
    it('shows the error screen instead of an empty form when the product cannot load', async () => {
        vi.mocked(listProducts).mockRejectedValueOnce(new Error('nicht erreichbar'))
        renderWithLocale(<ProductEditor productId={5} />)

        expect(await screen.findByRole('alert')).toBeInTheDocument()
        expect(screen.getByText('Zurück zur Liste')).toBeInTheDocument()
        expect(screen.queryByLabelText('Titel')).not.toBeInTheDocument()
        expect(updateProduct).not.toHaveBeenCalled()
    })
})

describe('ProductEditor price validation', () => {
    it('rejects an invalid price with a German error instead of silently dropping it', async () => {
        renderWithLocale(<ProductEditor />)

        // NB: fireEvent instead of user.type — user-event keystrokes don't
        // reach the Base-UI input primitive's state (see BrandingEditor tests).
        fireEvent.change(screen.getByLabelText('Titel'), {
            target: {value: 'Supporter'},
        })
        fireEvent.change(screen.getByLabelText('Preis'), {
            target: {value: '12,345'},
        })
        fireEvent.submit(screen.getByLabelText('Preis').closest('form') as HTMLFormElement)

        await waitFor(() =>
            expect(screen.getByRole('alert')).toHaveTextContent(
                'Bitte einen gültigen Preis eingeben',
            ),
        )
        expect(createProduct).not.toHaveBeenCalled()
    })

    it('converts a German price to cents when creating the product', async () => {
        vi.mocked(createProduct).mockResolvedValue({id: 3} as SubscriptionProduct)
        renderWithLocale(<ProductEditor />)

        fireEvent.change(screen.getByLabelText('Titel'), {
            target: {value: 'Supporter'},
        })
        fireEvent.change(screen.getByLabelText('Preis'), {
            target: {value: '14,90'},
        })
        fireEvent.submit(screen.getByLabelText('Preis').closest('form') as HTMLFormElement)

        await waitFor(() =>
            expect(createProduct).toHaveBeenCalledWith(
                expect.objectContaining({priceCents: 1490, title: 'Supporter'}),
            ),
        )
        expect(mockRouter.replace).toHaveBeenCalledWith('/de/manage/products/3')
    })

    it('refuses to clear an existing price instead of silently keeping it', async () => {
        vi.mocked(listProducts).mockResolvedValue([
            {
                id: 7,
                title: 'Supporter',
                slug: 'supporter',
                sortOrder: 1,
                offeringType: 'LEVEL',
                description: '',
                priceCents: 1490,
                currency: 'EUR',
                billingInterval: 'MONTHLY',
                active: true,
                stripePriceId: null,
                stripeProductId: null,
                createdAt: '2026-01-01T00:00:00Z',
            } as unknown as SubscriptionProduct,
        ])
        vi.mocked(updateProduct).mockClear()
        renderWithLocale(<ProductEditor productId={7} />)

        const price = await screen.findByLabelText('Preis')
        fireEvent.change(price, {target: {value: ''}})
        fireEvent.submit(price.closest('form') as HTMLFormElement)

        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Ein hinterlegter Preis kann nicht entfernt werden',
        )
        expect(updateProduct).not.toHaveBeenCalled()
    })

    it('waits for confirmation before deactivating a product', async () => {
        const product = {
            id: 7,
            title: 'Supporter',
            slug: 'supporter',
            sortOrder: 1,
            offeringType: 'LEVEL',
            description: '',
            priceCents: 1490,
            currency: 'EUR',
            billingInterval: 'MONTH',
            active: true,
            stripePriceId: null,
            stripeProductId: null,
        } as unknown as SubscriptionProduct
        vi.mocked(listProducts).mockResolvedValue([product])
        vi.mocked(deactivateProduct).mockClear()
        vi.mocked(deactivateProduct).mockResolvedValue({...product, active: false})
        renderWithLocale(<ProductEditor productId={7} />)

        fireEvent.click(await screen.findByRole('button', {name: 'Deaktivieren'}))
        expect(deactivateProduct).not.toHaveBeenCalled()

        const dialog = await screen.findByRole('dialog')
        fireEvent.click(
            within(dialog).getByRole('button', {name: 'Produkt deaktivieren'}),
        )
        await waitFor(() => expect(deactivateProduct).toHaveBeenCalledWith(7))
    })
})

describe('ProductEditor slug autofill', () => {
    it('derives the slug from the title when a new product leaves it empty', async () => {
        vi.mocked(createProduct).mockClear()
        vi.mocked(createProduct).mockResolvedValue({id: 4} as SubscriptionProduct)
        renderWithLocale(<ProductEditor />)

        expect(screen.getByLabelText('Slug')).not.toBeRequired()
        fireEvent.change(screen.getByLabelText('Titel'), {
            target: {value: 'Fan Club'},
        })
        fireEvent.click(screen.getByRole('button', {name: 'Speichern'}))

        await waitFor(() =>
            expect(createProduct).toHaveBeenCalledWith(
                expect.objectContaining({slug: 'fan-club', title: 'Fan Club'}),
            ),
        )
    })
})

describe('ProductEditor slug autofill', () => {
    it('derives the slug from the title when a new product leaves it empty', async () => {
        vi.mocked(createProduct).mockClear()
        vi.mocked(createProduct).mockResolvedValue({id: 4} as SubscriptionProduct)
        renderWithLocale(<ProductEditor />)

        expect(screen.getByLabelText('Slug')).not.toBeRequired()
        fireEvent.change(screen.getByLabelText('Titel'), {
            target: {value: 'Fan Club'},
        })
        fireEvent.click(screen.getByRole('button', {name: 'Speichern'}))

        await waitFor(() =>
            expect(createProduct).toHaveBeenCalledWith(
                expect.objectContaining({slug: 'fan-club', title: 'Fan Club'}),
            ),
        )
    })
})

describe('ProductEditor Stripe sync', () => {
    it('keeps unsaved form drafts when syncing with Stripe', async () => {
        const persisted = {
            id: 7,
            title: 'Supporter',
            slug: 'supporter',
            sortOrder: 1,
            offeringType: 'LEVEL',
            description: '',
            priceCents: 1490,
            currency: 'EUR',
            billingInterval: 'MONTH',
            active: true,
            stripePriceId: null,
            stripeProductId: null,
        } as unknown as SubscriptionProduct
        vi.mocked(listProducts).mockResolvedValueOnce([persisted])
        vi.mocked(syncProductStripe).mockClear()
        vi.mocked(syncProductStripe).mockResolvedValue(persisted)
        renderWithLocale(<ProductEditor productId={7} />)

        const price = await screen.findByLabelText('Preis')
        fireEvent.change(price, {target: {value: '12,50'}})
        fireEvent.click(screen.getByRole('button', {name: 'Mit Stripe synchronisieren'}))

        await waitFor(() => expect(syncProductStripe).toHaveBeenCalledWith(7))
        expect(await screen.findByRole('status')).toBeInTheDocument()
        expect(screen.getByLabelText('Preis')).toHaveValue('12,50')
    })
})

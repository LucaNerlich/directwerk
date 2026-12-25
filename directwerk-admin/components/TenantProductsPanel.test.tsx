import {act, cleanup, render, screen, waitFor, within} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import TenantProductsPanel from '@/components/TenantProductsPanel'
import {tenantTokenStore} from '@/lib/auth/tenantTokenStore'
import type {
    ProductAccessRule,
    SubscriptionProduct,
    TenantDetail,
} from '@directwerk/api/types'

const listTenantProducts = vi.fn()
const listTenantGrants = vi.fn()
const getTenantData = vi.fn()
const postTenantData = vi.fn()
const putTenantData = vi.fn()
const deleteTenantData = vi.fn()

vi.mock('@/lib/api/tenantClient', () => ({
    getTenantEnvelope: (...args: unknown[]) => listTenantProducts(...args),
    getTenantPage: (...args: unknown[]) => listTenantGrants(...args),
    getTenantData: (...args: unknown[]) => getTenantData(...args),
    postTenantData: (...args: unknown[]) => postTenantData(...args),
    putTenantData: (...args: unknown[]) => putTenantData(...args),
    deleteTenantData: (...args: unknown[]) => deleteTenantData(...args),
}))

function packageProduct(overrides: Partial<SubscriptionProduct> = {}): SubscriptionProduct {
    return {
        id: 1,
        slug: 'pro',
        title: 'Pro',
        offeringType: 'PACKAGE',
        sortOrder: 0,
        active: true,
        ...overrides,
    } as SubscriptionProduct
}

function viewedTenant(overrides: Partial<TenantDetail> = {}): TenantDetail {
    return {
        id: 7,
        slug: 'alpha-a',
        name: 'Alpha A',
        status: 'ACTIVE',
        createdAt: '2026-01-01T00:00:00.000Z',
        primaryDomain: 'alpha-a.localhost',
        domains: [{host: 'alpha-a.localhost', primary: true, verified: true}],
        ...overrides,
    }
}

function deferred<T>(): {
    promise: Promise<T>
    resolve: (value: T) => void
    reject: (reason?: unknown) => void
} {
    let resolve!: (value: T) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((accept, fail) => {
        resolve = accept
        reject = fail
    })
    return {promise, resolve, reject}
}

beforeEach(() => {
    tenantTokenStore.setTokens(
        {access_token: 'tenant-access', expires_in: 900},
        'alpha-a.localhost'
    )
    listTenantProducts.mockResolvedValue([packageProduct()])
    listTenantGrants.mockResolvedValue({
        content: [],
        totalElements: 0,
        page: 0,
        size: 100,
    })
    getTenantData.mockResolvedValue([])
    putTenantData.mockImplementation(async (_path: unknown, body: unknown) => {
        const payload = body as {rules: unknown[]}
        return payload.rules.map((rule, index) => ({
            id: index + 1,
            ...(rule as Record<string, unknown>),
            effect: 'ALLOW',
        }))
    })
})

afterEach(() => {
    cleanup()
    vi.clearAllMocks()
    tenantTokenStore.clearTokens()
})

describe('TenantProductsPanel', () => {
    it('requires a tenant session before showing products', async () => {
        tenantTokenStore.clearTokens()
        listTenantProducts.mockClear()

        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        expect(
            screen.getByText('Tenant session required')
        ).toBeInTheDocument()
        expect(listTenantProducts).not.toHaveBeenCalled()
    })

    it('rejects saving scoped rules without a valid scope ID', async () => {
        const user = userEvent.setup()
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        await user.click(await screen.findByRole('button', {name: 'Edit rules'}))
        expect(await screen.findByText('No rules yet.')).toBeInTheDocument()

        await user.selectOptions(
            screen.getByRole('combobox', {name: 'Replace with'}),
            'PODCAST_SERIES'
        )
        await user.click(screen.getByRole('button', {name: 'Save rules'}))

        expect(
            await screen.findByText('Enter a valid scope ID (positive integer).')
        ).toBeInTheDocument()
        expect(putTenantData).not.toHaveBeenCalled()

        await user.type(screen.getByLabelText('Scope ID'), '7')
        await user.click(screen.getByRole('button', {name: 'Save rules'}))

        await waitFor(() =>
            expect(putTenantData).toHaveBeenCalledWith(
                'tenant/products/1/rules',
                {rules: [{scopeType: 'PODCAST_SERIES', scopeId: 7}]}
            )
        )
        expect(screen.getByText('Rules saved.')).toBeInTheDocument()
    })

    it('disables granting when no active product exists', async () => {
        listTenantProducts.mockResolvedValue([
            packageProduct({id: 2, title: 'Legacy', slug: 'legacy', active: false}),
        ])
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        await waitFor(() =>
            expect(screen.getByText('Legacy')).toBeInTheDocument()
        )

        const grantForm = screen.getByRole('button', {name: 'Grant'}).closest('form')
        expect(grantForm).not.toBeNull()
        expect(screen.getByRole('button', {name: 'Grant'})).toBeDisabled()
        const productSelect = within(grantForm!).getByLabelText('Product')
        expect(within(productSelect).queryAllByRole('option')).toHaveLength(0)
    })

    it('does not show the empty state while products are loading', async () => {
        listTenantProducts.mockReturnValueOnce(new Promise(() => {}))

        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        expect(screen.getByText('Loading products…')).toBeInTheDocument()
        expect(screen.queryByText('No products')).not.toBeInTheDocument()
    })

    it('keeps the empty state after a failed product creation', async () => {
        listTenantProducts.mockResolvedValue([])
        postTenantData.mockRejectedValueOnce(new Error('unavailable'))
        const user = userEvent.setup()
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        expect(await screen.findByText('No products')).toBeInTheDocument()

        await user.type(screen.getByLabelText('Slug'), 'pro')
        await user.type(screen.getByLabelText('Title'), 'Pro')
        await user.click(screen.getByRole('button', {name: 'Create'}))

        expect(await screen.findByText('Could not create product.')).toBeInTheDocument()
        expect(screen.getByText('No products')).toBeInTheDocument()
    })

    it('retries loading products after a failure', async () => {
        listTenantProducts.mockRejectedValueOnce(new Error('unavailable'))
        const user = userEvent.setup()
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        expect(
            await screen.findByText('Could not load products (is SUBSCRIPTION enabled?).')
        ).toBeInTheDocument()
        expect(screen.queryByText('No products')).not.toBeInTheDocument()

        await user.click(screen.getByRole('button', {name: 'Retry'}))

        await waitFor(() =>
            expect(screen.getAllByText('Pro').length).toBeGreaterThanOrEqual(1)
        )
    })

    it('keeps the product load error when the grants load also fails', async () => {
        const products = deferred<SubscriptionProduct[]>()
        const grants = deferred<{
            content: unknown[]
            totalElements: number
            page: number
            size: number
        }>()
        listTenantProducts.mockReturnValueOnce(products.promise)
        listTenantGrants.mockReturnValueOnce(grants.promise)
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        await act(async () => {
            products.reject(new Error('unavailable'))
        })
        expect(
            await screen.findByText(
                'Could not load products (is SUBSCRIPTION enabled?).'
            )
        ).toBeInTheDocument()

        await act(async () => {
            grants.reject(new Error('unavailable'))
        })
        expect(
            screen.getByText('Could not load products (is SUBSCRIPTION enabled?).')
        ).toBeInTheDocument()
        expect(screen.queryByText('Could not load grants.')).not.toBeInTheDocument()
    })

    it('shows the grants error when only the grants load fails', async () => {
        listTenantGrants.mockRejectedValueOnce(new Error('unavailable'))
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        expect(
            await screen.findByText('Could not load grants.')
        ).toBeInTheDocument()
    })

    it('renders pre-existing manual grants on load', async () => {
        listTenantGrants.mockResolvedValue({
            content: [
                {
                    id: 12,
                    userId: 5,
                    email: 'existing@example.com',
                    productId: 1,
                    productSlug: 'pro',
                    productTitle: 'Pro',
                    status: 'ACTIVE',
                    source: 'MANUAL',
                    externalSubscriptionId: null,
                },
            ],
            totalElements: 1,
            page: 0,
            size: 100,
        })
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        expect(
            await screen.findByRole('region', {
                name: 'Manual subscription grants',
            })
        ).toBeInTheDocument()
        expect(screen.getByText('existing@example.com')).toBeInTheDocument()
        expect(screen.getByRole('button', {name: 'Revoke'})).toBeInTheDocument()
    })

    it('loads grants beyond the first page', async () => {
        const makeGrant = (id: number, email: string) => ({
            id,
            userId: 5,
            email,
            productId: 1,
            productSlug: 'pro',
            productTitle: 'Pro',
            status: 'ACTIVE',
            source: 'MANUAL',
            externalSubscriptionId: null,
        })
        listTenantGrants.mockImplementation(async (path: unknown) => {
            if (String(path).includes('page=1')) {
                return {
                    content: [makeGrant(101, 'oldest@example.com')],
                    totalElements: 101,
                    page: 1,
                    size: 100,
                }
            }
            return {
                content: Array.from({length: 100}, (_, index) =>
                    makeGrant(index + 1, `reader${index}@example.com`)
                ),
                totalElements: 101,
                page: 0,
                size: 100,
            }
        })
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        expect(await screen.findByText('oldest@example.com')).toBeInTheDocument()
        expect(listTenantGrants).toHaveBeenCalledWith(
            'tenant/subscriptions?page=0&size=100',
            expect.any(Function),
            'Could not load grants.'
        )
        expect(listTenantGrants).toHaveBeenCalledWith(
            'tenant/subscriptions?page=1&size=100',
            expect.any(Function),
            'Could not load grants.'
        )
    })

    it('ignores an in-flight grants load that resolves after a new grant', async () => {
        const user = userEvent.setup()
        const pendingGrants = deferred<{
            content: unknown[]
            totalElements: number
            page: number
            size: number
        }>()
        const grant = {
            id: 21,
            userId: 5,
            email: 'reader@example.com',
            productId: 1,
            productSlug: 'pro',
            productTitle: 'Pro',
            status: 'ACTIVE',
            source: 'MANUAL',
            externalSubscriptionId: null,
        }
        listTenantGrants.mockReturnValueOnce(pendingGrants.promise)
        postTenantData.mockResolvedValueOnce(grant)
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        await waitFor(() =>
            expect(screen.getByRole('button', {name: 'Grant'})).toBeEnabled()
        )
        await user.type(screen.getByLabelText('Email'), 'reader@example.com')
        await user.click(screen.getByRole('button', {name: 'Grant'}))
        expect(await screen.findByText('reader@example.com')).toBeInTheDocument()

        await act(async () => {
            pendingGrants.resolve({
                content: [],
                totalElements: 0,
                page: 0,
                size: 100,
            })
        })
        expect(screen.getByText('reader@example.com')).toBeInTheDocument()
    })

    it('ignores an in-flight grants refresh that resolves after a revoke', async () => {
        const user = userEvent.setup()
        vi.spyOn(window, 'confirm').mockReturnValue(true)
        const activeGrant = {
            id: 9,
            userId: 5,
            email: 'reader@example.com',
            productId: 1,
            productSlug: 'pro',
            productTitle: 'Pro',
            status: 'ACTIVE',
            source: 'MANUAL',
            externalSubscriptionId: null,
        }
        const pendingRefresh = deferred<{
            content: unknown[]
            totalElements: number
            page: number
            size: number
        }>()
        listTenantGrants
            .mockResolvedValueOnce({
                content: [activeGrant],
                totalElements: 1,
                page: 0,
                size: 100,
            })
            .mockReturnValueOnce(pendingRefresh.promise)
        postTenantData.mockResolvedValue(
            packageProduct({id: 2, slug: 'plus', title: 'Plus'})
        )
        deleteTenantData.mockResolvedValue({
            ...activeGrant,
            status: 'REVOKED',
        })
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        expect(await screen.findByText('reader@example.com')).toBeInTheDocument()

        await user.type(screen.getByLabelText('Slug'), 'plus')
        await user.type(screen.getByLabelText('Title'), 'Plus')
        await user.click(screen.getByRole('button', {name: 'Create'}))
        await waitFor(() => expect(listTenantGrants).toHaveBeenCalledTimes(2))

        await user.click(screen.getByRole('button', {name: 'Revoke'}))
        expect(
            await screen.findByText('Revoked subscription 9.')
        ).toBeInTheDocument()
        expect(
            screen.queryByRole('button', {name: 'Revoke'})
        ).not.toBeInTheDocument()

        await act(async () => {
            pendingRefresh.resolve({
                content: [activeGrant],
                totalElements: 1,
                page: 0,
                size: 100,
            })
        })
        expect(
            screen.queryByRole('button', {name: 'Revoke'})
        ).not.toBeInTheDocument()
        expect(screen.getByText('REVOKED')).toBeInTheDocument()
    })

    it('preserves grants when products are refreshed after creation', async () => {
        const user = userEvent.setup()
        const grant = {
            id: 9,
            userId: 5,
            email: 'reader@example.com',
            productId: 1,
            productSlug: 'pro',
            productTitle: 'Pro',
            status: 'ACTIVE',
            source: 'MANUAL',
            externalSubscriptionId: null,
        }
        listTenantGrants
            .mockResolvedValueOnce({
                content: [],
                totalElements: 0,
                page: 0,
                size: 100,
            })
            .mockResolvedValue({
                content: [grant],
                totalElements: 1,
                page: 0,
                size: 100,
            })
        postTenantData.mockImplementation(async (path: string) => {
            if (path === 'tenant/subscriptions') {
                return grant
            }
            return packageProduct({id: 2, slug: 'plus', title: 'Plus'})
        })
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        await screen.findByRole('button', {name: 'Grant'})
        await user.type(screen.getByLabelText('Email'), 'reader@example.com')
        await user.click(screen.getByRole('button', {name: 'Grant'}))
        expect(await screen.findByText('reader@example.com')).toBeInTheDocument()

        await user.type(screen.getByLabelText('Slug'), 'plus')
        await user.type(screen.getByLabelText('Title'), 'Plus')
        await user.click(screen.getByRole('button', {name: 'Create'}))

        await waitFor(() => expect(listTenantProducts).toHaveBeenCalledTimes(2))
        expect(screen.getByText('reader@example.com')).toBeInTheDocument()
    })

    it('ignores a stale rules response after switching tenant sessions', async () => {
        const user = userEvent.setup()
        const pendingRules = deferred<ProductAccessRule[]>()
        getTenantData.mockReturnValueOnce(pendingRules.promise)
        const twoHostTenant = viewedTenant({
            domains: [
                {host: 'alpha-a.localhost', primary: true, verified: true},
                {host: 'tenant-b.localhost', primary: false, verified: true},
            ],
        })
        const {rerender} = render(
            <TenantProductsPanel sessionKey={0} tenant={twoHostTenant} />
        )

        await user.click(await screen.findByRole('button', {name: 'Edit rules'}))
        tenantTokenStore.setTokens(
            {access_token: 'tenant-b-access', expires_in: 900},
            'tenant-b.localhost',
        )
        rerender(<TenantProductsPanel sessionKey={1} tenant={twoHostTenant} />)
        pendingRules.resolve([
            {id: 77, scopeType: 'ALL_PODCASTS', scopeId: null, effect: 'ALLOW'},
        ] as ProductAccessRule[])

        await waitFor(() => expect(listTenantProducts).toHaveBeenCalledTimes(2))
        expect(screen.queryByText('ALL_PODCASTS')).not.toBeInTheDocument()
    })

    it('keeps the last selected product when an older rules request resolves late', async () => {
        const user = userEvent.setup()
        listTenantProducts.mockResolvedValue([
            packageProduct({id: 1, slug: 'pro', title: 'Pro'}),
            packageProduct({id: 2, slug: 'plus', title: 'Plus'}),
        ])
        const first = deferred<ProductAccessRule[]>()
        const second = deferred<ProductAccessRule[]>()
        getTenantData.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        const editButtons = await screen.findAllByRole('button', {name: 'Edit rules'})
        await user.click(editButtons[0])
        await user.click(editButtons[1])

        second.resolve([
            {id: 2, productId: 2, scopeType: 'PODCAST_SERIES', scopeId: 8, effect: 'ALLOW', createdAt: ''},
        ])
        expect(await screen.findByText('#8')).toBeInTheDocument()

        first.resolve([
            {id: 1, productId: 1, scopeType: 'PODCAST_SERIES', scopeId: 7, effect: 'ALLOW', createdAt: ''},
        ])
        await waitFor(() => expect(screen.queryByText('#7')).not.toBeInTheDocument())
        expect(screen.getByText('#8')).toBeInTheDocument()
        expect(screen.getByText('Rules for product 2')).toBeInTheDocument()
    })

    it('shows a loading state and keeps saving disabled when the rules load fails', async () => {
        const user = userEvent.setup()
        let reject!: (error: Error) => void
        const pending = new Promise<ProductAccessRule[]>((_resolve, fail) => {
            reject = fail
        })
        getTenantData.mockReturnValueOnce(pending)
        render(<TenantProductsPanel sessionKey={0} tenant={viewedTenant()} />)

        await user.click(await screen.findByRole('button', {name: 'Edit rules'}))

        expect(screen.getByText('Loading rules…')).toBeInTheDocument()
        expect(screen.getByRole('button', {name: 'Save rules'})).toBeDisabled()

        reject(new Error('unavailable'))

        expect(await screen.findByText('Could not load rules.')).toBeInTheDocument()
        expect(screen.getByRole('button', {name: 'Save rules'})).toBeDisabled()
    })

    it('blocks the panel when the active session belongs to another tenant', async () => {
        const viewed = viewedTenant({
            name: 'Beta B',
            primaryDomain: 'beta-b.localhost',
            domains: [{host: 'beta-b.localhost', primary: true, verified: true}],
        })

        render(<TenantProductsPanel sessionKey={0} tenant={viewed} />)

        expect(
            await screen.findByText(/does not belong to/)
        ).toBeInTheDocument()
        expect(screen.queryByRole('button', {name: 'Create'})).not.toBeInTheDocument()
        expect(screen.queryByRole('button', {name: 'Grant'})).not.toBeInTheDocument()
    })
})

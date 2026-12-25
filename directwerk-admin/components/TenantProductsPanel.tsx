'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useCallback, useEffect, useRef, useState, type FormEvent} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import EmptyState from '@directwerk/ui/components/empty-state'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import ListPanel, {ListPanelRow} from '@directwerk/ui/components/list-panel'
import ResponsiveTable from '@directwerk/ui/components/responsive-table'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@directwerk/ui/components/table'

import {
    deleteTenantData,
    getTenantData,
    getTenantEnvelope,
    getTenantPage,
    postTenantData,
    putTenantData,
} from '@/lib/api/tenantClient'
import {
    parseProductListEnvelope,
    parseSubscriptionGrantPage,
} from '@directwerk/api/validation/catalog'
import {AUTH_REQUIRED, CONFLICT, REQUEST_FAILED} from '@directwerk/api/constants'
import type {
    OfferingType,
    ProductAccessRule,
    SubscriptionGrant,
    SubscriptionProduct,
    TenantDetail,
} from '@directwerk/api/types'
import {
    clearTenantTokens,
    getTenantSessionHost,
    getTenantSessionHostSafe,
    subscribeToTenantTokenStore,
} from '@/lib/auth/tenantTokenStore'

interface TenantProductsPanelProps {
    sessionKey: number
    /** Tenant currently being viewed; used to detect a mismatched session. */
    tenant: TenantDetail
}

/**
 * Normalizes a tenant host for comparison (case-insensitive, no port).
 */
function normalizeHost(host: string): string {
    return host.trim().toLowerCase().split(':')[0] ?? ''
}

const GRANT_PAGE_SIZE = 100

/** Loads every manual grant page so grants beyond the first page stay reachable. */
async function loadAllGrants(): Promise<SubscriptionGrant[]> {
    const first = await getTenantPage(
        `tenant/subscriptions?page=0&size=${GRANT_PAGE_SIZE}`,
        parseSubscriptionGrantPage,
        'Could not load grants.',
    )
    const grants = [...first.content]
    const pageCount = Math.ceil(first.totalElements / first.size)
    for (let page = 1; page < pageCount; page += 1) {
        const next = await getTenantPage(
            `tenant/subscriptions?page=${page}&size=${GRANT_PAGE_SIZE}`,
            parseSubscriptionGrantPage,
            'Could not load grants.',
        )
        grants.push(...next.content)
    }
    return grants
}

/**
 * Manages tenant subscription products, access rules, and manual subscription grants.
 *
 * @param sessionKey - Identifier for the current tenant session.
 * @param tenant - The tenant whose page is being viewed. Mutations are only
 *   enabled when the active tenant session host belongs to this tenant.
 */
export default function TenantProductsPanel({
    sessionKey,
    tenant,
}: TenantProductsPanelProps) {
    const [hasSession, setHasSession] = useState(false)
    const [sessionHost, setSessionHost] = useState<string | null>(null)
    const [products, setProducts] = useState<SubscriptionProduct[]>([])
    const [selectedProductId, setSelectedProductId] = useState<number | null>(
        null
    )
    const [rules, setRules] = useState<ProductAccessRule[]>([])
    const [rulesLoading, setRulesLoading] = useState(false)
    const [rulesProductId, setRulesProductId] = useState<number | null>(null)
    const rulesRequestId = useRef(0)
    const [grants, setGrants] = useState<SubscriptionGrant[]>([])
    const [error, setError] = useState<string | null>(null)
    const [productsLoadError, setProductsLoadError] = useState(false)
    const [status, setStatus] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(false)

    const [newSlug, setNewSlug] = useState('')
    const [newTitle, setNewTitle] = useState('')
    const [newSortOrder, setNewSortOrder] = useState('0')
    const [newOfferingType, setNewOfferingType] = useState<OfferingType>(
        'LEVEL'
    )
    const [grantEmail, setGrantEmail] = useState('')
    const [grantProductId, setGrantProductId] = useState('')
    const [ruleScopeType, setRuleScopeType] = useState('ALL_PODCASTS')
    const [ruleScopeId, setRuleScopeId] = useState('')

    // Guards against slow responses for a previous tenant session
    // overwriting the current one (see audit page pattern).
    const latestRequestId = useRef(0)
    const grantsRequestId = useRef(0)
    const productsLoadFailed = useRef(false)
    const productsSession = useRef<{host: string; sessionKey: number} | null>(null)
    const sessionIdentity = useRef({
        generation: 0,
        host: getTenantSessionHostSafe(),
        sessionKey,
    })
    const observedHost = getTenantSessionHostSafe()
    if (
        sessionIdentity.current.host !== observedHost ||
        sessionIdentity.current.sessionKey !== sessionKey
    ) {
        sessionIdentity.current = {
            generation: sessionIdentity.current.generation + 1,
            host: observedHost,
            sessionKey,
        }
    }

    function captureSession(): {generation: number; host: string | null} {
        return {
            generation: sessionIdentity.current.generation,
            host: getTenantSessionHostSafe(),
        }
    }

    function isCurrentSession(captured: {
        generation: number
        host: string | null
    }): boolean {
        return (
            sessionIdentity.current.generation === captured.generation &&
            captured.host !== null &&
            getTenantSessionHostSafe() === captured.host
        )
    }

    const loadProducts = useCallback(() => {
        const host = getTenantSessionHost()
        if (!host) {
            latestRequestId.current += 1
            productsSession.current = null
            setHasSession(false)
            setSessionHost(null)
            setProducts([])
            setGrants([])
            setRules([])
            setSelectedProductId(null)
            return
        }

        const sessionChanged =
            productsSession.current?.host !== host ||
            productsSession.current?.sessionKey !== sessionKey
        productsSession.current = {host, sessionKey}

        const requestId = latestRequestId.current + 1
        latestRequestId.current = requestId

        setHasSession(true)
        setSessionHost(host)
        setIsLoading(true)
        setError(null)
        productsLoadFailed.current = false
        setProductsLoadError(false)
        // Drop previous-tenant data synchronously so it never flashes while
        // the new tenant's products load.
        setProducts([])
        setSelectedProductId(null)
        setRules([])
        if (sessionChanged) {
            setGrants([])
        }

        getTenantEnvelope(
            'tenant/products',
            parseProductListEnvelope,
            'Could not load products.',
        )
            .then((products) => {
                if (latestRequestId.current !== requestId) {
                    return
                }
                setProducts(products)
                const activeProducts = products.filter((product) => product.active)
                const firstActive = activeProducts[0]
                setGrantProductId((current) => {
                    if (
                        current !== '' &&
                        activeProducts.some(
                            (product) => String(product.id) === current
                        )
                    ) {
                        return current
                    }
                    return firstActive ? String(firstActive.id) : ''
                })
            })
            .catch((requestError: unknown) => {
                if (latestRequestId.current !== requestId) {
                    return
                }
                productsLoadFailed.current = true
                if (
                    requestError instanceof Error &&
                    requestError.message === AUTH_REQUIRED
                ) {
                    clearTenantTokens()
                    setHasSession(false)
                    setError('Tenant session expired. Sign in again.')
                    return
                }
                setProductsLoadError(true)
                setError('Could not load products (is SUBSCRIPTION enabled?).')
            })
            .finally(() => {
                if (latestRequestId.current !== requestId) {
                    return
                }
                setIsLoading(false)
            })

        const grantRequestId = ++grantsRequestId.current
        loadAllGrants()
            .then((loadedGrants) => {
                if (
                    latestRequestId.current !== requestId ||
                    grantsRequestId.current !== grantRequestId
                ) {
                    return
                }
                setGrants(loadedGrants)
            })
            .catch(() => {
                if (
                    latestRequestId.current !== requestId ||
                    grantsRequestId.current !== grantRequestId
                ) {
                    return
                }
                if (productsLoadFailed.current) {
                    return
                }
                setError('Could not load grants.')
            })
    }, [sessionKey])

    useEffect(() => {
        loadProducts()
    }, [loadProducts, sessionKey])

    // Keep the "which tenant are we acting on" indicator in sync when another
    // surface changes or ends the tenant session.
    useEffect(
        () =>
            subscribeToTenantTokenStore(() => {
                const host = getTenantSessionHostSafe()
                setSessionHost(host)
                if (host === null) {
                    latestRequestId.current += 1
                    productsSession.current = null
                    setHasSession(false)
                    setProducts([])
                    setGrants([])
                    setRules([])
                    setSelectedProductId(null)
                }
            }),
        []
    )

    async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault()
        const requestSession = captureSession()
        setError(null)
        setStatus(null)

        const slug = newSlug.trim()
        const title = newTitle.trim()
        if (slug.length === 0 || title.length === 0) {
            setError('Enter a product slug and title.')
            return
        }

        const sortOrder = Number.parseInt(newSortOrder, 10)
        try {
            await postTenantData<SubscriptionProduct>('tenant/products', {
                slug,
                title,
                sortOrder: Number.isSafeInteger(sortOrder) ? sortOrder : 0,
                offeringType: newOfferingType,
            })
            if (!isCurrentSession(requestSession)) {
                return
            }
            setNewSlug('')
            setNewTitle('')
            setStatus('Product created.')
            loadProducts()
        } catch (requestError: unknown) {
            if (!isCurrentSession(requestSession)) {
                return
            }
            if (
                requestError instanceof Error &&
                requestError.message === CONFLICT
            ) {
                setError('Product slug already exists.')
                return
            }
            setError('Could not create product.')
        }
    }

    async function handleDeactivate(productId: number): Promise<void> {
        const confirmed = window.confirm(
            'Deactivate this product? Existing subscribers keep access until their grants are revoked.',
        )
        if (!confirmed) {
            return
        }
        const requestSession = captureSession()
        setError(null)
        setStatus(null)
        try {
            await deleteTenantData<SubscriptionProduct>(`tenant/products/${productId}`)
            if (!isCurrentSession(requestSession)) {
                return
            }
            setStatus('Product deactivated.')
            loadProducts()
        } catch {
            if (!isCurrentSession(requestSession)) {
                return
            }
            setError('Could not deactivate product.')
        }
    }

    async function loadRules(productId: number): Promise<void> {
        const requestSession = captureSession()
        const requestId = ++rulesRequestId.current
        setSelectedProductId(productId)
        setError(null)
        // Discard the previous product's rules before the new ones arrive, and treat the product
        // as not loaded until its own response succeeded: saving an empty or stale list would
        // replace the selected product's rules (#1043).
        setRules([])
        setRulesLoading(true)
        setRulesProductId(null)
        try {
            const result = await getTenantData<ProductAccessRule[]>(
                `tenant/products/${productId}/rules`
            )
            if (!isCurrentSession(requestSession) || requestId !== rulesRequestId.current) {
                return
            }
            if (!Array.isArray(result)) {
                setError('Could not load rules.')
                return
            }
            setRules(result)
            setRulesProductId(productId)
        } catch {
            if (!isCurrentSession(requestSession) || requestId !== rulesRequestId.current) {
                return
            }
            setError('Could not load rules.')
        } finally {
            if (isCurrentSession(requestSession) && requestId === rulesRequestId.current) {
                setRulesLoading(false)
            }
        }
    }

    async function handleSaveRules(): Promise<void> {
        if (selectedProductId === null) {
            return
        }
        const requestSession = captureSession()

        setError(null)
        setStatus(null)

        let rulesPayload: Array<{scopeType: string; scopeId: number | null}>
        if (ruleScopeType === 'ALL_PODCASTS') {
            rulesPayload = [{scopeType: 'ALL_PODCASTS', scopeId: null}]
        } else {
            const scopeId = Number.parseInt(ruleScopeId.trim(), 10)
            if (!Number.isSafeInteger(scopeId) || scopeId < 1) {
                setError('Enter a valid scope ID (positive integer).')
                return
            }
            rulesPayload = [{scopeType: ruleScopeType, scopeId}]
        }

        const requestId = rulesRequestId.current
        const productId = selectedProductId
        try {
            const saved = await putTenantData<ProductAccessRule[]>(
                `tenant/products/${productId}/rules`,
                {rules: rulesPayload}
            )
            if (!isCurrentSession(requestSession) || requestId !== rulesRequestId.current) {
                return
            }
            setRules(Array.isArray(saved) ? saved : [])
            setStatus('Rules saved.')
        } catch {
            if (!isCurrentSession(requestSession)) {
                return
            }
            setError('Could not save rules (PACKAGE products only).')
        }
    }

    async function handleGrant(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault()
        const requestSession = captureSession()
        setError(null)
        setStatus(null)

        const email = grantEmail.trim()
        if (email.length === 0) {
            setError('Enter a subscriber email.')
            return
        }

        const productId = Number.parseInt(grantProductId, 10)
        if (!Number.isSafeInteger(productId) || productId < 1) {
            setError('Choose an active product to grant.')
            return
        }

        try {
            const grant = await postTenantData<SubscriptionGrant>(
                'tenant/subscriptions',
                {
                    email,
                    productId,
                }
            )
            if (!isCurrentSession(requestSession)) {
                return
            }
            grantsRequestId.current += 1
            setGrants((current) => [grant, ...current])
            setGrantEmail('')
            setStatus(`Granted ${grant.email} → ${grant.productTitle}`)
        } catch (requestError: unknown) {
            if (!isCurrentSession(requestSession)) {
                return
            }
            if (
                requestError instanceof Error &&
                requestError.message === REQUEST_FAILED
            ) {
                setError('Grant failed. User must be an active tenant member.')
                return
            }
            setError('Grant failed.')
        }
    }

    async function handleRevoke(subscriptionId: number): Promise<void> {
        const confirmed = window.confirm(
            `Revoke subscription ${subscriptionId}? The subscriber immediately loses access.`,
        )
        if (!confirmed) {
            return
        }
        const requestSession = captureSession()
        try {
            const revoked = await deleteTenantData<SubscriptionGrant>(
                `tenant/subscriptions/${subscriptionId}`
            )
            if (!isCurrentSession(requestSession)) {
                return
            }
            grantsRequestId.current += 1
            setGrants((current) =>
                current.map((grant) =>
                    grant.id === subscriptionId ? revoked : grant
                )
            )
            setStatus(`Revoked subscription ${subscriptionId}.`)
        } catch {
            if (!isCurrentSession(requestSession)) {
                return
            }
            setError('Revoke failed.')
        }
    }

    const viewedTenantHosts = new Set(
        [tenant.primaryDomain, ...tenant.domains.map((domain) => domain.host)]
            .filter(
                (host): host is string =>
                    typeof host === 'string' && host.length > 0
            )
            .map(normalizeHost)
    )
    const sessionBelongsToTenant =
        sessionHost !== null && viewedTenantHosts.has(normalizeHost(sessionHost))

    if (!hasSession) {
        return (
            <Card aria-labelledby="tenant-products-heading" role="region">
                <CardHeader>
                    <CardTitle id="tenant-products-heading">Products & grants</CardTitle>
                    <CardDescription>
                        Tenant subscription products, access rules, and manual
                        grants. Requires a tenant session because the platform
                        token cannot call tenant APIs.
                    </CardDescription>
                </CardHeader>
                <CardContent><EmptyState description="Sign in to a tenant session above to manage products." title="Tenant session required" /></CardContent>
            </Card>
        )
    }

    // The platform keeps one global tenant session, so viewing tenant B while
    // a tenant-A session is active would otherwise create/deactivate products
    // and grants on A. Block the whole panel until the session host belongs to
    // the tenant being viewed.
    if (!sessionBelongsToTenant) {
        return (
            <Card aria-labelledby="tenant-products-heading" role="region">
                <CardHeader>
                    <CardTitle id="tenant-products-heading">Products & grants</CardTitle>
                    <CardDescription>
                        {tenant.name} (tenant {tenant.id})
                    </CardDescription>
                </CardHeader>
                <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                    <Alert variant="destructive">
                        <AlertDescription>
                            Active tenant session is{' '}
                            <strong>{sessionHost}</strong>, which does not belong
                            to <strong>{tenant.name}</strong>. Products and
                            grants would be changed on the session&apos;s tenant
                            instead of the one you are viewing. Sign in above
                            with a host for this tenant before managing
                            products.
                        </AlertDescription>
                    </Alert>
                    {viewedTenantHosts.size > 0 ? (
                        <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                            Host{viewedTenantHosts.size === 1 ? '' : 's'} for
                            this tenant:{' '}
                            {[...viewedTenantHosts].join(', ')}
                        </p>
                    ) : null}
                </CardContent>
            </Card>
        )
    }

    const activeProducts = products.filter((product) => product.active)

    return (
        <Card aria-labelledby="tenant-products-heading" role="region">
            <CardHeader>
                <CardTitle id="tenant-products-heading">Products & grants</CardTitle>
                <CardDescription>
                    Tenant subscription products, PACKAGE access rules, and
                    manual subscription grants.
                </CardDescription>
            </CardHeader>
            <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 24})}>
            {error ? (
                <>
                    <Alert aria-live="polite" variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
                    <div>
                        <Button onClick={() => loadProducts()} type="button" variant="outline">
                            Retry
                        </Button>
                    </div>
                </>
            ) : null}
            {status ? (
                <p aria-live="polite" role="status" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                    {status}
                </p>
            ) : null}
            {isLoading ? <p aria-live="polite" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>Loading products…</p> : null}

            <SectionHeader
                description="LEVEL products gate by tier; PACKAGE products gate by access rules below."
                title="Create product"
            />
            <form className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})} onSubmit={(event) => void handleCreate(event)}>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="admin-product-slug">Slug</Label>
                    <Input
                        id="admin-product-slug"
                        onChange={(event) => setNewSlug(event.target.value)}
                        required
                        value={newSlug}
                    />
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="admin-product-title">Title</Label>
                    <Input
                        id="admin-product-title"
                        onChange={(event) => setNewTitle(event.target.value)}
                        required
                        value={newTitle}
                    />
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="admin-product-sort">Sort order</Label>
                    <Input
                        id="admin-product-sort"
                        onChange={(event) => setNewSortOrder(event.target.value)}
                        type="number"
                        value={newSortOrder}
                    />
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="admin-product-type">Offering type</Label>
                    <select className="dw-select" 
                        id="admin-product-type"
                        onChange={(event) =>
                            setNewOfferingType(
                                event.target.value as OfferingType
                            )
                        }
                        value={newOfferingType}
                    >
                        <option value="LEVEL">LEVEL</option>
                        <option value="PACKAGE">PACKAGE</option>
                    </select>
                </div>
                <Button className={style({width: 'fit', gridColumnStart: {default: 'auto', sm: 'span 2'}, gridColumnEnd: {default: 'auto', sm: 'span 2'}})} type="submit">Create</Button>
            </form>

            <SectionHeader
                description={products.length > 0 ? `${products.filter((product) => product.active).length} of ${products.length} active.` : undefined}
                title="Products"
            />
            {products.length === 0 ? (
                !isLoading && !productsLoadError ? (
                    <EmptyState
                        description="Create the first product to sell or grant access."
                        title="No products"
                    />
                ) : null
            ) : (
                <ResponsiveTable label="Subscription products">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead scope="col">Title</TableHead>
                            <TableHead scope="col">Type</TableHead>
                            <TableHead scope="col">Sort</TableHead>
                            <TableHead scope="col">Active</TableHead>
                            <TableHead scope="col">Rules</TableHead>
                            <TableHead scope="col">Actions</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {products.map((product) => (
                            <TableRow key={product.id}>
                                <TableCell>
                                    <span className={style({fontWeight: 'medium'})}>{product.title}</span>
                                    <span className={style({display: 'block', fontSize: 'ui-xs', color: 'neutral-subdued'})}>{product.slug}</span>
                                </TableCell>
                                <TableCell>{product.offeringType}</TableCell>
                                <TableCell>{product.sortOrder}</TableCell>
                                <TableCell><Badge variant={product.active ? 'default' : 'outline'}>{product.active ? 'Yes' : 'No'}</Badge></TableCell>
                                <TableCell>
                                    {product.offeringType === 'PACKAGE' ? (
                                        <Button
                                            onClick={() =>
                                                void loadRules(product.id)
                                            }
                                            type="button"
                                            variant="outline"
                                        >
                                            Edit rules
                                        </Button>
                                    ) : (
                                        '—'
                                    )}
                                </TableCell>
                                <TableCell>
                                    {product.active ? (
                                        <Button
                                            onClick={() => {
                                                void handleDeactivate(product.id)
                                            }}
                                            type="button"
                                            variant="outline"
                                        >
                                            Deactivate
                                        </Button>
                                    ) : (
                                        '—'
                                    )}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
                </ResponsiveTable>
            )}

            {selectedProductId !== null ? (
                <div className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                    <SectionHeader
                        description="PACKAGE products only. Saving replaces all rules for this product."
                        title={`Rules for product ${selectedProductId}`}
                    />
                    {rules.length > 0 ? (
                        <ListPanel aria-label={`Access rules for product ${selectedProductId}`}>
                            {rules.map((rule) => (
                                <ListPanelRow key={rule.id}>
                                    <span className={style({fontSize: 'body-sm'})}>
                                        <span className={style({fontWeight: 'medium'})}>{rule.scopeType}</span>
                                        {rule.scopeId !== null
                                            ? ` #${rule.scopeId}`
                                            : ''}
                                    </span>
                                    <Badge variant="outline">{rule.effect}</Badge>
                                </ListPanelRow>
                            ))}
                        </ListPanel>
                    ) : (
                        <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                            {rulesLoading ? 'Loading rules…' : 'No rules yet.'}
                        </p>
                    )}
                    <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 12})}>
                        <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                            <Label htmlFor="admin-rule-scope">Replace with</Label>
                            <select className="dw-select" 
                                id="admin-rule-scope"
                                onChange={(event) =>
                                    setRuleScopeType(event.target.value)
                                }
                                value={ruleScopeType}
                            >
                                <option value="ALL_PODCASTS">ALL_PODCASTS</option>
                                <option value="PODCAST_SERIES">
                                    PODCAST_SERIES
                                </option>
                                <option value="FORMAT">FORMAT</option>
                                <option value="CATEGORY">CATEGORY</option>
                            </select>
                        </div>
                        {ruleScopeType !== 'ALL_PODCASTS' ? (
                            <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                                <Label htmlFor="admin-rule-scope-id">Scope ID</Label>
                                <Input
                                    id="admin-rule-scope-id"
                                    onChange={(event) =>
                                        setRuleScopeId(event.target.value)
                                    }
                                    placeholder="scope id"
                                    type="number"
                                    value={ruleScopeId}
                                />
                            </div>
                        ) : null}
                        <Button
                            disabled={
                                rulesLoading || rulesProductId !== selectedProductId
                            }
                            onClick={() => void handleSaveRules()}
                            type="button"
                        >
                            Save rules
                        </Button>
                    </div>
                </div>
            ) : null}

            <SectionHeader
                description="Manual grants require an active tenant member. Stripe, Patreon, and Steady grant automatically via webhooks."
                title="Grant subscription"
            />
            <form className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})} onSubmit={(event) => void handleGrant(event)}>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="admin-grant-email">Email</Label>
                    <Input
                        id="admin-grant-email"
                        onChange={(event) => setGrantEmail(event.target.value)}
                        required
                        type="email"
                        value={grantEmail}
                    />
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="admin-grant-product">Product</Label>
                    <select className="dw-select" 
                        id="admin-grant-product"
                        onChange={(event) =>
                            setGrantProductId(event.target.value)
                        }
                        required
                        value={grantProductId}
                    >
                        {products
                            .filter((product) => product.active)
                            .map((product) => (
                                <option key={product.id} value={product.id}>
                                    {product.title}
                                </option>
                            ))}
                    </select>
                </div>
                <Button className={style({width: 'fit', gridColumnStart: {default: 'auto', sm: 'span 2'}, gridColumnEnd: {default: 'auto', sm: 'span 2'}})} disabled={activeProducts.length === 0} title={activeProducts.length === 0 ? 'Create an active product first.' : undefined} type="submit">Grant</Button>
            </form>

            {grants.length > 0 ? (
                <ResponsiveTable label="Manual subscription grants">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead scope="col">Email</TableHead>
                            <TableHead scope="col">Product</TableHead>
                            <TableHead scope="col">Status</TableHead>
                            <TableHead scope="col">Action</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {grants.map((grant) => (
                            <TableRow key={grant.id}>
                                <TableCell>{grant.email}</TableCell>
                                <TableCell>{grant.productTitle}</TableCell>
                                <TableCell><Badge variant="outline">{grant.status}</Badge></TableCell>
                                <TableCell>
                                    {grant.status === 'ACTIVE' ? (
                                        <Button
                                            onClick={() =>
                                                void handleRevoke(grant.id)
                                            }
                                            type="button"
                                            variant="destructive"
                                        >
                                            Revoke
                                        </Button>
                                    ) : (
                                        '—'
                                    )}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
                </ResponsiveTable>
            ) : null}
            </CardContent>
        </Card>
    )
}

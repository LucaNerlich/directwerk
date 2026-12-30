'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {useRouter, useSearchParams} from 'next/navigation'
import {Suspense, useCallback, useEffect, useRef, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardFooter, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import EmptyState from '@directwerk/ui/components/empty-state'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import StatCard from '@directwerk/ui/components/stat-card'

import {CardGridSkeleton} from '@/components/ContentLoadingSkeleton'
import SubscriberContextBanner from '@/components/SubscriberContextBanner'
import {
    createCheckoutSession,
    listPublicLevels,
    listPublicProducts,
} from '@/lib/api/client'
import {AUTH_REQUIRED} from '@directwerk/api/constants'
import type {LevelSummary, PublicProduct} from '@directwerk/api/types'
import {useSubscriberAuth} from '@/lib/auth/useSubscriberAuth'
import {formatMoney} from '@/lib/format/money'
import {userFacingBillingError} from '@/lib/billing/userFacingBillingError'
import {interpolate} from '@/lib/i18n/interpolate'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'
import {getWebClientTenantHost} from '@/lib/tenant/clientHost'

function PricingContent({
    initialProducts,
    initialLevels,
}: {
    initialProducts: PublicProduct[] | null
    initialLevels: LevelSummary[] | null
}): React.JSX.Element {
    const lang = useLocale()
    const {billing, common, errors, format} = useDictionary()
    const router = useRouter()
    const searchParams = useSearchParams()
    const pendingBuy = searchParams.get('buy') ?? ''
    const tenantHost = getWebClientTenantHost()
    const config = useSiteConfig()
    const {isAuthenticated} = useSubscriberAuth()
    const seeded =
        initialProducts !== null && initialLevels !== null
    const [products, setProducts] = useState<PublicProduct[]>(
        initialProducts ?? [],
    )
    const [levels, setLevels] = useState<LevelSummary[]>(initialLevels ?? [])
    const [error, setError] = useState<string | null>(null)
    const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(!seeded)
    const [busySlug, setBusySlug] = useState<string | null>(null)
    const resumedBuyRef = useRef(false)
    // Stable across retries of the same click, so a double click collapses to one session.
    const checkoutIntentsRef = useRef(new Map<string, string>())

    useEffect(() => {
        if (seeded) {
            return
        }
        let active = true
        Promise.all([
            listPublicProducts(),
            listPublicLevels(),
        ])
            .then(([productList, levelList]) => {
                if (!active) {
                    return
                }
                setProducts(productList)
                setLevels(levelList)
                setIsLoading(false)
            })
            .catch((requestError: unknown) => {
                if (!active) {
                    return
                }
                // Issue #339: raw upstream/transport text (invalid-envelope messages, HTTP
                // status + host) must not reach visitors — map to the localised fallback.
                void requestError
                setError(errors.pricingLoadFailed)
                setIsLoading(false)
            })

        return () => {
            active = false
        }
    }, [errors.pricingLoadFailed, tenantHost, seeded])

    const handleCheckout = useCallback(
        async (productSlug: string): Promise<void> => {
            setCheckoutMessage(null)
            if (!isAuthenticated) {
                router.push(
                    `${localizedPath(lang, '/login')}?returnTo=${encodeURIComponent(localizedPath(lang, `/pricing?buy=${encodeURIComponent(productSlug)}`))}`,
                )
                return
            }

            // Products without a price are not sellable yet — the button is
            // disabled, but the resumed `?buy=` flow must not slip past it.
            const product = products.find((item) => item.slug === productSlug)
            if (product !== undefined && product.priceCents === null) {
                setCheckoutMessage(billing.productNotPurchasable)
                return
            }

            setBusySlug(productSlug)
            let checkoutIntent = checkoutIntentsRef.current.get(productSlug)
            if (checkoutIntent === undefined) {
                checkoutIntent = crypto.randomUUID()
                checkoutIntentsRef.current.set(productSlug, checkoutIntent)
            }
            try {
                const checkoutUrl = await createCheckoutSession(
                    tenantHost,
                    productSlug,
                    checkoutIntent,
                )
                if (checkoutUrl !== null) {
                    window.location.assign(checkoutUrl)
                    return
                }
                setCheckoutMessage(billing.checkoutUrlInvalid)
            } catch (requestError: unknown) {
                if (
                    requestError instanceof Error &&
                    requestError.message === AUTH_REQUIRED
                ) {
                    router.push(
                        `${localizedPath(lang, '/login')}?returnTo=${encodeURIComponent(localizedPath(lang, `/pricing?buy=${encodeURIComponent(productSlug)}`))}`,
                    )
                    return
                }
                setCheckoutMessage(userFacingBillingError(requestError, 'checkout', errors))
            } finally {
                setBusySlug(null)
            }
        },
        [billing, errors, isAuthenticated, lang, products, router, tenantHost],
    )

    // A product chosen before login is preserved through auth via
    // `?buy=<slug>` and resumed automatically once the session exists.
    useEffect(() => {
        if (
            resumedBuyRef.current ||
            isLoading ||
            !isAuthenticated ||
            pendingBuy.length === 0
        ) {
            return
        }
        resumedBuyRef.current = true
        const known = products.some((product) => product.slug === pendingBuy)
        router.replace(localizedPath(lang, '/pricing'))
        if (known) {
            void handleCheckout(pendingBuy)
        } else {
            setCheckoutMessage(billing.productUnavailable)
        }
    }, [
        billing.productUnavailable,
        handleCheckout,
        isAuthenticated,
        isLoading,
        lang,
        pendingBuy,
        products,
        router,
    ])

    const hasLevelProducts = products.some(
        (product) => product.offeringType === 'LEVEL',
    )

    return (
        <PageStack className="dw-page-container">
            <PageHeader
                title={billing.title}
                description={
                    <>
                        {billing.descriptionBefore}
                        <strong>{config.tenant.name}</strong>
                        {billing.descriptionAfter}
                    </>
                }
            />
            <SubscriberContextBanner showWhenAuthenticated={false} />

            <section className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', sm: 'repeat(3, 1fr)'}})}>
                <StatCard
                    hint={billing.step1Hint}
                    label={billing.step1Label}
                    value={billing.step1Value}
                />
                <StatCard
                    hint={billing.step2Hint}
                    label={billing.step2Label}
                    value={billing.step2Value}
                />
                <StatCard
                    footer={
                        <>
                            {billing.step3FooterBefore}
                            <Link className="dw-link" href={localizedPath(lang, '/checkout/success')}>
                                {billing.step3SuccessLink}
                            </Link>
                            {billing.step3FooterMid}
                            <Link className="dw-link" href={localizedPath(lang, '/checkout/cancel')}>
                                {billing.step3CancelLink}
                            </Link>
                            {billing.step3FooterAfter}
                        </>
                    }
                    label={billing.step3Label}
                    value={billing.step3Value}
                />
            </section>
            {isLoading ? (
                <div role="status" aria-busy="true" aria-label={common.loadingPricing}>
                    <CardGridSkeleton cards={3} columns={3} />
                </div>
            ) : null}
            {error !== null ? (
                <Alert variant="destructive" role="alert">
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            ) : null}
            {checkoutMessage !== null ? (
                <Alert role="status">
                    <AlertDescription>{checkoutMessage}</AlertDescription>
                </Alert>
            ) : null}
            {!isLoading && levels.length > 0 && !hasLevelProducts ? (
                <section className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                    <SectionHeader
                        description={billing.levelsDescription}
                        title={billing.levelsTitle}
                    />
                    <ol className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)'}})}>
                        {levels.map((level) => (
                            <li key={level.id}>
                                <StatCard
                                    hint={interpolate(format.rank, {order: level.sortOrder})}
                                    label={common.level}
                                    value={level.title}
                                />
                            </li>
                        ))}
                    </ol>
                </section>
            ) : null}
            {!isLoading && error === null ? (
                products.length === 0 ? (
                    <EmptyState
                        title={billing.emptyProductsTitle}
                        description={billing.emptyProductsDescription}
                    />
                ) : (
                    <div className={style({display: 'grid', gap: 20, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)'}})}>
                        {products.map((product) => (
                            <Card key={product.slug} className={style({display: 'flex', flexDirection: 'column'})}>
                                <CardHeader className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                                    <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                                        <Badge variant="outline">
                                            {product.offeringType === 'LEVEL' ? common.level : common.package}
                                        </Badge>
                                    </div>
                                    <CardTitle>{product.title}</CardTitle>
                                </CardHeader>
                                <CardContent className={style({flexGrow: 1, flexBasis: 0, font: 'body-sm', color: 'neutral-subdued'})}>
                                    <p className={style({font: 'body-lg', fontWeight: 'bold', color: 'neutral'})}>
                                        {formatMoney(
                                            product.priceCents,
                                            product.currency,
                                            product.billingInterval,
                                            lang,
                                            format,
                                        )}
                                    </p>
                                    {product.description !== null && product.description !== '' ? (
                                        <p className={style({marginTop: 12})}>{product.description}</p>
                                    ) : null}
                                </CardContent>
                                <CardFooter>
                                    <Button
                                        className={style({width: 'full'})}
                                        disabled={busySlug === product.slug || product.priceCents === null}
                                        onClick={() => {
                                            void handleCheckout(product.slug)
                                        }}
                                        type="button"
                                    >
                                        {busySlug === product.slug
                                            ? '…'
                                            : product.priceCents === null
                                              ? billing.ctaSoon
                                              : isAuthenticated
                                                ? billing.ctaCheckout
                                                : billing.ctaLoginChoose}
                                    </Button>
                                </CardFooter>
                            </Card>
                        ))}
                    </div>
                )
            ) : null}
            <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                <Link className="dw-link" href={localizedPath(lang, '/register')}>{billing.footerRegister}</Link>
                {' · '}
                <Link className="dw-link" href={localizedPath(lang, '/account')}>{billing.footerAccount}</Link>
                {' · '}
                <Link className="dw-link" href={localizedPath(lang, '/downloads')}>{billing.footerDownloads}</Link>
            </p>
        </PageStack>
    )
}

export default function PricingClient({
    initialProducts,
    initialLevels,
}: {
    initialProducts: PublicProduct[] | null
    initialLevels: LevelSummary[] | null
}): React.JSX.Element {
    const {common} = useDictionary()
    return (
        <Suspense
            fallback={
                <PageStack className="dw-page-container">
                    <div role="status" aria-busy="true" aria-label={common.loadingPricing}>
                        <CardGridSkeleton cards={3} columns={3} />
                    </div>
                </PageStack>
            }
        >
            <PricingContent
                initialLevels={initialLevels}
                initialProducts={initialProducts}
            />
        </Suspense>
    )
}

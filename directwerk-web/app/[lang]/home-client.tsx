'use client'
import {ButtonLink} from '@directwerk/ui/components/button'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {useEffect, useRef, useState} from 'react'

import EmptyState from '@directwerk/ui/components/empty-state'
import FeatureCard from '@directwerk/ui/components/feature-card'
import SectionHeader from '@directwerk/ui/components/section-header'

import AccessPolicyBadge from '@/components/AccessPolicyBadge'
import BrandLogo from '@/components/BrandLogo'
import {CardGridSkeleton, HeroSkeleton} from '@/components/ContentLoadingSkeleton'
import HomeHeroImage from '@/components/HomeHeroImage'
import HomeHeroMotif from '@/components/HomeHeroMotif'
import SubscriberContextBanner from '@/components/SubscriberContextBanner'
import {
    listMyArticles,
    listMyEpisodes,
    listPublicArticles,
    listPublicEpisodes,
    listPublicProducts,
} from '@/lib/api/client'
import type {PublicEpisode, PublicProduct} from '@directwerk/api/types'
import type {PublicArticleListItem} from '@/lib/publicContent/articleListProjection'
import {formatDuration} from '@/lib/format/content'
import {formatPublishedAt} from '@/lib/format/dateTime'
import {formatMoney} from '@/lib/format/money'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'
import {getWebClientTenantHost} from '@/lib/tenant/clientHost'
import {useSubscriberAuth} from '@/lib/auth/useSubscriberAuth'

export interface HomeInitialData {
    /** Server-rendered public catalog; `null` when the upstream call failed. */
    episodes: PublicEpisode[] | null
    articles: PublicArticleListItem[] | null
    products: PublicProduct[] | null
}

/**
 * Renders the tenant home from server-seeded catalogs and refreshes enabled
 * content after authentication changes.
 */
export default function HomeClient({
    initialData,
}: {
    initialData: HomeInitialData
}): React.JSX.Element {
    const lang = useLocale()
    const {common, format, home, nav} = useDictionary()
    const config = useSiteConfig()
    const {isAuthenticated} = useSubscriberAuth()
    const title = config.branding.siteTitle ?? config.tenant.name
    const showPodcast = config.enabledModules.includes('PODCAST')
    const showArticles =
        config.enabledModules.includes('DIGITAL_CONTENT') || showPodcast
    const showPricing = config.enabledModules.includes('SUBSCRIPTION')
    const tenantHost = getWebClientTenantHost()
    const showFeeds =
        config.enabledModules.includes('PODCAST_RSS') ||
        config.enabledModules.includes('ARTICLE_RSS')
    const [latestEpisode, setLatestEpisode] = useState<PublicEpisode | null>(
        initialData.episodes?.[0] ?? null,
    )
    const [latestArticle, setLatestArticle] = useState<PublicArticleListItem | null>(
        initialData.articles?.[0] ?? null,
    )
    const [products, setProducts] = useState<PublicProduct[]>(
        initialData.products?.slice(0, 3) ?? [],
    )
    // Only show skeletons when the server could not seed an enabled surface.
    const initialComplete =
        (showPodcast ? initialData.episodes !== null : true) &&
        (showArticles ? initialData.articles !== null : true) &&
        (showPricing ? initialData.products !== null : true)
    const [isLoading, setIsLoading] = useState(!initialComplete)
    const wasAuthenticatedRef = useRef(isAuthenticated)

    useEffect(() => {
        const wasAuthenticated = wasAuthenticatedRef.current
        wasAuthenticatedRef.current = isAuthenticated
        // Nothing to do when the server already seeded an anonymous visitor's
        // surfaces, but drop any entitled data fetched before a logout so the
        // page does not keep showing paid badges to a signed-out visitor.
        if (!isAuthenticated && initialComplete) {
            if (wasAuthenticated) {
                setLatestEpisode(initialData.episodes?.[0] ?? null)
                setLatestArticle(initialData.articles?.[0] ?? null)
                setProducts(initialData.products?.slice(0, 3) ?? [])
            }
            return
        }
        let active = true
        const loads: Array<Promise<void>> = []
        if (showPodcast) {
            loads.push(
                (isAuthenticated
                    ? listMyEpisodes().then((mine) => (mine.length > 0 ? mine : listPublicEpisodes()))
                    : listPublicEpisodes()
                ).then((episodes) => {
                    if (active) {
                        setLatestEpisode(episodes[0] ?? null)
                    }
                }),
            )
        }
        if (showArticles) {
            loads.push(
                (isAuthenticated
                    ? listMyArticles().then((mine) => (mine.length > 0 ? mine : listPublicArticles()))
                    : listPublicArticles()
                ).then((articles) => {
                    if (active) {
                        setLatestArticle(articles[0] ?? null)
                    }
                }),
            )
        }
        if (showPricing) {
            loads.push(
                listPublicProducts().then((productList) => {
                    if (active) {
                        setProducts(productList.slice(0, 3))
                    }
                }),
            )
        }
        void Promise.allSettled(loads).finally(() => {
            if (active) {
                setIsLoading(false)
            }
        })
        return () => {
            active = false
        }
    }, [showArticles, showPodcast, showPricing, tenantHost, isAuthenticated, initialComplete])

    const primaryHref = showPodcast
        ? latestEpisode !== null
            ? localizedPath(lang, `/episodes/${encodeURIComponent(latestEpisode.slug)}`)
            : localizedPath(lang, '/episodes')
        : showArticles
          ? latestArticle !== null
              ? localizedPath(lang, `/articles/${encodeURIComponent(latestArticle.slug)}`)
              : localizedPath(lang, '/articles')
          : localizedPath(lang, '/register')
    const primaryLabel = showPodcast
        ? latestEpisode !== null
            ? home.ctaLatestEpisode
            : home.ctaEpisodes
        : showArticles
          ? home.ctaArticles
          : nav.register

    const quickLinks = [
        showPodcast
            ? {href: localizedPath(lang, '/episodes'), label: nav.allEpisodes}
            : null,
        showArticles
            ? {href: localizedPath(lang, '/articles'), label: nav.allArticles}
            : null,
        showPricing
            ? {href: localizedPath(lang, '/pricing'), label: nav.membership}
            : null,
        showFeeds ? {href: localizedPath(lang, '/feeds'), label: nav.rssFeeds} : null,
        {
            href: localizedPath(lang, isAuthenticated ? '/account' : '/login'),
            label: isAuthenticated ? nav.myAccount : nav.login,
        },
    ].filter((item): item is {href: string; label: string} => item !== null)

    const heroImageSrc =
        latestEpisode?.coverImageUrl ?? latestArticle?.heroImageUrl ?? null
    const heroImageAlt =
        latestEpisode?.coverImageUrl != null
            ? latestEpisode.title
            : latestArticle?.heroImageUrl != null
              ? latestArticle.title
              : title

    return (
        <div>
            {isLoading ? (
                <div
                    aria-busy="true"
                    aria-label={common.loadingHome}
                    className="dw-page-container"
                    role="status"
                >
                    <HeroSkeleton />
                </div>
            ) : (
                <section className="dw-home-hero">
                    <div className={style({marginX: 'auto', display: 'grid', width: 'full', maxWidth: 1152, alignItems: 'center', gap: {default: 32, lg: 48}, paddingX: {default: 16, sm: 24, lg: 32}, gridTemplateColumns: {default: 'auto', lg: 'minmax(0,1.05fr) minmax(0,0.95fr)'}})}>
                        <div className={style({minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24, borderRadius: 'xl', padding: {default: 24, sm: 32}}) + ' dw-glass dw-home-hero-panel'}>
                            <BrandLogo
                                className={style({maxHeight: 80, maxWidth: 'min(100%,16rem)'})}
                                logoUrl={config.branding.logoUrl}
                                name={title}
                                priority={heroImageSrc === null}
                            />
                            <h1 className={style({overflowWrap: 'anywhere', textWrap: 'pretty', font: {default: 'heading-2xl', sm: 'heading-2xl', lg: 'heading-3xl'}, fontWeight: 'bold', color: 'neutral'})}>
                                {title}
                            </h1>
                            <p className={style({maxWidth: 576, textWrap: 'pretty', font: {default: 'body', sm: 'body-lg'}, color: 'neutral-subdued'})}>
                                {showPodcast ? home.taglinePodcast : home.taglineArticles}
                            </p>
                            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 12})}>
                                <ButtonLink href={primaryHref} size={'lg'}>
                                    {primaryLabel}
                                </ButtonLink>
                                {showPricing ? (
                                    <ButtonLink href={localizedPath(lang, '/pricing')} variant={'outline'} size={'lg'}>
                                        {nav.membership}
                                    </ButtonLink>
                                ) : (
                                    <ButtonLink href={localizedPath(lang, '/register')} variant={'outline'} size={'lg'}>
                                        {nav.register}
                                    </ButtonLink>
                                )}
                            </div>
                        </div>
                        <div className={style({marginX: {default: 'auto', lg: 0}, width: 'full', maxWidth: {default: 448, lg: 'none'}})}>
                            {heroImageSrc !== null ? (
                                <HomeHeroImage
                                    alt={heroImageAlt}
                                    priority
                                    src={heroImageSrc}
                                />
                            ) : (
                                <HomeHeroMotif
                                    showAudio={showPodcast || !showArticles}
                                    showText={showArticles || !showPodcast}
                                />
                            )}
                        </div>
                    </div>
                </section>
            )}

            <div className="dw-page-container">
                <div className={style({marginX: 'auto', maxWidth: 1152})}>
                    <SubscriberContextBanner />
                </div>

                {quickLinks.length > 0 && !isLoading ? (
                    <nav
                        aria-label={nav.quickAccess}
                        className={style({marginX: 'auto', marginTop: 24, display: 'flex', maxWidth: 1152, flexWrap: 'wrap', columnGap: 16, rowGap: 8, borderRadius: 'xl', paddingX: 16, paddingY: 12, font: 'body-sm', color: 'neutral-subdued'}) + ' dw-neo'}
                    >
                        {quickLinks.map((item) => (
                            <Link
                                className={style({display: 'inline-flex', minHeight: 44, alignItems: 'center'}) + ' dw-nav-link'}
                                href={item.href}
                                key={item.href}
                            >
                                {item.label}
                            </Link>
                        ))}
                    </nav>
                ) : null}

                {isLoading ? (
                    <div
                        aria-busy="true"
                        aria-label={common.loadingContent}
                        className={style({marginX: 'auto', marginTop: 32, maxWidth: 1152})}
                        role="status"
                    >
                        <CardGridSkeleton cards={2} columns={2} />
                    </div>
                ) : latestEpisode !== null || latestArticle !== null ? (
                    <section className={style({marginX: 'auto', marginTop: 32, display: 'grid', maxWidth: 1152, gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})}>
                        {latestEpisode !== null ? (
                            <FeatureCard
                                className="dw-neo"
                                description={
                                    <>
                                        <span className={style({display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                                            <AccessPolicyBadge
                                                policy={latestEpisode.accessPolicy}
                                                isEntitled={
                                                    latestEpisode.accessPolicy === 'PAID'
                                                        ? latestEpisode.audioCdnUrl !== null
                                                        : undefined
                                                }
                                            />
                                            {formatPublishedAt(
                                                latestEpisode.publishedAt,
                                                lang,
                                                format,
                                            )}
                                            {formatDuration(latestEpisode.durationSeconds) !==
                                            null
                                                ? ` · ${formatDuration(latestEpisode.durationSeconds)}`
                                                : null}
                                        </span>
                                        <span className={style({marginTop: 12, display: 'block'})}>
                                            <Link className="dw-link" href={localizedPath(lang, '/episodes')}>
                                                {nav.allEpisodes}
                                            </Link>
                                        </span>
                                    </>
                                }
                                eyebrow={home.latestEpisodeEyebrow}
                                title={
                                    <Link
                                        className="dw-link"
                                        href={localizedPath(
                                            lang,
                                            `/episodes/${encodeURIComponent(latestEpisode.slug)}`,
                                        )}
                                    >
                                        {latestEpisode.episodeNumber !== null
                                            ? `#${latestEpisode.episodeNumber} `
                                            : ''}
                                        {latestEpisode.title}
                                    </Link>
                                }
                            />
                        ) : null}
                        {latestArticle !== null ? (
                            <FeatureCard
                                className="dw-glass"
                                description={
                                    <>
                                        <span className={style({display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                                            <AccessPolicyBadge
                                                policy={latestArticle.accessPolicy}
                                                isEntitled={
                                                    latestArticle.accessPolicy === 'PAID'
                                                        ? latestArticle.bodyUnlocked
                                                        : undefined
                                                }
                                            />
                                            {formatPublishedAt(
                                                latestArticle.publishedAt,
                                                lang,
                                                format,
                                            )}
                                        </span>
                                        {latestArticle.excerpt !== null &&
                                        latestArticle.excerpt.length > 0 ? (
                                            <span className={style({marginTop: 8, display: 'block', lineClamp: 2})}>
                                                {latestArticle.excerpt}
                                            </span>
                                        ) : null}
                                        <span className={style({marginTop: 12, display: 'block'})}>
                                            <Link className="dw-link" href={localizedPath(lang, '/articles')}>
                                                {nav.allArticles}
                                            </Link>
                                        </span>
                                    </>
                                }
                                eyebrow={home.latestArticleEyebrow}
                                title={
                                    <Link
                                        className="dw-link"
                                        href={localizedPath(
                                            lang,
                                            `/articles/${encodeURIComponent(latestArticle.slug)}`,
                                        )}
                                    >
                                        {latestArticle.title}
                                    </Link>
                                }
                            />
                        ) : null}
                    </section>
                ) : null}

                {showPricing && products.length > 0 ? (
                    <section className={style({marginX: 'auto', marginTop: 32, maxWidth: 1152, display: 'flex', flexDirection: 'column', gap: 16})}>
                        <SectionHeader
                            description={home.productsDescription}
                            title={home.productsTitle}
                        />
                        <ul className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', sm: 'repeat(3, 1fr)'}})}>
                            {products.map((product) => (
                                <li key={product.slug}>
                                    <FeatureCard
                                        className="dw-glass"
                                        description={
                                            <>
                                                {product.offeringType === 'LEVEL'
                                                    ? common.level
                                                    : common.package}
                                                {' · '}
                                                {formatMoney(
                                                    product.priceCents,
                                                    product.currency,
                                                    product.billingInterval,
                                                    lang,
                                                    format,
                                                )}
                                                {product.description !== null &&
                                                product.description.length > 0 ? (
                                                    <span className={style({marginTop: 8, display: 'block', lineClamp: 3})}>
                                                        {product.description}
                                                    </span>
                                                ) : null}
                                            </>
                                        }
                                        title={product.title}
                                    />
                                </li>
                            ))}
                        </ul>
                        <p className={style({font: 'body-sm'})}>
                            <Link className="dw-link" href={localizedPath(lang, '/pricing')}>
                                {home.allMemberships}
                            </Link>
                        </p>
                    </section>
                ) : null}

                {showFeeds ? (
                    <p className={style({marginX: 'auto', marginTop: 32, maxWidth: 1152, font: 'body-sm', color: 'neutral-subdued'})}>
                        {showPodcast && showArticles
                            ? home.feedHintBoth
                            : showPodcast
                              ? home.feedHintPodcast
                              : home.feedHintArticles}
                        <Link
                            className="dw-link"
                            href={localizedPath(lang, '/feeds')}
                        >
                            {home.openFeeds}
                        </Link>
                    </p>
                ) : null}

                {!isLoading &&
                (showPodcast || showArticles) &&
                latestEpisode === null &&
                latestArticle === null ? (
                    <div className={style({marginX: 'auto', marginTop: 32, maxWidth: 1152})}>
                        <EmptyState
                            title={home.emptyTitle}
                            description={home.emptyDescription}
                            action={
                                showPricing ? (
                                    <ButtonLink href={localizedPath(lang, '/pricing')} variant={'outline'}>
                                        {common.viewMembership}
                                    </ButtonLink>
                                ) : undefined
                            }
                        />
                    </div>
                ) : null}
            </div>
        </div>
    )
}

'use client'
import ButtonLink from '@/components/ButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import SectionHeader from '@directwerk/ui/components/section-header'

import FeedUrlDisplay from '@/components/FeedUrlDisplay'
import HowToSubscribe from '@/components/HowToSubscribe'
import {ListPanelSkeleton} from '@/components/ContentLoadingSkeleton'
import type {ArticleFeedView, SubscriberFeedView} from '@directwerk/api/types'
import {useArticleFeeds} from '@/lib/auth/useArticleFeeds'
import {useSubscriberAuth} from '@/lib/auth/useSubscriberAuth'
import {useSubscriberFeeds} from '@/lib/auth/useSubscriberFeeds'
import {useDelayedEmptyReload} from '@/lib/feeds/useDelayedEmptyReload'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'

export type PrivateFeedOnboardingVariant = 'full' | 'compact'

export interface PrivateFeedOnboardingProps {
    /**
     * `full` — checkout / setup: URL + how-to + app checklist.
     * `compact` — account: URL + link to feeds (no how-to card).
     */
    variant?: PrivateFeedOnboardingVariant
    /** When false, skip feed fetch (e.g. checkout still polling entitlements). */
    enabled?: boolean
}

function defaultFeedOf<T extends {isDefault: boolean}>(feeds: T[]): T | null {
    return feeds.find((feed) => feed.isDefault) ?? null
}

function PodcastAppChecklist(): React.JSX.Element {
    const {feeds} = useDictionary()
    return (
        <ul className={style({display: 'grid', gap: 8, gridTemplateColumns: {default: 'auto', sm: 'repeat(3, 1fr)'}})}>
            {[
                feeds.onboardingAppApple,
                feeds.onboardingAppSpotify,
                feeds.onboardingAppAntennaPod,
            ].map((label) => (
                <li
                    className={style({borderRadius: 'lg', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'neutral-subtle', paddingX: 12, paddingY: 8, fontSize: 'body-sm', fontWeight: 'medium'})}
                    key={label}
                >
                    {label}
                </li>
            ))}
        </ul>
    )
}

function FeedBlock({
    title,
    description,
    feed,
    emptyTitle,
    emptyDescription,
    isLoading,
    error,
    onRetry,
    preparing,
}: {
    title: string
    description: string
    feed: SubscriberFeedView | ArticleFeedView | null
    emptyTitle: string
    emptyDescription: string
    isLoading: boolean
    error: string | null
    onRetry: () => void
    preparing: boolean
}): React.JSX.Element {
    const lang = useLocale()
    const {common, feeds, nav} = useDictionary()

    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
            <div className={style({display: 'flex', flexDirection: 'column', gap: 4})}>
                <h3 className={style({fontSize: 'body', fontWeight: 'bold'})}>{title}</h3>
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{description}</p>
            </div>
            {error !== null ? (
                <Alert variant="destructive">
                    <AlertDescription className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 12, alignItems: {sm: 'center'}, justifyContent: {sm: 'space-between'}})}>
                        <span>{error}</span>
                        <Button onClick={onRetry} size="sm" type="button" variant="outline">
                            {common.retry}
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : null}
            {isLoading || preparing ? (
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <ListPanelSkeleton rows={1} />
                    {preparing ? (
                        <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">
                            {feeds.onboardingPreparing}
                        </p>
                    ) : null}
                </div>
            ) : null}
            {!isLoading && !preparing && error === null && feed === null ? (
                <EmptyState
                    className={style({minHeight: 160, paddingY: 32})}
                    description={emptyDescription}
                    title={emptyTitle}
                    action={
                        <ButtonLink href={localizedPath(lang, '/pricing')}>
                            {nav.viewPlans}
                        </ButtonLink>
                    }
                />
            ) : null}
            {!isLoading && !preparing && feed !== null ? (
                <FeedUrlDisplay
                    description={
                        feed.enabled ? undefined : feeds.onboardingFeedDisabledHint
                    }
                    title={feed.title}
                    url={feed.url}
                />
            ) : null}
        </div>
    )
}

/**
 * Guides new subscribers to copy their private feed URL and add it in a
 * podcast app / feed reader. Reuses `GET /me/feeds` (+ article twin).
 */
export default function PrivateFeedOnboarding({
    variant = 'full',
    enabled = true,
}: PrivateFeedOnboardingProps): React.JSX.Element | null {
    const lang = useLocale()
    const {account, feeds, nav} = useDictionary()
    const siteConfig = useSiteConfig()
    const {isAuthenticated} = useSubscriberAuth()

    const privateFeeds = siteConfig?.enabledModules.includes('SUBSCRIPTION') ?? false
    const showPodcast =
        enabled &&
        isAuthenticated &&
        privateFeeds && (siteConfig?.enabledModules.includes('PODCAST_RSS') ?? false)
    const showArticles =
        enabled &&
        isAuthenticated &&
        privateFeeds && (siteConfig?.enabledModules.includes('ARTICLE_RSS') ?? false)

    const podcastQuery = useSubscriberFeeds(showPodcast)
    const articleQuery = useArticleFeeds(showArticles)

    const defaultPodcast = defaultFeedOf(podcastQuery.feeds)
    const defaultArticle = defaultFeedOf(articleQuery.feeds)
    const podcastPreparing = useDelayedEmptyReload({
        enabled: showPodcast,
        error: podcastQuery.error,
        hasDefault: defaultPodcast !== null,
        isLoading: podcastQuery.isLoading,
        reload: podcastQuery.reload,
    })
    const articlePreparing = useDelayedEmptyReload({
        enabled: showArticles,
        error: articleQuery.error,
        hasDefault: defaultArticle !== null,
        isLoading: articleQuery.isLoading,
        reload: articleQuery.reload,
    })

    if (!showPodcast && !showArticles) {
        return null
    }

    const compact = variant === 'compact'

    return (
        <section
            aria-labelledby="private-feed-onboarding-title"
            className={style({display: 'flex', flexDirection: 'column', gap: 20, borderRadius: 'xl', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'layer-1', padding: 20, boxShadow: 'elevated'})}
        >
            <SectionHeader
                description={
                    compact
                        ? account.privateFeedDesc
                        : feeds.onboardingDesc
                }
                id="private-feed-onboarding-title"
                title={
                    compact ? account.privateFeedTitle : feeds.onboardingTitle
                }
            />

            {showPodcast ? (
                <FeedBlock
                    description={
                        compact
                            ? feeds.onboardingFeedHintPodcast
                            : feeds.defaultPodcastDesc
                    }
                    emptyDescription={feeds.privateEmptyPodcastDesc}
                    emptyTitle={feeds.privateEmptyPodcastTitle}
                    error={podcastQuery.error}
                    feed={defaultPodcast}
                    isLoading={podcastQuery.isLoading}
                    onRetry={podcastQuery.reload}
                    preparing={podcastPreparing}
                    title={feeds.defaultPodcastTitle}
                />
            ) : null}

            {showArticles ? (
                <FeedBlock
                    description={
                        compact
                            ? feeds.onboardingFeedHintArticles
                            : feeds.defaultArticlesDesc
                    }
                    emptyDescription={feeds.privateEmptyArticlesDesc}
                    emptyTitle={feeds.privateEmptyArticlesTitle}
                    error={articleQuery.error}
                    feed={defaultArticle}
                    isLoading={articleQuery.isLoading}
                    onRetry={articleQuery.reload}
                    preparing={articlePreparing}
                    title={feeds.defaultArticlesTitle}
                />
            ) : null}

            {!compact && showPodcast ? <PodcastAppChecklist /> : null}

            {!compact ? (
                <HowToSubscribe
                    articles={showArticles}
                    framed={false}
                    podcast={showPodcast}
                />
            ) : null}

            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 12})}>
                <ButtonLink href={localizedPath(lang, '/feeds?setup=1')} variant={compact ? 'outline' : 'default'}>
                    {nav.manageFeedsLink}
                </ButtonLink>
            </div>
        </section>
    )
}

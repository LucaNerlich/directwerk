'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {Suspense, useState} from 'react'
import useSWR from 'swr'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button, ButtonLink} from '@directwerk/ui/components/button'
import ConfirmDialog from '@directwerk/ui/components/confirm-dialog'
import EmptyState from '@directwerk/ui/components/empty-state'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import ListPanel, {ListPanelRow} from '@directwerk/ui/components/list-panel'
import SectionHeader from '@directwerk/ui/components/section-header'

import CustomFeedsPanel, {
    articleCustomFeedsConfig,
    podcastCustomFeedsConfig,
} from '@/components/CustomFeedsPanel'
import FeedSetupBanner from '@/components/FeedSetupBanner'
import FeedUrlDisplay from '@/components/FeedUrlDisplay'
import HowToSubscribe from '@/components/HowToSubscribe'
import {ListPanelSkeleton} from '@/components/ContentLoadingSkeleton'
import SubscriberContextBanner from '@/components/SubscriberContextBanner'
import {
    listPublicSeries,
    rotateDefaultArticleFeedToken,
    rotateDefaultFeedToken,
    setDefaultArticleFeedEnabled,
    setDefaultFeedEnabled,
} from '@/lib/api/client'
import type {
    ArticleFeedView,
    PublicSeries,
    SubscriberFeedView,
} from '@directwerk/api/types'
import {useSubscriberAuth} from '@/lib/auth/useSubscriberAuth'
import {useArticleFeeds} from '@/lib/auth/useArticleFeeds'
import {useSubscriberFeeds} from '@/lib/auth/useSubscriberFeeds'
import {formatPublishedAt} from '@/lib/format/dateTime'
import {interpolate} from '@/lib/i18n/interpolate'
import type {Dictionary} from '@/lib/i18n/dictionary'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'
import {getWebClientTenantHost} from '@/lib/tenant/clientHost'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'
import {userFacingFeedsError} from '@/lib/billing/userFacingBillingError'
import {useDelayedEmptyReload} from '@/lib/feeds/useDelayedEmptyReload'
import {
    webPublicArticleFeedUrl,
    webPublicPodcastFeedUrl,
} from '@/lib/feeds/webPublicFeedUrl'

type FeedKind = 'podcast' | 'articles'

interface FeedActionState {
    togglePending: boolean
    rotatePending: boolean
    toggleError: string | null
    rotateError: string | null
    customError: string | null
}

const INITIAL_FEED_ACTIONS: Record<FeedKind, FeedActionState> = {
    podcast: {
        togglePending: false,
        rotatePending: false,
        toggleError: null,
        rotateError: null,
        customError: null,
    },
    articles: {
        togglePending: false,
        rotatePending: false,
        toggleError: null,
        rotateError: null,
        customError: null,
    },
}

function feedsPageCopy(
    feeds: Dictionary['feeds'],
    showPodcastFeeds: boolean,
    showArticleFeeds: boolean,
): {
    title: string
    description: string
} {
    if (showPodcastFeeds && showArticleFeeds) {
        return {title: feeds.pageTitleBoth, description: feeds.pageDescBoth}
    }
    if (showArticleFeeds) {
        return {title: feeds.pageTitleArticles, description: feeds.pageDescArticles}
    }
    return {title: feeds.pageTitleBoth, description: feeds.pageDescPodcast}
}

function DefaultFeedActions({
    enabled,
    togglePending,
    rotatePending,
    onToggle,
    onRotate,
}: {
    enabled: boolean
    togglePending: boolean
    rotatePending: boolean
    onToggle: () => void
    onRotate: () => void
}): React.JSX.Element {
    const {common} = useDictionary()
    return (
        <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
            <Button
                disabled={togglePending || rotatePending}
                onClick={onToggle}
                size="sm"
                type="button"
                variant="outline"
            >
                {togglePending
                    ? common.toggling
                    : enabled
                      ? common.deactivate
                      : common.activate}
            </Button>
            <Button
                disabled={togglePending || rotatePending}
                onClick={onRotate}
                size="sm"
                type="button"
                variant="outline"
            >
                {rotatePending ? common.renewing : common.rotateToken}
            </Button>
        </div>
    )
}

function PrivateFeedEmptyState({kind}: {kind: FeedKind}): React.JSX.Element {
    const lang = useLocale()
    const {feeds, nav} = useDictionary()
    return (
        <EmptyState
            title={
                kind === 'podcast'
                    ? feeds.privateEmptyPodcastTitle
                    : feeds.privateEmptyArticlesTitle
            }
            description={
                kind === 'podcast'
                    ? feeds.privateEmptyPodcastDesc
                    : feeds.privateEmptyArticlesDesc
            }
            action={
                <ButtonLink href={localizedPath(lang, '/pricing')}>
                    {nav.viewPlans}
                </ButtonLink>
            }
        />
    )
}

function LoginHint({kind}: {kind: FeedKind}): React.JSX.Element {
    const lang = useLocale()
    const {feeds, nav} = useDictionary()
    return (
        <Alert>
            <AlertDescription>
                <Link className="dw-link" href={localizedPath(lang, '/login')}>
                    {feeds.loginForPrivateFeedLink}
                </Link>
                {feeds.loginForPrivateFeedMid}
                {kind === 'podcast'
                    ? feeds.loginForPrivateFeedSubjectPodcast
                    : feeds.loginForPrivateFeedSubjectArticles}
                {feeds.loginForPrivateFeedAfter}
                <Link className="dw-link" href={localizedPath(lang, '/pricing')}>{nav.viewPlans}</Link>
            </AlertDescription>
        </Alert>
    )
}

function PublicFeedUrlRow({
    title,
    badge,
    url,
    missingMessage,
}: {
    title: string
    badge: string
    url: string | null
    missingMessage: string
}): React.JSX.Element {
    return (
        <ListPanelRow>
            <div className={style({minWidth: 0, flexGrow: 1, flexBasis: 0})}>
                <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                    <p className={style({fontWeight: 'medium'})}>{title}</p>
                    <Badge variant="outline">{badge}</Badge>
                </div>
                {url !== null ? (
                    <div className={style({marginTop: 12})}>
                        <FeedUrlDisplay url={url} />
                    </div>
                ) : (
                    <p className={style({marginTop: 8, font: 'body-sm', color: 'neutral-subdued'})}>
                        {missingMessage}
                    </p>
                )}
            </div>
        </ListPanelRow>
    )
}

/**
 * Displays enabled podcast and article feeds, including public, private, and custom feeds.
 */
export default function FeedsPage() {
    const lang = useLocale()
    const {common, errors, feeds, format} = useDictionary()
    const tenantHost = getWebClientTenantHost()
    const {isAuthenticated} = useSubscriberAuth()

    // Site config is already resolved by the root layout — reuse it instead of
    // issuing a second `GET /public/site-config` on every feeds visit.
    const siteConfig = useSiteConfig()

    const showPodcastFeeds =
        siteConfig?.enabledModules.includes('PODCAST_RSS') ?? false
    const showArticleFeeds =
        siteConfig?.enabledModules.includes('ARTICLE_RSS') ?? false
    // The private feed endpoints require both the RSS module and SUBSCRIPTION; a preset such as
    // FREE_PODCAST has PODCAST_RSS without SUBSCRIPTION, so rendering them always failed (#1408).
    const showPrivateFeeds =
        siteConfig?.enabledModules.includes('SUBSCRIPTION') ?? false
    const pageCopy = feedsPageCopy(feeds, showPodcastFeeds, showArticleFeeds)

    const {
        feeds: podcastPrivateFeeds,
        error: podcastPrivateError,
        isLoading: isPodcastPrivateLoading,
        reload: reloadPodcastPrivateFeeds,
        setFeeds: setPodcastPrivateFeeds,
    } = useSubscriberFeeds(isAuthenticated && showPrivateFeeds && showPodcastFeeds)

    const {
        feeds: articlePrivateFeeds,
        error: articlePrivateError,
        isLoading: isArticlePrivateLoading,
        reload: reloadArticlePrivateFeeds,
        setFeeds: setArticlePrivateFeeds,
    } = useArticleFeeds(isAuthenticated && showPrivateFeeds && showArticleFeeds)

    const {
        data: seriesData,
        error: seriesError,
        isLoading: isSeriesLoading,
    } = useSWR<PublicSeries[]>(
        showPodcastFeeds ? (['public-series', tenantHost] as const) : null,
        ([, host]: readonly [string, string]) => listPublicSeries(),
    )

    const series = seriesData ?? []
    const seriesErrorMessage =
        seriesError == null ? null : userFacingFeedsError(seriesError, errors)

    const [actions, setActions] = useState(INITIAL_FEED_ACTIONS)
    const [rotateKind, setRotateKind] = useState<FeedKind | null>(null)

    function updateActions(
        kind: FeedKind,
        patch: Partial<FeedActionState>,
    ): void {
        setActions((current) => ({
            ...current,
            [kind]: {...current[kind], ...patch},
        }))
    }

    const podcastFeedUrl =
        siteConfig === undefined
            ? null
            : webPublicPodcastFeedUrl(siteConfig, tenantHost)
    const articleFeedUrl =
        siteConfig === undefined
            ? null
            : webPublicArticleFeedUrl(siteConfig, tenantHost)

    const defaultPodcastPrivate =
        podcastPrivateFeeds.find((feed) => feed.isDefault) ?? null
    const customPodcastFeeds = podcastPrivateFeeds.filter((feed) => !feed.isDefault)
    const podcastEmptyPreparing = useDelayedEmptyReload({
        enabled: isAuthenticated && showPrivateFeeds && showPodcastFeeds,
        error: podcastPrivateError,
        hasDefault: defaultPodcastPrivate !== null,
        isLoading: isPodcastPrivateLoading,
        reload: reloadPodcastPrivateFeeds,
    })
    const showPodcastFeedBuilder =
        showPrivateFeeds &&
        showPodcastFeeds &&
        isAuthenticated &&
        ((siteConfig?.enabledModules.includes('FEED_BUILDER') ?? false) ||
            customPodcastFeeds.length > 0)
    const canBuildPodcastFeeds =
        showPrivateFeeds &&
        showPodcastFeeds &&
        isAuthenticated &&
        (siteConfig?.enabledModules.includes('FEED_BUILDER') ?? false)

    const defaultArticlePrivate =
        articlePrivateFeeds.find((feed) => feed.isDefault) ?? null
    const customArticleFeeds = articlePrivateFeeds.filter((feed) => !feed.isDefault)
    const articleEmptyPreparing = useDelayedEmptyReload({
        enabled: isAuthenticated && showPrivateFeeds && showArticleFeeds,
        error: articlePrivateError,
        hasDefault: defaultArticlePrivate !== null,
        isLoading: isArticlePrivateLoading,
        reload: reloadArticlePrivateFeeds,
    })
    const showArticleFeedBuilder =
        showPrivateFeeds &&
        showArticleFeeds &&
        isAuthenticated &&
        ((siteConfig?.enabledModules.includes('ARTICLE_FEED_BUILDER') ?? false) ||
            customArticleFeeds.length > 0)
    const canBuildArticleFeeds =
        showPrivateFeeds &&
        showArticleFeeds &&
        isAuthenticated &&
        (siteConfig?.enabledModules.includes('ARTICLE_FEED_BUILDER') ?? false)

    async function performRotate(kind: FeedKind): Promise<void> {
        updateActions(kind, {rotatePending: true, rotateError: null})
        try {
            if (kind === 'podcast') {
                const updated = await rotateDefaultFeedToken()
                setPodcastPrivateFeeds((current) =>
                    current.map((feed) => (feed.isDefault ? updated : feed)),
                )
            } else {
                const updated = await rotateDefaultArticleFeedToken()
                setArticlePrivateFeeds((current) =>
                    current.map((feed) => (feed.isDefault ? updated : feed)),
                )
            }
        } catch (error: unknown) {
            updateActions(kind, {rotateError: userFacingFeedsError(error, errors)})
        } finally {
            updateActions(kind, {rotatePending: false})
        }
    }

    async function handleToggleDefault(kind: FeedKind, enabled: boolean): Promise<void> {
        updateActions(kind, {togglePending: true, toggleError: null})
        try {
            if (kind === 'podcast') {
                const updated = await setDefaultFeedEnabled(enabled)
                setPodcastPrivateFeeds((current) =>
                    current.map((feed) => (feed.isDefault ? updated : feed)),
                )
            } else {
                const updated = await setDefaultArticleFeedEnabled(enabled)
                setArticlePrivateFeeds((current) =>
                    current.map((feed) => (feed.isDefault ? updated : feed)),
                )
            }
        } catch (error: unknown) {
            updateActions(kind, {toggleError: userFacingFeedsError(error, errors)})
        } finally {
            updateActions(kind, {togglePending: false})
        }
    }

    function renderDefaultFeedRow({
        feed,
        togglePending,
        rotatePending,
        onToggle,
        onRotate,
        readerHint,
    }: {
        feed: SubscriberFeedView | ArticleFeedView
        togglePending: boolean
        rotatePending: boolean
        onToggle: () => void
        onRotate: () => void
        readerHint: string
    }): React.JSX.Element {
        return (
            <ListPanelRow key={feed.id}>
                <div className={style({minWidth: 0, flexGrow: 1, flexBasis: 0, display: 'flex', flexDirection: 'column', gap: 12})}>
                    <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                        <p className={style({fontWeight: 'medium'})}>{feed.title}</p>
                        <Badge>{common.standard}</Badge>
                        <Badge variant={feed.enabled ? 'secondary' : 'outline'}>
                            {feed.enabled ? common.active : common.disabled}
                        </Badge>
                    </div>
                    <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                        {feeds.defaultFeedMeta}
                    </p>
                    <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                        {interpolate(common.updatedAt, {
                            date: formatPublishedAt(feed.updatedAt, lang, format),
                        })}
                    </p>
                    <div className={feed.enabled ? undefined : style({opacity: 0.7})}>
                        <FeedUrlDisplay url={feed.url} />
                        {!feed.enabled ? (
                            <p className={style({marginTop: 8, font: 'body-sm', color: 'neutral-subdued'})}>
                                {feeds.defaultFeedDisabledBefore}
                                {readerHint}
                                {feeds.defaultFeedDisabledAfter}
                            </p>
                        ) : null}
                    </div>
                </div>
                <DefaultFeedActions
                    enabled={feed.enabled}
                    onRotate={onRotate}
                    onToggle={onToggle}
                    rotatePending={rotatePending}
                    togglePending={togglePending}
                />
            </ListPanelRow>
        )
    }

    function renderPrivateSection(kind: FeedKind): React.JSX.Element {
        const isPodcast = kind === 'podcast'
        const section = isPodcast
            ? {
                  title: feeds.defaultPodcastTitle,
                  description: feeds.defaultPodcastDesc,
                  readerHint: feeds.readerHintPodcastApps,
                  defaultFeed: defaultPodcastPrivate,
                  error: podcastPrivateError,
                  loading: isPodcastPrivateLoading,
                  preparing: podcastEmptyPreparing,
                  action: actions.podcast,
              }
            : {
                  title: feeds.defaultArticlesTitle,
                  description: feeds.defaultArticlesDesc,
                  readerHint: feeds.readerHintFeedReaders,
                  defaultFeed: defaultArticlePrivate,
                  error: articlePrivateError,
                  loading: isArticlePrivateLoading,
                  preparing: articleEmptyPreparing,
                  action: actions.articles,
              }
        const defaultFeed = section.defaultFeed
        return (
            <section className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                <SectionHeader
                    action={<Badge>{common.privateForYou}</Badge>}
                    description={section.description}
                    title={section.title}
                />
                {!isAuthenticated ? (
                    <LoginHint kind={kind} />
                ) : (
                    <>
                        {section.loading && <ListPanelSkeleton rows={1} />}
                        {section.error !== null && (
                            <Alert variant="destructive">
                                <AlertDescription>{section.error}</AlertDescription>
                            </Alert>
                        )}
                        {section.action.toggleError !== null && (
                            <Alert variant="destructive">
                                <AlertDescription>
                                    {errors.toggleFailedPrefix} {section.action.toggleError}
                                </AlertDescription>
                            </Alert>
                        )}
                        {section.action.rotateError !== null && (
                            <Alert variant="destructive">
                                <AlertDescription>
                                    {errors.rotateFailedPrefix} {section.action.rotateError}
                                </AlertDescription>
                            </Alert>
                        )}
                        {!section.loading &&
                            section.error === null &&
                            (defaultFeed === null ? (
                                section.preparing ? (
                                    <p className={style({font: 'body-sm', color: 'neutral-subdued'})} role="status">
                                        {feeds.onboardingPreparing}
                                    </p>
                                ) : (
                                    <PrivateFeedEmptyState kind={kind} />
                                )
                            ) : (
                                <ListPanel>
                                    {renderDefaultFeedRow({
                                        feed: defaultFeed,
                                        onRotate: () => setRotateKind(kind),
                                        onToggle: () =>
                                            void handleToggleDefault(
                                                kind,
                                                !defaultFeed.enabled,
                                            ),
                                        readerHint: section.readerHint,
                                        rotatePending: section.action.rotatePending,
                                        togglePending: section.action.togglePending,
                                    })}
                                </ListPanel>
                            ))}
                    </>
                )}
            </section>
        )
    }

    function renderCustomSection(kind: FeedKind): React.JSX.Element | null {
        const isPodcast = kind === 'podcast'
        const showBuilder = isPodcast ? showPodcastFeedBuilder : showArticleFeedBuilder
        const feedsEnabled = isPodcast ? showPodcastFeeds : showArticleFeeds
        const defaultFeed = isPodcast ? defaultPodcastPrivate : defaultArticlePrivate
        if (!showBuilder) {
            if (isAuthenticated && feedsEnabled && defaultFeed !== null) {
                return (
                    <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                        {isPodcast ? feeds.customDisabledPodcast : feeds.customDisabledArticles}
                    </p>
                )
            }
            return null
        }
        const customError = actions[kind].customError
        const panel = isPodcast ? (
            <CustomFeedsPanel
                canBuild={canBuildPodcastFeeds}
                config={podcastCustomFeedsConfig}
                feeds={podcastPrivateFeeds}
                onAuthRequired={() =>
                    updateActions('podcast', {customError: errors.feedsReauth})
                }
                onError={(message) =>
                    updateActions('podcast', {customError: message})
                }
                onFeedsChange={setPodcastPrivateFeeds}
            />
        ) : (
            <CustomFeedsPanel
                canBuild={canBuildArticleFeeds}
                config={articleCustomFeedsConfig}
                feeds={articlePrivateFeeds}
                onAuthRequired={() =>
                    updateActions('articles', {customError: errors.feedsReauth})
                }
                onError={(message) =>
                    updateActions('articles', {customError: message})
                }
                onFeedsChange={setArticlePrivateFeeds}
            />
        )
        return (
            <>
                {customError !== null && (
                    <Alert variant="destructive">
                        <AlertDescription>{customError}</AlertDescription>
                    </Alert>
                )}
                {panel}
            </>
        )
    }

    function renderPublicSection(kind: FeedKind): React.JSX.Element | null {
        if (kind === 'podcast') {
            if (!showPodcastFeeds) {
                return null
            }
            return (
                <>
                    {isSeriesLoading ? <ListPanelSkeleton rows={3} /> : null}
                    {seriesErrorMessage !== null && (
                        <Alert variant="destructive">
                            <AlertDescription>{seriesErrorMessage}</AlertDescription>
                        </Alert>
                    )}

                    {!isSeriesLoading && seriesErrorMessage === null && (
                        <section className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                            <SectionHeader
                                action={
                                    <Badge variant="outline">
                                        {common.publicForAll}
                                    </Badge>
                                }
                                description={feeds.publicPodcastDesc}
                                title={feeds.publicPodcastTitle}
                            />
                            <ListPanel>
                                <PublicFeedUrlRow
                                    badge={common.publicStandard}
                                    missingMessage={feeds.noPublicPodcastFeed}
                                    title={feeds.allFreeEpisodes}
                                    url={podcastFeedUrl}
                                />
                                {series.length === 0 ? (
                                    <ListPanelRow>
                                        <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                                            {feeds.noSeriesPublished}
                                        </p>
                                    </ListPanelRow>
                                ) : (
                                    series.map((item) => (
                                        <PublicFeedUrlRow
                                            badge={common.public}
                                            key={item.id}
                                            missingMessage={feeds.noSeriesFeed}
                                            title={item.title}
                                            url={item.rssUrl}
                                        />
                                    ))
                                )}
                            </ListPanel>
                        </section>
                    )}
                </>
            )
        }
        if (!showArticleFeeds) {
            return null
        }
        return (
            <section className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                <SectionHeader
                    action={<Badge variant="outline">{common.publicForAll}</Badge>}
                    description={feeds.publicArticlesDesc}
                    title={feeds.publicArticlesTitle}
                />
                <ListPanel>
                    <PublicFeedUrlRow
                        badge={common.publicStandard}
                        missingMessage={feeds.noPublicArticleFeed}
                        title={feeds.allFreeArticles}
                        url={articleFeedUrl}
                    />
                </ListPanel>
            </section>
        )
    }

    function renderFeedSections(kind: FeedKind): React.JSX.Element | null {
        const enabled = kind === 'podcast' ? showPodcastFeeds : showArticleFeeds
        if (!enabled) {
            return null
        }
        if (isAuthenticated) {
            return (
                <>
                    {showPrivateFeeds ? renderPrivateSection(kind) : null}
                    {showPrivateFeeds ? renderCustomSection(kind) : null}
                    {renderPublicSection(kind)}
                </>
            )
        }
        return (
            <>
                {renderPublicSection(kind)}
                {showPrivateFeeds ? renderPrivateSection(kind) : null}
            </>
        )
    }

    return (
        <PageStack className="dw-page-container">
            <PageHeader title={pageCopy.title} description={pageCopy.description} />

            <SubscriberContextBanner showWhenAuthenticated={false} />

            <Suspense fallback={null}>
                <FeedSetupBanner />
            </Suspense>

            {showPodcastFeeds || showArticleFeeds ? (
                <HowToSubscribe
                    podcast={showPodcastFeeds}
                    articles={showArticleFeeds}
                    showPrivate={showPrivateFeeds}
                />
            ) : null}

            {renderFeedSections('podcast')}
            {renderFeedSections('articles')}

            <ConfirmDialog
                cancelLabel={common.cancel}
                closeLabel={common.close}
                confirmLabel={common.rotateToken}
                description={
                    rotateKind === 'articles'
                        ? feeds.rotateDefaultDescArticles
                        : feeds.rotateDefaultDescPodcast
                }
                destructive
                onConfirm={() => {
                    if (rotateKind !== null) {
                        void performRotate(rotateKind).finally(() => setRotateKind(null))
                    }
                }}
                onOpenChange={(open) => {
                    if (!open) {
                        setRotateKind(null)
                    }
                }}
                open={rotateKind !== null}
                pending={
                    rotateKind === 'articles'
                        ? actions.articles.rotatePending
                        : actions.podcast.rotatePending
                }
                pendingLabel={common.renewing}
                title={feeds.rotateDefaultTitle}
            />
        </PageStack>
    )
}

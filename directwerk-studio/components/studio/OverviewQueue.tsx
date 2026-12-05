'use client'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListToolbar} from '@directwerk/ui/components/entity-list-toolbar'
import {
    EntityListView,
    type EntityListViewItem,
} from '@directwerk/ui/components/entity-list-view'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import StatCard from '@directwerk/ui/components/stat-card'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import PublicationStatusBadge from '@/components/publication/PublicationStatusBadge'
import {useStudioOverview} from '@/lib/studio/useStudioOverview'
import type {StudioDesk, StudioOverviewItem} from '@directwerk/api/types'

interface OverviewQueueProps {
    desks: StudioDesk[]
}

function draftItems(
    items: StudioOverviewItem[],
    editorBasePath: string,
): EntityListViewItem<number>[] {
    return items.map((item) => ({
        id: item.id,
        title: item.title,
        href: `${editorBasePath}/${item.id}`,
        trailing: <PublicationStatusBadge status={item.status} />,
    }))
}

function QueueSkeleton({loadingLabel}: {loadingLabel: string}): React.JSX.Element {
    return (
        <div aria-busy="true" aria-live="polite" className="flex flex-col gap-4" role="status">
            <span className="sr-only">{loadingLabel}</span>
            <div className="grid gap-4 sm:grid-cols-3" aria-hidden="true">
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
                <Skeleton className="h-24" />
            </div>
            <Skeleton className="h-12" aria-hidden="true" />
            <Skeleton className="h-12" aria-hidden="true" />
        </div>
    )
}

export default function OverviewQueue({desks}: OverviewQueueProps): React.JSX.Element {
    const dict = useDictionary()
    const home = dict.shell.home
    const showWrite = desks.includes('WRITE')
    const showPodcast = desks.includes('PODCAST')
    const {data: overview, error: overviewError, loading, reload} = useStudioOverview(
        home.overviewLoadFailed,
    )
    const {viewMode, setViewMode} = useListViewMode()

    if (!showWrite && !showPodcast) {
        return <></>
    }

    if (loading) {
        return (
            <section aria-label={home.upNext} className="flex flex-col gap-6">
                <SectionHeader
                    description={home.upNextDescription}
                    title={home.upNext}
                />
                <QueueSkeleton loadingLabel={home.draftsLoading} />
            </section>
        )
    }

    const awaitingArticles = showWrite ? overview?.articleQueue ?? [] : []
    const awaitingEpisodes = showPodcast ? overview?.episodeQueue ?? [] : []
    const draftSeries = showPodcast ? overview?.seriesQueue ?? [] : []
    const articles = showWrite ? overview?.articles : undefined
    const episodes = showPodcast ? overview?.episodes : undefined
    const series = showPodcast ? overview?.series : undefined
    const awaitingArticleCount = (articles?.draft ?? 0) + (articles?.scheduled ?? 0)
    const awaitingEpisodeCount = (episodes?.draft ?? 0) + (episodes?.scheduled ?? 0)
    const draftSeriesCount = series?.draft ?? 0
    const hasQueuedItems =
        draftSeriesCount + awaitingEpisodeCount + awaitingArticleCount > 0
    const showSeriesGuidance = overview !== null && showPodcast && (series?.total ?? 0) === 0
    const showEpisodeGuidance =
        overview !== null &&
        showPodcast &&
        (series?.total ?? 0) > 0 &&
        (episodes?.total ?? 0) === 0
    const showArticleGuidance = overview !== null && showWrite && (articles?.total ?? 0) === 0
    const showFirstRunGuidance =
        showSeriesGuidance || showEpisodeGuidance || showArticleGuidance

    return (
        <section aria-label={home.upNext} className="flex flex-col gap-6">
            <SectionHeader
                description={home.upNextDescription}
                title={home.upNext}
            />
            {overviewError !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{overviewError}</AlertDescription>
                    <Button
                        className="mt-3"
                        onClick={reload}
                        type="button"
                        variant="outline"
                    >
                        {dict.common.retry}
                    </Button>
                </Alert>
            ) : null}

            {hasQueuedItems ? (
                <div className="grid gap-4 sm:grid-cols-3">
                    {showWrite ? (
                        <StatCard
                            label={home.articleDrafts}
                            value={awaitingArticleCount}
                            hint={
                                awaitingArticleCount === 0
                                    ? home.noOpenArticles
                                    : home.draftScheduledArticles
                            }
                        />
                    ) : null}
                    {showPodcast ? (
                        <StatCard
                            label={home.episodeDrafts}
                            value={awaitingEpisodeCount}
                            hint={
                                awaitingEpisodeCount === 0
                                    ? home.noOpenEpisodes
                                    : home.draftScheduledEpisodes
                            }
                        />
                    ) : null}
                    {showPodcast ? (
                        <StatCard
                            label={home.showsInDraft}
                            value={draftSeriesCount}
                            hint={
                                draftSeriesCount === 0
                                    ? home.allShowsPublished
                                    : home.stillToPublish
                            }
                        />
                    ) : null}
                </div>
            ) : null}

            {hasQueuedItems ? (
                <EntityListToolbar
                    onViewModeChange={setViewMode}
                    showSelection={false}
                    viewMode={viewMode}
                />
            ) : null}

            {showPodcast && (series?.total ?? 0) === 0 ? (
                <EmptyState
                    title={dict.podcast.emptyShowsTitle}
                    description={home.createShowFirst}
                    action={
                        <LocaleLink className="underline" href="/podcast/series/new">
                            Erste Sendung anlegen
                        </LocaleLink>
                    }
                />
            ) : null}

            {showPodcast && (series?.total ?? 0) > 0 && (episodes?.total ?? 0) === 0 ? (
                <EmptyState
                    title={home.noEpisodeYet}
                    description={home.showReadyNeedEpisode}
                    action={
                        <LocaleLink className="underline" href="/podcast/episodes/new">
                            Erste Folge anlegen
                        </LocaleLink>
                    }
                />
            ) : null}

            {showWrite && (articles?.total ?? 0) === 0 ? (
                <EmptyState
                    title={dict.write.noArticleYet}
                    description={home.writeFirstArticle}
                    action={
                        <LocaleLink className="underline" href="/write/articles/new">
                            Ersten Beitrag schreiben
                        </LocaleLink>
                    }
                />
            ) : null}

            {!hasQueuedItems && !showFirstRunGuidance && overviewError === null ? (
                <EmptyState
                    title="Alles erledigt"
                    description={home.noDraftsEmpty}
                />
            ) : null}

            {draftSeries.length > 0 ? (
                <div className="flex flex-col gap-3">
                    <SectionHeader as="h3" title={home.showsToPublish} />
                    <EntityListView
                        ariaLabel={home.showsToPublish}
                        items={draftItems(draftSeries, '/podcast/series')}
                        linkComponent={LocaleLink}
                        viewMode={viewMode}
                    />
                    {draftSeriesCount > draftSeries.length ? (
                        <LocaleLink className="text-sm underline" href="/podcast/series">
                            {home.viewAll}
                        </LocaleLink>
                    ) : null}
                </div>
            ) : null}

            {awaitingEpisodes.length > 0 ? (
                <div className="flex flex-col gap-3">
                    <SectionHeader as="h3" title={home.episodeDrafts} />
                    <EntityListView
                        ariaLabel={home.episodeDrafts}
                        items={draftItems(awaitingEpisodes, '/podcast/episodes')}
                        linkComponent={LocaleLink}
                        viewMode={viewMode}
                    />
                    {awaitingEpisodeCount > awaitingEpisodes.length ? (
                        <LocaleLink className="text-sm underline" href="/podcast/episodes">
                            {home.viewAll}
                        </LocaleLink>
                    ) : null}
                </div>
            ) : null}

            {awaitingArticles.length > 0 ? (
                <div className="flex flex-col gap-3">
                    <SectionHeader as="h3" title={home.articleDrafts} />
                    <EntityListView
                        ariaLabel={home.articleDrafts}
                        items={draftItems(awaitingArticles, '/write/articles')}
                        linkComponent={LocaleLink}
                        viewMode={viewMode}
                    />
                    {awaitingArticleCount > awaitingArticles.length ? (
                        <LocaleLink className="text-sm underline" href="/write/articles">
                            {home.viewAll}
                        </LocaleLink>
                    ) : null}
                </div>
            ) : null}
        </section>
    )
}

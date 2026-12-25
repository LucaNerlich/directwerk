'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'
import {useCallback, useEffect, useMemo, useState} from 'react'

import EmptyState from '@directwerk/ui/components/empty-state'

import PublicationListClient from '@/components/publication/PublicationListClient'
import {
    listCategories,
    listFormats,
    replaceEpisodeCategories,
    replaceEpisodeFormats,
} from '@/lib/api/catalogApi'
import {
    bulkDeleteEpisodes,
    bulkPublishEpisodes,
    bulkUnpublishEpisodes,
    cancelScheduleEpisode,
    deleteEpisode,
    listEpisodes,
    listSeries,
    publishEpisode,
    unarchiveEpisode,
    unpublishEpisode,
    updateEpisode,
} from '@/lib/api/podcastApi'
import type {
    CategorySummary,
    EpisodeDetail,
    FormatSummary,
    SeriesSummary,
} from '@directwerk/api/types'
import {createPublicationBulkLabels} from '@/lib/publication/publicationBulkLabels'
import {settledBulkResult} from '@/lib/publication/usePublicationBulkActions'
import {isTenantAdminRole} from '@/lib/api/studioHelpers'
import {useOptionalMe} from '@/lib/auth/MeProvider'
import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'

export default function EpisodeListClient() {
    const dict = useDictionary()
    const p = dict.podcast
    const authRedirect = useAuthRequired()
    const me = useOptionalMe()
    const isTenantAdmin = me !== null && isTenantAdminRole(me.roles)
    const [series, setSeries] = useState<SeriesSummary[]>([])
    const [formats, setFormats] = useState<FormatSummary[]>([])
    const [categories, setCategories] = useState<CategorySummary[]>([])
    const [prereqError, setPrereqError] = useState<string | null>(null)
    const [prereqLoading, setPrereqLoading] = useState(true)

    const loadPrerequisites = useCallback(async (): Promise<void> => {
        setPrereqLoading(true)
        setPrereqError(null)
        try {
            const [loadedSeries, loadedFormats, loadedCategories] = await Promise.all([
                listSeries(),
                listFormats(),
                listCategories().catch((error: unknown) => {
                    if (authRedirect(error)) {
                        throw error
                    }
                    return []
                }),
            ])
            setSeries(loadedSeries)
            setFormats(loadedFormats)
            setCategories(loadedCategories)
        } catch (error) {
            if (authRedirect(error)) {
                return
            }
            setPrereqError(
                error instanceof Error ? error.message : p.episodesLoadFailed,
            )
        } finally {
            setPrereqLoading(false)
        }
    }, [authRedirect, p.episodesLoadFailed])

    useEffect(() => {
        void loadPrerequisites()
    }, [loadPrerequisites])

    const seriesStatusById = useMemo(
        () => new Map(series.map((item) => [item.id, item.status])),
        [series],
    )
    const seriesTitleById = useMemo(
        () => new Map(series.map((item) => [item.id, item.title])),
        [series],
    )
    const publishBlockedReason = useCallback(
        (episode: EpisodeDetail): string | null =>
            seriesStatusById.get(episode.seriesId) === 'PUBLISHED'
                ? null
                : p.seriesMustPublishFirst,
        [p.seriesMustPublishFirst, seriesStatusById],
    )
    const isBulkPublishEligible = useCallback(
        (episode: EpisodeDetail): boolean =>
            seriesStatusById.get(episode.seriesId) === 'PUBLISHED',
        [seriesStatusById],
    )
    const isBulkUnpublishEligible = useCallback(
        (episode: EpisodeDetail): boolean => episode.status === 'PUBLISHED',
        [],
    )
    const mapItems = useCallback(
        (episodes: EpisodeDetail[]) =>
            episodes.map((episode) => ({
                ...episode,
                seriesLabel: seriesTitleById.get(episode.seriesId) ?? null,
            })),
        [seriesTitleById],
    )

    const hasSeries = series.length > 0
    const canCreate = hasSeries

    return (
        <PublicationListClient<EpisodeDetail>
            page={{
                load: (page) => listEpisodes(page),
                publish: (id) => publishEpisode(id),
                unpublish: (id) => unpublishEpisode(id),
                cancelSchedule: (id) => cancelScheduleEpisode(id),
                unarchive: (id) => unarchiveEpisode(id),
                remove: (id) => deleteEpisode(id),
                publishMany: (ids) => settledBulkResult(bulkPublishEpisodes({ids})),
                unpublishMany: (ids) => settledBulkResult(bulkUnpublishEpisodes(ids)),
                removeMany: (ids) => bulkDeleteEpisodes(ids),
                isBulkPublishEligible,
                isBulkUnpublishEligible,
                labels: {
                    loadError: p.episodesLoadFailed,
                    publishSuccess: (title) => t(p.folgeVeroeffentlicht, {title}),
                    unpublishSuccess: (title) => t(p.folgeZurueckgezogenEntwurf, {title}),
                    cancelScheduleSuccess: (title) =>
                        t(dict.write.scheduleCancelledToast, {title}),
                    unarchiveSuccess: (title) =>
                        t(p.folgeWiederhergestelltEntwurf, {title}),
                    publishError: p.folgeKonnteVeroeffentlicht,
                    unpublishError: p.folgeKonnteZurueckgezogen,
                    cancelScheduleError: dict.write.scheduleCancelFailed,
                    unarchiveError: p.folgeKonnteWiederhergestellt,
                    deleteSuccess: (title) => t(p.folgeGeloescht, {title}),
                    deleteError: p.folgeKonnteGeloescht,
                    bulk: createPublicationBulkLabels(p.episodeSingular, p.episodePlural),
                },
            }}
            loadingMessage={p.episodesLoading}
            header={{
                eyebrow: p.createTitle,
                title: p.episodesTitle,
                description: p.createDescription,
                actions: canCreate ? (
                    <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                        <LocaleButtonLink
                            size="lg"
                            variant="outline" href={"/podcast/import"}>
                            {p.importRss}
                        </LocaleButtonLink>
                        <LocaleButtonLink
                            size="lg" href={"/podcast/episodes/new"}>
                            {p.newEpisode}
                        </LocaleButtonLink>
                    </div>
                ) : null,
            }}
            contentLabel={p.episodeSingular}
            contentLabelPlural={p.episodePlural}
            editorBasePath="/podcast/episodes"
            retryLabel={dict.common.retry}
            externalLoading={prereqLoading}
            externalError={prereqError}
            onRetry={() => {
                setPrereqError(null)
                void loadPrerequisites()
            }}
            mapItems={mapItems}
            publishBlockedReason={publishBlockedReason}
            renderAboveList={() => (
                <>
                    {!hasSeries ? (
                        <EmptyState
                            title={p.createShowFirstCard}
                            description={p.episodeBelongsToShow}
                            action={
                                <LocaleButtonLink href={"/podcast/series/new"}>
                                    {p.createShow}
                                </LocaleButtonLink>
                            }
                        />
                    ) : null}
                    {hasSeries && formats.length === 0 ? (
                        <div className={style({borderRadius: 'xl', borderWidth: 1, borderStyle: 'dashed', borderColor: 'gray-300', backgroundColor: 'neutral-subtle', paddingX: 16, paddingY: 12, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                            {p.noFormatsYetInline}{' '}
                            {isTenantAdmin ? (
                                <>
                                    <LocaleLink href="/podcast/formats/new">{p.createFormats}</LocaleLink>
                                    {' '}
                                </>
                            ) : null}
                            {p.formatsRecommendedHint}
                        </div>
                    ) : null}
                </>
            )}
            renderEmpty={() =>
                hasSeries ? (
                    <EmptyState
                        title={p.emptyEpisodesTitle}
                        description={p.emptyEpisodesDescription}
                        action={
                            <LocaleButtonLink href={"/podcast/episodes/new"}>
                                {p.createFirstEpisode}
                            </LocaleButtonLink>
                        }
                    />
                ) : null
            }
            bulkEdit={{
                categories,
                formats,
                onApply: async ({operation, eligible, runBulkEdit}) => {
                    const apply = (id: number): Promise<EpisodeDetail> => {
                        if (operation.kind === 'formats') {
                            return replaceEpisodeFormats(id, operation.formatIds)
                        }
                        if (operation.kind === 'categories') {
                            return replaceEpisodeCategories(id, operation.categoryIds)
                        }
                        return updateEpisode(id, {
                            accessPolicy: operation.accessPolicy,
                            requiredLevelSortOrder:
                                operation.accessPolicy === 'PAID'
                                    ? operation.requiredLevelSortOrder
                                    : 0,
                        })
                    }
                    await runBulkEdit(
                        eligible,
                        apply,
                        (count) =>
                            count === 1
                                ? p['1FolgeAktualisiert']
                                : t(p.folgenAktualisiert, {count}),
                        (successCount, failureCount) =>
                            t(p.folgenAktualisiert2, {
                                successCount,
                                total: successCount + failureCount,
                            }),
                        p.folgenKonntenAktualisiert,
                    )
                },
            }}
        />
    )
}

'use client'

import {
    parseContentNotifyPreviewEnvelope,
    parseEpisodeEnvelope,
    parseEpisodeListEnvelope,
    parseSeriesEnvelope,
    parseSeriesListEnvelope,
    parseSeriesPurgePreviewEnvelope,
    parseSeriesPurgeResultEnvelope,
} from '@directwerk/api/validation/catalog'

import type {
    BulkPublishInput,
    ContentNotifyPreview,
    CreateEpisodeInput,
    CreateSeriesInput,
    EpisodeDetail,
    SeriesDetail,
    SeriesPurgePreview,
    SeriesPurgeResult,
    SeriesSummary,
    UpdateEpisodeInput,
    UpdateSeriesInput,
} from '@directwerk/api/types'
import {parseBulkDeleteEnvelope} from '@directwerk/api/validation/catalog'
import {createPublicationWorkflowApi, jsonInit, studioDelete, studioGet, studioMutate} from './studioApiCore'

const episodeApi = createPublicationWorkflowApi<
    EpisodeDetail,
    CreateEpisodeInput,
    UpdateEpisodeInput
>({
    basePath: '/api/proxy/episodes',
    parseEnvelope: parseEpisodeEnvelope,
    parseListEnvelope: parseEpisodeListEnvelope,
    messages: {
        list: 'Der Server hat eine ungültige Folgenliste gesendet.',
        detail: 'Der Server hat eine ungültige Folge gesendet.',
    },
})

export const listEpisodes = episodeApi.list
export const getEpisode = episodeApi.get
export const createEpisode = episodeApi.create
export const updateEpisode = episodeApi.update
export const publishEpisode = episodeApi.publish
export const scheduleEpisode = episodeApi.schedule
export const cancelScheduleEpisode = episodeApi.cancelSchedule
export const unpublishEpisode = episodeApi.unpublish
export const archiveEpisode = episodeApi.archive
export const unarchiveEpisode = episodeApi.unarchive
export const discardEpisodeDraft = episodeApi.discardDraft

const invalidEpisodeMessage = 'Der Server hat eine ungültige Folge gesendet.'
const invalidBulkDeleteMessage = 'Der Server hat eine ungültige Löschantwort gesendet.'
const invalidNotifyPreviewMessage =
    'Der Server hat eine ungültige Benachrichtigungsvorschau gesendet.'

export async function getEpisodeNotifyPreview(episodeId: number): Promise<ContentNotifyPreview> {
    return studioGet(
        `/api/proxy/episodes/${episodeId}/notify-preview`,
        parseContentNotifyPreviewEnvelope,
        invalidNotifyPreviewMessage,
    )
}

export async function notifyEpisodeSubscribers(episodeId: number): Promise<EpisodeDetail> {
    return studioMutate(
        `/api/proxy/episodes/${episodeId}/notify`,
        {method: 'POST'},
        parseEpisodeEnvelope,
        invalidEpisodeMessage,
    )
}

export async function deleteEpisode(
        episodeId: number,
): Promise<void> {
    return studioDelete(`/api/proxy/episodes/${episodeId}`, )
}

export async function bulkPublishEpisodes(
        input: BulkPublishInput,
): Promise<EpisodeDetail[]> {
    return studioMutate(
        '/api/proxy/episodes/bulk/publish',
        
        jsonInit('POST', input),
        parseEpisodeListEnvelope,
        invalidEpisodeMessage,
    )
}

export async function bulkUnpublishEpisodes(
        ids: number[],
): Promise<EpisodeDetail[]> {
    return studioMutate(
        '/api/proxy/episodes/bulk/unpublish',
        
        jsonInit('POST', {ids}),
        parseEpisodeListEnvelope,
        invalidEpisodeMessage,
    )
}

export async function bulkDeleteEpisodes(
        ids: number[],
): Promise<number[]> {
    const result = await studioMutate(
        '/api/proxy/episodes/bulk/delete',
        
        jsonInit('POST', {ids}),
        parseBulkDeleteEnvelope,
        invalidBulkDeleteMessage,
    )
    return result.deletedIds
}

export async function setEpisodeEnclosureEnabled(
        episodeId: number,
    enabled: boolean,
): Promise<EpisodeDetail> {
    return studioMutate(
        `/api/proxy/episodes/${episodeId}/enclosure-enabled`,
        
        jsonInit('PUT', {enabled}),
        parseEpisodeEnvelope,
        invalidEpisodeMessage,
    )
}

export async function attachEpisodeAudio(
        episodeId: number,
    audioAssetId: number,
): Promise<EpisodeDetail> {
    return studioMutate(
        `/api/proxy/episodes/${episodeId}/audio`,
        
        jsonInit('POST', {audioAssetId}),
        parseEpisodeEnvelope,
        invalidEpisodeMessage,
    )
}

export async function listSeries(
    page?: {limit?: number; offset?: number},
): Promise<SeriesSummary[]> {
    const params = new URLSearchParams()
    if (page?.limit !== undefined) params.set('limit', String(page.limit))
    if (page?.offset !== undefined) params.set('offset', String(page.offset))
    const serialized = params.toString()
    const query = serialized.length > 0 ? `?${serialized}` : ''
    return studioGet(
        `/api/proxy/series${query}`,
        
        parseSeriesListEnvelope,
        'Der Server hat eine ungültige Sendungsliste gesendet.',
    )
}

export async function getSeries(
        seriesId: number,
): Promise<SeriesDetail> {
    return studioGet(
        `/api/proxy/series/${seriesId}`,
        
        parseSeriesEnvelope,
        'Der Server hat eine ungültige Sendung gesendet.',
    )
}

export async function createSeries(
        input: CreateSeriesInput,
): Promise<SeriesDetail> {
    return studioMutate(
        '/api/proxy/series',
        
        jsonInit('POST', input),
        parseSeriesEnvelope,
        'Der Server hat eine ungültige Sendung gesendet.',
    )
}

export async function previewSeriesPurge(seriesId: number): Promise<SeriesPurgePreview> {
    return studioGet(
        `/api/proxy/series/${seriesId}/purge`,
        parseSeriesPurgePreviewEnvelope,
        'Der Server hat eine ungültige Löschvorschau gesendet.',
    )
}

export async function purgeSeries(
    seriesId: number,
    confirmSlug: string,
): Promise<SeriesPurgeResult> {
    return studioMutate(
        `/api/proxy/series/${seriesId}/purge`,
        jsonInit('POST', {confirmSlug}),
        parseSeriesPurgeResultEnvelope,
        'Die Sendung konnte nicht endgültig gelöscht werden.',
    )
}

export async function updateSeries(
        seriesId: number,
    input: UpdateSeriesInput,
): Promise<SeriesDetail> {
    return studioMutate(
        `/api/proxy/series/${seriesId}`,
        
        jsonInit('PUT', input),
        parseSeriesEnvelope,
        'Der Server hat eine ungültige Sendung gesendet.',
    )
}

export async function publishSeries(
        seriesId: number,
): Promise<SeriesSummary> {
    const updated = await updateSeries( seriesId, {status: 'PUBLISHED'})
    return {
        id: updated.id,
        slug: updated.slug,
        title: updated.title,
        status: updated.status,
        rssUrl: updated.rssUrl,
        availableActions: updated.availableActions,
    }
}

export async function unpublishSeries(
        seriesId: number,
): Promise<SeriesSummary> {
    const updated = await updateSeries( seriesId, {status: 'DRAFT'})
    return {
        id: updated.id,
        slug: updated.slug,
        title: updated.title,
        status: updated.status,
        rssUrl: updated.rssUrl,
        availableActions: updated.availableActions,
    }
}

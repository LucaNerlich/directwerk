'use client'

import {apiErrorCode} from '@directwerk/api/envelope'
import {parseLevelListEnvelope} from '@directwerk/api/validation/catalog'
import {
    parsePublicCategoryListEnvelope,
    parsePublicFormatListEnvelope,
    parsePublicNewsletterListEnvelope,
    parsePublicNewsletterListListEnvelope,
    parsePublicProductListEnvelope,
} from '@directwerk/api/validation/public'

import type {
    LevelSummary,
    PublicCategory,
    PublicEpisode,
    PublicFormat,
    PublicNewsletterList,
    PublicProduct,
    PublicSeries,
} from '@directwerk/api/types'
import {collectAllPages} from '@/lib/catalog/paging'
import {createWebCatalogParsers} from '@/lib/publicContent/catalogParsers'
import {projectArticleListRow, type PublicArticleListItem} from '@/lib/publicContent/articleListProjection'
import {envelopeResult, jsonRequest} from './transport'

const publicParsers = createWebCatalogParsers()
const parsePublicArticleListEnvelope = publicParsers.parsePublicArticleListEnvelope
const parsePublicSeriesListEnvelope = publicParsers.parsePublicSeriesListEnvelope
const parsePublicEpisodeListEnvelope = publicParsers.parsePublicEpisodeListEnvelope

export async function listPublicArticles(): Promise<PublicArticleListItem[]> {
    return (await collectAllPages(async (offset, limit) => envelopeResult(
        parsePublicArticleListEnvelope,
        await jsonRequest(`/api/proxy/public/articles?limit=${limit}&offset=${offset}`),
        'The server returned an invalid article list.',
    ).data, CATALOG_PAGE_SIZE)).map(projectArticleListRow)
}

const CATALOG_PAGE_SIZE = 200

/**
 * The public series list defaults to 50 rows (#1194); page it so the feeds page and the
 * series labels still see every series.
 */
export async function listPublicSeries(
): Promise<PublicSeries[]> {
    return collectAllPages(async (offset, limit) => envelopeResult(
        parsePublicSeriesListEnvelope,
        await jsonRequest(`/api/proxy/public/series?limit=${limit}&offset=${offset}`),
        'The server returned an invalid series list.',
    ).data, CATALOG_PAGE_SIZE)
}

/** Same paging rule as {@link listPublicSeries}: the episode list defaults to 50 rows. */
export async function listPublicEpisodes(
): Promise<PublicEpisode[]> {
    return collectAllPages(async (offset, limit) => envelopeResult(
        parsePublicEpisodeListEnvelope,
        await jsonRequest(`/api/proxy/public/episodes?limit=${limit}&offset=${offset}`),
        'The server returned an invalid episode list.',
    ).data, CATALOG_PAGE_SIZE)
}

export async function listPublicLevels(
): Promise<LevelSummary[]> {
    return envelopeResult(
        parseLevelListEnvelope,
        await jsonRequest('/api/proxy/public/levels'),
        'The server returned an invalid level list.',
    ).data
}

/** Same paging rule as {@link listPublicSeries}: the format list defaults to 50 rows. */
export async function listPublicFormats(
): Promise<PublicFormat[]> {
    return collectAllPages(async (offset, limit) => envelopeResult(
        parsePublicFormatListEnvelope,
        await jsonRequest(`/api/proxy/public/formats?limit=${limit}&offset=${offset}`),
        'The server returned an invalid format list.',
    ).data, CATALOG_PAGE_SIZE)
}

export async function listPublicArticleCategories(
): Promise<PublicCategory[]> {
    return envelopeResult(
        parsePublicCategoryListEnvelope,
        await jsonRequest('/api/proxy/public/article-categories'),
        'The server returned an invalid category list.',
    ).data
}

export async function listPublicProducts(
): Promise<PublicProduct[]> {
    return envelopeResult(
        parsePublicProductListEnvelope,
        await jsonRequest('/api/proxy/public/products'),
        'The server returned an invalid product list.',
    ).data
}

export async function listPublicNewsletterLists(): Promise<PublicNewsletterList[]> {
    return envelopeResult(
        parsePublicNewsletterListListEnvelope,
        await jsonRequest('/api/proxy/public/newsletter-lists'),
        'The server returned an invalid newsletter list catalog.',
    ).data
}

export async function getPublicNewsletterList(
    slug: string,
): Promise<PublicNewsletterList | null> {
    try {
        return envelopeResult(
            parsePublicNewsletterListEnvelope,
            await jsonRequest(`/api/proxy/public/newsletter-lists/${encodeURIComponent(slug)}`),
            'The server returned an invalid newsletter list.',
        ).data
    } catch (error: unknown) {
        // Real missing/archived list — not a missing route or upstream outage.
        if (apiErrorCode(error) === 'NEWSLETTER_LIST_NOT_FOUND') {
            return null
        }
        throw error
    }
}

import type {
    AccessCode,
    AccessPolicy,
    ApiEnvelope,
    ArticleDetail,
    ArticleFeedAdminView,
    ArticleSummary,
    BillingDashboard,
    BillingInterval,
    BillingMembership,
    BillingStats,
    CategorySummary,
    ContentEmailTemplate,
    ContentEmailTemplateType,
    ContentNotifyPreview,
    DigitalPublication,
    DigitalPublicationStatus,
    DomainVerificationChallenge,
    EpisodeDetail,
    EpisodeSummary,
    EspConnection,
    MailgunTestSendResult,
    ImportedEpisodeResult,
    ImportedArticleResult,
    RssImportPreview,
    ArticleRssImportPreview,
    ArticleBulkImportQueuedResult,
    AssetStatus,
    AssetType,
    IntegrationsStatus,
    MediaFolder,
    MediaStorageBucket,
    MediaStorageSummary,
    EffectiveRights,
    FormatSummary,
    InviteTenantUserResponse,
    LevelSummary,
    Me,
    MediaAsset,
    MediaAssetReference,
    MediaUploadLimits,
    BulkImportQueuedResult,
    BulkDeleteResult,
    MembershipStatus,
    OfferingType,
    PermissionRestriction,
    ProductAccessRule,
    ProductAccessScopeType,
    PublicationAction,
    PublicationStatus,
    RbacEffectiveAccess,
    RbacEntityType,
    RbacOperation,
    RbacRestrictionScope,
    SeriesDetail,
    SeriesPurgePreview,
    SeriesPurgeQueued,
    SeriesStatus,
    SeriesSummary,
    SiteConfig,
    StudioOverview,
    StudioOverviewCounts,
    StudioOverviewItem,
    StudioWorkspace,
    StripeStatus,
    SubscriberFeedAdminView,
    SubscriptionGrant,
    SubscriptionProduct,
    Tag,
    TenantBranding,
    TenantContactEmail,
    TenantApiKey,
    TenantApiKeyScope,
    CreatedTenantApiKey,
    TenantDomain,
    TenantSubscriber,
    TenantSubscriberSubscription,
    SubscriberAccess,
    SubscriberAccessCheck,
    SubscriberAccessMatchedRule,
    SubscriberAccessSubject,
    TenantUser,
    DirectoryListPage,
    UploadUrlResponse,
} from '../types'
import {ASSET_STATUSES, ASSET_TYPES} from '../constants'
import {
    isBoundedString,
    isNonNegativeSafeInteger,
    isNullableSafeInteger,
    isNullableString,
    isPositiveSafeInteger,
    isRecord,
    isSafeInteger,
    isStringArray,
    isValidEmail,
    isValidHttpStatus,
    parseBoundedArray,
    parseEnvelope,
} from './primitives'
import {parsePublicCategory, parseSiteAnalytics} from './public'

// ---------------------------------------------------------------------------
// Shared entity parsers
// ---------------------------------------------------------------------------

export function parseMeEnvelope(value: unknown): ApiEnvelope<Me> | null {
    return parseEnvelope(value, (data) => {
        if (
            !isRecord(data) ||
            !isBoundedString(data.email, 254) ||
            !isValidEmail(data.email) ||
            !isNullableString(data.name, 255) ||
            !isStringArray(data.roles) ||
            !isPositiveSafeInteger(data.tenantId)
        ) {
            return null
        }

        return {
            // userId arrived with the RBAC release; older backends omit it.
            userId: isPositiveSafeInteger(data.userId) ? data.userId : null,
            email: data.email,
            name: data.name,
            roles: data.roles,
            tenantId: data.tenantId,
        }
    })
}

export function parseStudioWorkspacesEnvelope(
    value: unknown,
): ApiEnvelope<{workspaces: StudioWorkspace[]}> | null {
    return parseEnvelope(value, (data) => {
        if (!isRecord(data) || !Array.isArray(data.workspaces)) {
            return null
        }

        const workspaces: StudioWorkspace[] = []
        for (const item of data.workspaces) {
            if (
                !isRecord(item) ||
                !isPositiveSafeInteger(item.tenantId) ||
                !isBoundedString(item.slug, 128) ||
                !isBoundedString(item.name, 255) ||
                !isBoundedString(item.host, 253)
            ) {
                return null
            }
            // Omitted fields (older API / Jackson omit-null) normalize to null.
            const faviconUrl = item.faviconUrl === undefined ? null : item.faviconUrl
            const logoUrl = item.logoUrl === undefined ? null : item.logoUrl
            if (!isNullableString(faviconUrl, 2048) || !isNullableString(logoUrl, 2048)) {
                return null
            }
            workspaces.push({
                tenantId: item.tenantId,
                slug: item.slug,
                name: item.name,
                host: item.host,
                faviconUrl,
                logoUrl,
            })
        }

        return {workspaces}
    })
}

function parseAccessPolicy(value: unknown): value is AccessPolicy {
    return value === 'FREE' || value === 'PAID'
}

function isPublicationStatus(value: unknown): value is PublicationStatus {
    return (
        value === 'DRAFT' ||
        value === 'SCHEDULED' ||
        value === 'PUBLISHED' ||
        value === 'ARCHIVED'
    )
}

// ---------------------------------------------------------------------------
// Articles
// ---------------------------------------------------------------------------

function parseArticleSummary(value: unknown): ArticleSummary | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.slug) ||
        !isBoundedString(value.title) ||
        !isPublicationStatus(value.status) ||
        !parseAccessPolicy(value.accessPolicy)
    ) {
        return null
    }

    return {
        id: value.id,
        slug: value.slug,
        title: value.title,
        status: value.status,
        accessPolicy: value.accessPolicy,
        publishedAt: isNullableString(value.publishedAt, 64) ? value.publishedAt : null,
    }
}

/**
 * Parses an unknown value into a tag.
 *
 * @param value - The value to parse
 * @returns The parsed tag, or `null` if the value is invalid
 */
function parseTag(value: unknown): Tag | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.slug) ||
        !isBoundedString(value.name)
    ) {
        return null
    }

    return {id: value.id, slug: value.slug, name: value.name}
}

/**
 * Parses an array of tags with a maximum of 100 entries.
 *
 * @param value - The value to parse
 * @returns The parsed tags, or `null` if the value is invalid
 */
function parseTagArray(value: unknown): Tag[] | null {
    return parseBoundedArray(value, 100, parseTag)
}

const PUBLICATION_ACTIONS: readonly PublicationAction[] = [
    'EDIT',
    'PUBLISH',
    'SCHEDULE',
    'CANCEL_SCHEDULE',
    'UNPUBLISH',
    'ARCHIVE',
    'UNARCHIVE',
    'DISCARD_DRAFT',
    'NOTIFY',
    'DELETE',
]

/** Unknown action values are dropped; an absent list means an older API. */
function parsePublicationActions(value: unknown): PublicationAction[] {
    if (!Array.isArray(value)) {
        return []
    }
    return value.filter(
        (item): item is PublicationAction =>
            typeof item === 'string' &&
            (PUBLICATION_ACTIONS as readonly string[]).includes(item),
    )
}

/**
 * Parses an article detail response.
 *
 * @param value - The value to validate and parse
 * @returns The parsed article detail, or `null` if the value is invalid
 */
function parseArticleDetail(value: unknown): ArticleDetail | null {
    const summary = parseArticleSummary(value)
    if (summary === null || !isRecord(value)) {
        return null
    }

    const categories = parseTagArray(value.categories)
    if (categories === null) {
        return null
    }
    const newsletterLists = value.newsletterLists === undefined
        ? []
        : parseTagArray(value.newsletterLists)
    if (newsletterLists === null) {
        return null
    }

    return {
        ...summary,
        categories,
        newsletterLists,
        body: isNullableString(value.body, 512_000) ? value.body : null,
        excerpt: isNullableString(value.excerpt, 4096) ? value.excerpt : null,
        seoDescription: isNullableString(value.seoDescription, 512)
            ? value.seoDescription
            : null,
        heroAssetId:
            value.heroAssetId === null || value.heroAssetId === undefined
                ? null
                : isPositiveSafeInteger(value.heroAssetId)
                  ? value.heroAssetId
                  : null,
        heroImageUrl: isNullableString(value.heroImageUrl, 2048)
            ? value.heroImageUrl
            : null,
        requiredLevelSortOrder:
            value.requiredLevelSortOrder === null ||
            value.requiredLevelSortOrder === undefined
                ? null
                : isSafeInteger(value.requiredLevelSortOrder) &&
                    value.requiredLevelSortOrder >= 0
                  ? value.requiredLevelSortOrder
                  : null,
        scheduledAt: isNullableString(value.scheduledAt, 64) ? value.scheduledAt : null,
        emailNotifiedAt: isNullableString(value.emailNotifiedAt, 64)
            ? value.emailNotifiedAt
            : null,
        createdBy: parseNullableUserId(value.createdBy),
        hasWorkingDraft: value.hasWorkingDraft === true,
        availableActions: parsePublicationActions(value.availableActions),
    }
}

export function parseArticleListEnvelope(
    value: unknown,
): ApiEnvelope<ArticleDetail[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 500, parseArticleDetail),
    )
}

export function parseArticleEnvelope(
    value: unknown,
): ApiEnvelope<ArticleDetail> | null {
    return parseEnvelope(value, parseArticleDetail)
}

function parseContentNotifyPreview(value: unknown): ContentNotifyPreview | null {
    if (
        !isRecord(value) ||
        !isSafeInteger(value.estimatedRecipients) ||
        value.estimatedRecipients < 0 ||
        typeof value.notifyAvailable !== 'boolean' ||
        typeof value.canRetry !== 'boolean'
    ) {
        return null
    }
    return {
        estimatedRecipients: value.estimatedRecipients,
        emailNotifiedAt: isNullableString(value.emailNotifiedAt, 64)
            ? value.emailNotifiedAt
            : null,
        jobId: isNullableString(value.jobId, 64) ? value.jobId : null,
        jobStatus: isNullableString(value.jobStatus, 32) ? value.jobStatus : null,
        lastError: isNullableString(value.lastError, 2000) ? value.lastError : null,
        notifyAvailable: value.notifyAvailable,
        canRetry: value.canRetry,
    }
}

export function parseContentNotifyPreviewEnvelope(
    value: unknown,
): ApiEnvelope<ContentNotifyPreview> | null {
    return parseEnvelope(value, parseContentNotifyPreview)
}

// ---------------------------------------------------------------------------
// Episodes
// ---------------------------------------------------------------------------

function parseEpisodeSummary(value: unknown): EpisodeSummary | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.slug) ||
        !isBoundedString(value.title) ||
        !isPublicationStatus(value.status) ||
        !parseAccessPolicy(value.accessPolicy)
    ) {
        return null
    }

    return {
        id: value.id,
        slug: value.slug,
        title: value.title,
        status: value.status,
        accessPolicy: value.accessPolicy,
        publishedAt: isNullableString(value.publishedAt, 64) ? value.publishedAt : null,
    }
}

function parseEpisodeDetail(value: unknown): EpisodeDetail | null {
    const summary = parseEpisodeSummary(value)
    if (summary === null || !isRecord(value)) {
        return null
    }

    if (!isPositiveSafeInteger(value.seriesId)) {
        return null
    }

    const formats = parseTagArray(value.formats)
    const categories = parseTagArray(value.categories)
    if (formats === null || categories === null) {
        return null
    }

    return {
        ...summary,
        formats,
        categories,
        description: isNullableString(value.description, 512_000)
            ? value.description
            : null,
        episodeNumber:
            value.episodeNumber === null || value.episodeNumber === undefined
                ? null
                : isSafeInteger(value.episodeNumber) && value.episodeNumber >= 1
                  ? value.episodeNumber
                  : null,
        seriesId: value.seriesId,
        seriesSlug: isBoundedString(value.seriesSlug) ? value.seriesSlug : null,
        audioAssetId:
            value.audioAssetId === null || value.audioAssetId === undefined
                ? null
                : isPositiveSafeInteger(value.audioAssetId)
                  ? value.audioAssetId
                  : null,
        coverAssetId:
            value.coverAssetId === null || value.coverAssetId === undefined
                ? null
                : isPositiveSafeInteger(value.coverAssetId)
                  ? value.coverAssetId
                  : null,
        coverImageUrl:
            isNullableString(value.coverImageUrl, 2048) ? value.coverImageUrl : null,
        enclosureEnabled: value.enclosureEnabled === false ? false : true,
        requiredLevelSortOrder:
            value.requiredLevelSortOrder === null ||
            value.requiredLevelSortOrder === undefined
                ? null
                : isSafeInteger(value.requiredLevelSortOrder) &&
                    value.requiredLevelSortOrder >= 0
                  ? value.requiredLevelSortOrder
                  : null,
        scheduledAt: isNullableString(value.scheduledAt, 64) ? value.scheduledAt : null,
        emailNotifiedAt: isNullableString(value.emailNotifiedAt, 64)
            ? value.emailNotifiedAt
            : null,
        createdBy: parseNullableUserId(value.createdBy),
        hasWorkingDraft: value.hasWorkingDraft === true,
        availableActions: parsePublicationActions(value.availableActions),
    }
}

export function parseEpisodeListEnvelope(
    value: unknown,
): ApiEnvelope<EpisodeDetail[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 500, parseEpisodeDetail),
    )
}

export function parseEpisodeEnvelope(
    value: unknown,
): ApiEnvelope<EpisodeDetail> | null {
    return parseEnvelope(value, parseEpisodeDetail)
}

/**
 * Parses an RSS import channel into a validated channel object.
 *
 * @param value - The value to validate and parse
 * @returns The parsed RSS import channel, or `null` for an invalid value
 */
function parseRssImportChannel(value: unknown): RssImportPreview['channel'] | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.title, 512) ||
        !isNullableString(value.description, 20000) ||
        !isNullableString(value.language, 8) ||
        !isNullableString(value.itunesCategory, 128) ||
        !isNullableString(value.imageUrl, 2048) ||
        !isNullableString(value.link, 2048) ||
        !isBoundedString(value.suggestedSlug, 64)
    ) {
        return null
    }
    return {
        title: value.title,
        description: value.description,
        language: value.language,
        itunesCategory: value.itunesCategory,
        imageUrl: value.imageUrl,
        link: value.link,
        suggestedSlug: value.suggestedSlug,
    }
}

/**
 * Parses an RSS episode preview into a validated episode record.
 *
 * @param value - The value to validate and parse
 * @returns The parsed episode preview, or `null` when the value is invalid
 */
function parseRssImportEpisodePreview(
    value: unknown,
): RssImportPreview['episodes'][number] | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.guid, 512) ||
        !isBoundedString(value.title, 512) ||
        !isNullableString(value.description, 512_000) ||
        !isNullableString(value.publishedAt, 64) ||
        !isNullableString(value.audioUrl, 2048) ||
        !isNullableString(value.audioMimeType, 128) ||
        !isNullableString(value.imageUrl, 2048) ||
        !isBoundedString(value.suggestedSlug, 64) ||
        (value.durationSeconds != null &&
            (!isSafeInteger(value.durationSeconds) || value.durationSeconds < 1)) ||
        (value.episodeNumber != null &&
            (!isSafeInteger(value.episodeNumber) || value.episodeNumber < 1)) ||
        (value.audioSizeBytes != null &&
            (!isSafeInteger(value.audioSizeBytes) || value.audioSizeBytes < 1)) ||
        (value.alreadyImportedEpisodeId != null &&
            !isPositiveSafeInteger(value.alreadyImportedEpisodeId))
    ) {
        return null
    }
    return {
        guid: value.guid,
        title: value.title,
        description: value.description,
        publishedAt: value.publishedAt,
        durationSeconds: value.durationSeconds ?? null,
        episodeNumber: value.episodeNumber ?? null,
        audioUrl: value.audioUrl,
        audioMimeType: value.audioMimeType,
        audioSizeBytes: value.audioSizeBytes ?? null,
        imageUrl: value.imageUrl,
        suggestedSlug: value.suggestedSlug,
        alreadyImportedEpisodeId: value.alreadyImportedEpisodeId ?? null,
    }
}

/**
 * Parses an RSS import preview into a validated domain object.
 *
 * @param value - The value to validate and parse
 * @returns The parsed RSS import preview, or `null` for an invalid value
 */
function parseRssImportPreview(value: unknown): RssImportPreview | null {
    if (!isRecord(value) || !isBoundedString(value.feedUrl, 2048)) {
        return null
    }
    const channel = parseRssImportChannel(value.channel)
    // The feed document itself is bounded by the API, so keep every parsed item
    // instead of silently dropping a creator's back catalog.
    const episodes = parseBoundedArray(value.episodes, 50_000, parseRssImportEpisodePreview)
    if (channel === null || episodes === null || typeof value.truncated !== 'boolean') {
        return null
    }
    return {
        feedUrl: value.feedUrl,
        channel,
        episodes,
        truncated: value.truncated,
    }
}

/**
 * Parses an API response envelope containing an RSS import preview.
 *
 * @param value - The value to validate and parse
 * @returns The parsed RSS import preview envelope, or `null` for an invalid value
 */
export function parseRssImportPreviewEnvelope(
    value: unknown,
): ApiEnvelope<RssImportPreview> | null {
    return parseEnvelope(value, parseRssImportPreview)
}

/**
 * Parses an imported episode result.
 *
 * @param value - The value to validate and parse
 * @returns The imported episode result, or `null` if the value is invalid
 */
function parseImportedEpisodeResult(value: unknown): ImportedEpisodeResult | null {
    if (!isRecord(value) || typeof value.alreadyImported !== 'boolean') {
        return null
    }
    const episode = parseEpisodeDetail(value.episode)
    if (episode === null) {
        return null
    }
    return {episode, alreadyImported: value.alreadyImported}
}

/**
 * Parses an API envelope containing an imported episode result.
 *
 * @param value - The value to validate and parse
 * @returns The parsed API envelope, or `null` if the value is invalid
 */
export function parseImportedEpisodeEnvelope(
    value: unknown,
): ApiEnvelope<ImportedEpisodeResult> | null {
    return parseEnvelope(value, parseImportedEpisodeResult)
}

export function parseBulkImportQueued(value: unknown): BulkImportQueuedResult | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.jobId, 64) ||
        !isNonNegativeSafeInteger(value.totalEpisodes) ||
        !isNonNegativeSafeInteger(value.alreadyImported) ||
        typeof value.notifyEmail !== 'string' ||
        !isValidEmail(value.notifyEmail)
    ) {
        return null
    }

    return {
        jobId: value.jobId,
        totalEpisodes: value.totalEpisodes,
        alreadyImported: value.alreadyImported,
        notifyEmail: value.notifyEmail,
    }
}

export function parseBulkImportQueuedEnvelope(
    value: unknown,
): ApiEnvelope<BulkImportQueuedResult> | null {
    return parseEnvelope(value, parseBulkImportQueued)
}

function parseArticleRssImportChannel(
    value: unknown,
): ArticleRssImportPreview['channel'] | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.title, 255) ||
        !isNullableString(value.description, 20_000) ||
        !isNullableString(value.language, 16) ||
        !isNullableString(value.imageUrl, 2048) ||
        !isNullableString(value.link, 2048) ||
        !isBoundedString(value.suggestedSlug, 64)
    ) {
        return null
    }
    return {
        title: value.title,
        description: value.description,
        language: value.language,
        imageUrl: value.imageUrl,
        link: value.link,
        suggestedSlug: value.suggestedSlug,
    }
}

function parseArticleRssImportItemPreview(
    value: unknown,
): ArticleRssImportPreview['articles'][number] | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.guid, 512) ||
        !isBoundedString(value.title, 255) ||
        !isNullableString(value.body, 512_000) ||
        !isNullableString(value.excerpt, 20_000) ||
        !isNullableString(value.publishedAt, 64) ||
        !isNullableString(value.imageUrl, 2048) ||
        !isBoundedString(value.suggestedSlug, 64) ||
        !isNullableSafeInteger(value.alreadyImportedArticleId)
    ) {
        return null
    }
    return {
        guid: value.guid,
        title: value.title,
        body: value.body,
        excerpt: value.excerpt,
        publishedAt: value.publishedAt,
        imageUrl: value.imageUrl,
        suggestedSlug: value.suggestedSlug,
        alreadyImportedArticleId: value.alreadyImportedArticleId ?? null,
    }
}

function parseArticleRssImportPreview(value: unknown): ArticleRssImportPreview | null {
    if (!isRecord(value) || !isBoundedString(value.feedUrl, 2048)) {
        return null
    }
    const channel = parseArticleRssImportChannel(value.channel)
    const articles = parseBoundedArray(value.articles, 50_000, parseArticleRssImportItemPreview)
    if (channel === null || articles === null || typeof value.truncated !== 'boolean') {
        return null
    }
    return {
        feedUrl: value.feedUrl,
        channel,
        articles,
        truncated: value.truncated,
    }
}

export function parseArticleRssImportPreviewEnvelope(
    value: unknown,
): ApiEnvelope<ArticleRssImportPreview> | null {
    return parseEnvelope(value, parseArticleRssImportPreview)
}

function parseImportedArticleResult(value: unknown): ImportedArticleResult | null {
    if (!isRecord(value) || typeof value.alreadyImported !== 'boolean') {
        return null
    }
    const article = parseArticleDetail(value.article)
    if (article === null) {
        return null
    }
    return {article, alreadyImported: value.alreadyImported}
}

export function parseImportedArticleEnvelope(
    value: unknown,
): ApiEnvelope<ImportedArticleResult> | null {
    return parseEnvelope(value, parseImportedArticleResult)
}

export function parseArticleBulkImportQueued(
    value: unknown,
): ArticleBulkImportQueuedResult | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.jobId, 64) ||
        !isNonNegativeSafeInteger(value.totalArticles) ||
        !isNonNegativeSafeInteger(value.alreadyImported) ||
        typeof value.notifyEmail !== 'string' ||
        !isValidEmail(value.notifyEmail)
    ) {
        return null
    }

    return {
        jobId: value.jobId,
        totalArticles: value.totalArticles,
        alreadyImported: value.alreadyImported,
        notifyEmail: value.notifyEmail,
    }
}

export function parseArticleBulkImportQueuedEnvelope(
    value: unknown,
): ApiEnvelope<ArticleBulkImportQueuedResult> | null {
    return parseEnvelope(value, parseArticleBulkImportQueued)
}

export function parseBulkDeleteResult(value: unknown): BulkDeleteResult | null {
    if (!isRecord(value) || !Array.isArray(value.deletedIds)) {
        return null
    }
    if (
        value.deletedIds.length < 1 ||
        value.deletedIds.length > 100 ||
        !value.deletedIds.every((id) => isPositiveSafeInteger(id))
    ) {
        return null
    }
    return {deletedIds: [...value.deletedIds]}
}

export function parseBulkDeleteEnvelope(
    value: unknown,
): ApiEnvelope<BulkDeleteResult> | null {
    return parseEnvelope(value, parseBulkDeleteResult)
}

// ---------------------------------------------------------------------------
// Series
// ---------------------------------------------------------------------------

function isSeriesStatus(value: unknown): value is SeriesStatus {
    return value === 'DRAFT' || value === 'PUBLISHED'
}

function parseSeriesSummary(value: unknown): SeriesSummary | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.slug) ||
        !isBoundedString(value.title) ||
        !isSeriesStatus(value.status) ||
        !isNullableString(value.rssUrl, 2048)
    ) {
        return null
    }

    return {
        id: value.id,
        slug: value.slug,
        title: value.title,
        status: value.status,
        rssUrl: value.rssUrl,
        availableActions: parsePublicationActions(value.availableActions),
    }
}

function parseSeriesDetail(value: unknown): SeriesDetail | null {
    const summary = parseSeriesSummary(value)
    if (summary === null || !isRecord(value)) {
        return null
    }
    if (
        !isNullableString(value.description, 20000) ||
        !(value.coverAssetId === null || isPositiveSafeInteger(value.coverAssetId)) ||
        !isNullableString(value.language, 8) ||
        !isNullableString(value.itunesCategory, 128) ||
        typeof value.itunesExplicit !== 'boolean' ||
        !(
            value.defaultRequiredLevelSortOrder === null ||
            (typeof value.defaultRequiredLevelSortOrder === 'number' &&
                Number.isSafeInteger(value.defaultRequiredLevelSortOrder) &&
                value.defaultRequiredLevelSortOrder >= 0)
        ) ||
        !isNullableString(value.rssUrl, 2048)
    ) {
        return null
    }

    return {
        ...summary,
        description: value.description,
        coverAssetId: value.coverAssetId,
        language: value.language,
        itunesCategory: value.itunesCategory,
        itunesExplicit: value.itunesExplicit,
        defaultRequiredLevelSortOrder: value.defaultRequiredLevelSortOrder,
        rssUrl: value.rssUrl,
        createdBy: parseNullableUserId(value.createdBy),
    }
}

export function parseSeriesListEnvelope(
    value: unknown,
): ApiEnvelope<SeriesSummary[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 100, parseSeriesSummary),
    )
}

export function parseSeriesEnvelope(
    value: unknown,
): ApiEnvelope<SeriesDetail> | null {
    return parseEnvelope(value, parseSeriesDetail)
}

function parseSeriesPurgeAsset(value: unknown): SeriesPurgePreview['assetsToDelete'][number] | null {
    if (!isRecord(value) || !isPositiveSafeInteger(value.id) || !isNullableString(value.filename, 512)) {
        return null
    }
    return {id: value.id, filename: value.filename}
}

function parseSeriesPurgePreview(value: unknown): SeriesPurgePreview | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.seriesId) ||
        !isBoundedString(value.slug, 64) ||
        !isBoundedString(value.title, 255) ||
        !isBoundedString(value.status, 16) ||
        !isNonNegativeSafeInteger(value.episodeCount) ||
        !isNonNegativeSafeInteger(value.accessRuleCount) ||
        !Array.isArray(value.assetsToDelete) ||
        !Array.isArray(value.assetsRetained)
    ) {
        return null
    }
    const assetsToDelete = value.assetsToDelete.map(parseSeriesPurgeAsset)
    const assetsRetained = value.assetsRetained.map(parseSeriesPurgeAsset)
    if (assetsToDelete.some((asset) => asset === null) || assetsRetained.some((asset) => asset === null)) {
        return null
    }
    return {
        seriesId: value.seriesId,
        slug: value.slug,
        title: value.title,
        status: value.status,
        episodeCount: value.episodeCount,
        accessRuleCount: value.accessRuleCount,
        assetsToDelete: assetsToDelete as SeriesPurgePreview['assetsToDelete'],
        assetsRetained: assetsRetained as SeriesPurgePreview['assetsRetained'],
    }
}

function parseSeriesPurgeQueued(value: unknown): SeriesPurgeQueued | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.jobId, 64) ||
        !isPositiveSafeInteger(value.seriesId)
    ) {
        return null
    }
    return {
        jobId: value.jobId,
        seriesId: value.seriesId,
    }
}

export function parseSeriesPurgePreviewEnvelope(
    value: unknown,
): ApiEnvelope<SeriesPurgePreview> | null {
    return parseEnvelope(value, parseSeriesPurgePreview)
}

export function parseSeriesPurgeQueuedEnvelope(
    value: unknown,
): ApiEnvelope<SeriesPurgeQueued> | null {
    return parseEnvelope(value, parseSeriesPurgeQueued)
}

// ---------------------------------------------------------------------------
// Media assets — full backend MediaAssetView projection
// ---------------------------------------------------------------------------

export function parseMediaAsset(value: unknown): MediaAsset | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.status) ||
        !isBoundedString(value.assetType) ||
        !isBoundedString(value.s3Key) ||
        !isBoundedString(value.visibility) ||
        !isBoundedString(value.scope) ||
        !isBoundedString(value.createdAt, 64) ||
        !isBoundedString(value.updatedAt, 64) ||
        !(value.episodeId === null || isPositiveSafeInteger(value.episodeId)) ||
        !(value.ownerUserId === null || isPositiveSafeInteger(value.ownerUserId)) ||
        !(
            value.folderId === null ||
            value.folderId === undefined ||
            isPositiveSafeInteger(value.folderId)
        )
    ) {
        return null
    }

    return {
        id: value.id,
        s3Key: value.s3Key,
        visibility: value.visibility,
        scope: value.scope,
        assetType: value.assetType,
        status: value.status,
        mimeType: isNullableString(value.mimeType, 128) ? value.mimeType : null,
        originalFilename: isNullableString(value.originalFilename, 255)
            ? value.originalFilename
            : null,
        sizeBytes:
            value.sizeBytes === null || value.sizeBytes === undefined
                ? null
                : isPositiveSafeInteger(value.sizeBytes)
                  ? value.sizeBytes
                  : null,
        bytesTransferred:
            value.bytesTransferred === null || value.bytesTransferred === undefined
                ? 0
                : isNonNegativeSafeInteger(value.bytesTransferred)
                  ? value.bytesTransferred
                  : 0,
        episodeId: value.episodeId ?? null,
        ownerUserId: value.ownerUserId ?? null,
        folderId:
            value.folderId === null || value.folderId === undefined
                ? null
                : value.folderId,
        createdBy: parseNullableUserId(value.createdBy),
        cdnUrl: isNullableString(value.cdnUrl, 4096) ? value.cdnUrl : null,
        createdAt: value.createdAt,
        updatedAt: value.updatedAt,
    }
}

export function parseMediaFolder(value: unknown): MediaFolder | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.name, 255) ||
        !(value.parentId === null || isPositiveSafeInteger(value.parentId)) ||
        !isBoundedString(value.createdAt, 64) ||
        !isBoundedString(value.updatedAt, 64) ||
        !isNonNegativeSafeInteger(value.assetCount)
    ) {
        return null
    }

    return {
        id: value.id,
        name: value.name,
        parentId: value.parentId,
        createdBy: parseNullableUserId(value.createdBy),
        createdAt: value.createdAt,
        updatedAt: value.updatedAt,
        assetCount: value.assetCount,
    }
}

export function parseMediaFolderEnvelope(
    value: unknown,
): ApiEnvelope<MediaFolder> | null {
    return parseEnvelope(value, parseMediaFolder)
}

export function parseMediaFolderListEnvelope(
    value: unknown,
): ApiEnvelope<MediaFolder[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, Number.MAX_SAFE_INTEGER, parseMediaFolder),
    )
}

/** Effective per-type upload limits; all four bounds are required. */
export function parseMediaUploadLimits(value: unknown): MediaUploadLimits | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.maxAudioBytes) ||
        !isPositiveSafeInteger(value.maxImageBytes) ||
        !isPositiveSafeInteger(value.maxVideoBytes) ||
        !isPositiveSafeInteger(value.maxDocumentBytes)
    ) {
        return null
    }

    return {
        maxAudioBytes: value.maxAudioBytes,
        maxImageBytes: value.maxImageBytes,
        maxVideoBytes: value.maxVideoBytes,
        maxDocumentBytes: value.maxDocumentBytes,
    }
}

export function parseMediaUploadLimitsEnvelope(
    value: unknown,
): ApiEnvelope<MediaUploadLimits> | null {
    return parseEnvelope(value, parseMediaUploadLimits)
}

// ---------------------------------------------------------------------------
// RBAC (issue #148)
// ---------------------------------------------------------------------------

function isRbacEntityType(value: unknown): value is RbacEntityType {
    return (
        value === 'EPISODE' ||
        value === 'ARTICLE' ||
        value === 'SERIES' ||
        value === 'MEDIA_ASSET' ||
        value === 'MEDIA_FOLDER'
    )
}

function isRbacOperation(value: unknown): value is RbacOperation {
    return (
        value === 'CREATE' ||
        value === 'READ' ||
        value === 'UPDATE' ||
        value === 'DELETE' ||
        value === 'PUBLISH' ||
        value === 'SCHEDULE' ||
        value === 'UNPUBLISH' ||
        value === 'ARCHIVE' ||
        value === 'UNARCHIVE' ||
        value === 'MOVE'
    )
}

function isRbacRestrictionScope(value: unknown): value is RbacRestrictionScope {
    return value === 'DENY' || value === 'OTHERS_ONLY'
}

function isRbacEffectiveAccess(value: unknown): value is RbacEffectiveAccess {
    return value === 'FULL' || value === 'OWN_ONLY' || value === 'DENIED'
}

export function parsePermissionRestriction(value: unknown): PermissionRestriction | null {
    if (
        !isRecord(value) ||
        !isRbacEntityType(value.entityType) ||
        !isRbacOperation(value.operation) ||
        !isRbacRestrictionScope(value.scope)
    ) {
        return null
    }
    return {
        entityType: value.entityType,
        operation: value.operation,
        scope: value.scope,
    }
}

export function parsePermissionRestrictionListEnvelope(
    value: unknown,
): ApiEnvelope<PermissionRestriction[]> | null {
    return parseEnvelope(value, (data) => parseBoundedArray(data, 200, parsePermissionRestriction))
}

function parseEffectiveRights(value: unknown): EffectiveRights | null {
    const data = value
    {
        if (
            !isRecord(data) ||
            !isPositiveSafeInteger(data.userId) ||
            !Array.isArray(data.roles) ||
            !data.roles.every((role): role is string => typeof role === 'string')
        ) {
            return null
        }
        const restrictions = parseBoundedArray(data.restrictions ?? [], 200, parsePermissionRestriction)
        if (restrictions === null || !isRecord(data.effective)) {
            return null
        }
        const effective: EffectiveRights['effective'] = {}
        for (const [entityKey, operations] of Object.entries(data.effective)) {
            if (!isRbacEntityType(entityKey) || !isRecord(operations)) {
                return null
            }
            const resolved: Partial<Record<RbacOperation, RbacEffectiveAccess>> = {}
            for (const [operationKey, access] of Object.entries(operations)) {
                if (!isRbacOperation(operationKey) || !isRbacEffectiveAccess(access)) {
                    return null
                }
                resolved[operationKey] = access
            }
            effective[entityKey] = resolved
        }
        return {
            userId: data.userId,
            roles: data.roles,
            restrictions,
            effective,
        }
    }
}

export function parseEffectiveRightsEnvelope(
    value: unknown,
): ApiEnvelope<EffectiveRights> | null {
    return parseEnvelope(value, parseEffectiveRights)
}

/**
 * Batch variant (#345): the platform tenant page fetches every editor's rights in one request.
 */
export function parseEffectiveRightsListEnvelope(
    value: unknown,
): ApiEnvelope<EffectiveRights[]> | null {
    return parseEnvelope(value, (data) => parseBoundedArray(data, 200, parseEffectiveRights))
}

/**
 * Lenient creator reference: positive ids pass through, anything else
 * (null, missing, malformed) becomes null. The backend decides per row.
 */
function parseNullableUserId(value: unknown): number | null {
    return value === null || value === undefined
        ? null
        : isPositiveSafeInteger(value)
          ? value
          : null
}

function parseStringRecord(value: unknown): Record<string, string> | null {
    if (!isRecord(value)) {
        return null
    }

    const result: Record<string, string> = {}
    for (const [key, entry] of Object.entries(value)) {
        if (typeof entry !== 'string') {
            return null
        }
        result[key] = entry
    }

    return result
}

export function parseUploadUrlResponse(value: unknown): UploadUrlResponse | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.assetId) ||
        !isBoundedString(value.uploadUrl, 4096)
    ) {
        return null
    }

    const headers =
        value.headers === undefined || value.headers === null
            ? null
            : parseStringRecord(value.headers)
    if (value.headers !== undefined && value.headers !== null && headers === null) {
        return null
    }

    return {
        assetId: value.assetId,
        uploadUrl: value.uploadUrl,
        expiresAt: isNullableString(value.expiresAt, 64) ? value.expiresAt : null,
        headers,
    }
}

export function parseMediaAssetEnvelope(
    value: unknown,
): ApiEnvelope<MediaAsset> | null {
    return parseEnvelope(value, parseMediaAsset)
}

export function parseMediaListEnvelope(
    value: unknown,
): ApiEnvelope<MediaAsset[]> | null {
    return parseEnvelope(value, (data) => parseBoundedArray(data, 100, parseMediaAsset))
}

const MEDIA_ASSET_REFERENCE_KINDS = new Set([
    'EPISODE_AUDIO',
    'EPISODE_COVER',
    'SERIES_COVER',
    'FORMAT_COVER',
    'ARTICLE_HERO',
    'DIGITAL_PUBLICATION',
    'MEDIA_EPISODE_LINK',
])

export function parseMediaAssetReference(value: unknown): MediaAssetReference | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.kind, 64) ||
        !MEDIA_ASSET_REFERENCE_KINDS.has(value.kind) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.title, 255)
    ) {
        return null
    }

    return {
        kind: value.kind,
        id: value.id,
        title: value.title,
    }
}

export function parseMediaAssetReferenceListEnvelope(
    value: unknown,
): ApiEnvelope<MediaAssetReference[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 500, parseMediaAssetReference),
    )
}

/** Validates a signed preview/onboarding URL (https only). */
function parseHttpsDataUrl(value: unknown): string | null {
    if (!isRecord(value) || !isRecord(value.data)) {
        return null
    }
    const url = value.data.url
    if (!isBoundedString(url, 4096) || url.length === 0) {
        return null
    }
    try {
        const parsed = new URL(url)
        if (parsed.protocol !== 'https:') {
            return null
        }
    } catch {
        return null
    }
    return url
}

export function parsePreviewUrlEnvelope(value: unknown): string | null {
    return parseHttpsDataUrl(value)
}

export function parseStripeOnboardEnvelope(value: unknown): string | null {
    return parseHttpsDataUrl(value)
}

// ---------------------------------------------------------------------------
// Subscription products / levels / rules / grants
// ---------------------------------------------------------------------------

function isOfferingType(value: unknown): value is OfferingType {
    return value === 'LEVEL' || value === 'PACKAGE'
}

function isBillingInterval(value: unknown): value is BillingInterval {
    return value === 'MONTH' || value === 'YEAR' || value === 'ONE_TIME'
}

function isProductAccessScopeType(value: unknown): value is ProductAccessScopeType {
    return (
        value === 'ALL_PODCASTS' ||
        value === 'PODCAST_SERIES' ||
        value === 'FORMAT' ||
        value === 'CATEGORY' ||
        value === 'DIGITAL_ASSET' ||
        value === 'FEED_BUILDER'
    )
}

function parseSubscriptionProduct(value: unknown): SubscriptionProduct | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.slug) ||
        !isBoundedString(value.title) ||
        !isOfferingType(value.offeringType) ||
        !isNonNegativeSafeInteger(value.sortOrder) ||
        typeof value.active !== 'boolean' ||
        !isNullableString(value.description, 2000) ||
        !(value.priceCents === null || isNonNegativeSafeInteger(value.priceCents)) ||
        !isBoundedString(value.currency, 3) ||
        !isBillingInterval(value.billingInterval) ||
        !isNullableString(value.stripeProductId, 64) ||
        !isNullableString(value.stripePriceId, 64)
    ) {
        return null
    }

    return {
        id: value.id,
        slug: value.slug,
        title: value.title,
        offeringType: value.offeringType,
        sortOrder: value.sortOrder,
        active: value.active,
        description: value.description,
        priceCents: value.priceCents,
        currency: value.currency,
        billingInterval: value.billingInterval,
        stripeProductId: value.stripeProductId,
        stripePriceId: value.stripePriceId,
    }
}

export function parseProductListEnvelope(
    value: unknown,
): ApiEnvelope<SubscriptionProduct[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 500, parseSubscriptionProduct),
    )
}

/** Validates an unwrapped tenant product array (post-envelope). */
export function parseSubscriptionProductList(
    value: unknown,
): SubscriptionProduct[] | null {
    return parseBoundedArray(value, 500, parseSubscriptionProduct)
}

export function parseProductEnvelope(
    value: unknown,
): ApiEnvelope<SubscriptionProduct> | null {
    return parseEnvelope(value, parseSubscriptionProduct)
}

function parseLevelSummary(value: unknown): LevelSummary | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.slug) ||
        !isBoundedString(value.title) ||
        !isNonNegativeSafeInteger(value.sortOrder)
    ) {
        return null
    }

    return {
        id: value.id,
        slug: value.slug,
        title: value.title,
        sortOrder: value.sortOrder,
    }
}

export function parseLevelListEnvelope(
    value: unknown,
): ApiEnvelope<LevelSummary[]> | null {
    return parseEnvelope(value, (data) => parseBoundedArray(data, 500, parseLevelSummary))
}

function parseProductAccessRule(value: unknown): ProductAccessRule | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isPositiveSafeInteger(value.productId) ||
        !isProductAccessScopeType(value.scopeType) ||
        !(value.scopeId === null || isPositiveSafeInteger(value.scopeId)) ||
        !isBoundedString(value.effect) ||
        !isBoundedString(value.createdAt, 64)
    ) {
        return null
    }

    return {
        id: value.id,
        productId: value.productId,
        scopeType: value.scopeType,
        scopeId: value.scopeId,
        effect: value.effect,
        createdAt: value.createdAt,
    }
}

export function parseProductRuleListEnvelope(
    value: unknown,
): ApiEnvelope<ProductAccessRule[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 500, parseProductAccessRule),
    )
}

function parseSubscriptionGrant(value: unknown): SubscriptionGrant | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isPositiveSafeInteger(value.userId) ||
        !isBoundedString(value.email) ||
        !isValidEmail(value.email) ||
        !isPositiveSafeInteger(value.productId) ||
        !isBoundedString(value.productSlug) ||
        !isBoundedString(value.productTitle) ||
        !isBoundedString(value.status) ||
        !isBoundedString(value.source) ||
        (value.externalSubscriptionId != null && !isBoundedString(value.externalSubscriptionId))
    ) {
        return null
    }

    return {
        id: value.id,
        userId: value.userId,
        email: value.email,
        productId: value.productId,
        productSlug: value.productSlug,
        productTitle: value.productTitle,
        status: value.status,
        source: value.source,
        externalSubscriptionId:
            typeof value.externalSubscriptionId === 'string' ? value.externalSubscriptionId : null,
    }
}

export function parseSubscriptionGrantEnvelope(
    value: unknown,
): ApiEnvelope<SubscriptionGrant> | null {
    return parseEnvelope(value, parseSubscriptionGrant)
}

function parseGrantPagingMeta(
    metadata: unknown,
): {page: number; size: number; totalElements: number} | null {
    if (!isRecord(metadata)) {
        return null
    }
    const {page, size, totalElements} = metadata
    if (
        typeof page !== 'number' ||
        !Number.isSafeInteger(page) ||
        page < 0 ||
        typeof size !== 'number' ||
        !Number.isSafeInteger(size) ||
        size < 1 ||
        size > 200 ||
        typeof totalElements !== 'number' ||
        !Number.isSafeInteger(totalElements) ||
        totalElements < 0
    ) {
        return null
    }
    return {page, size, totalElements}
}

/** One page of manual grants with the server-side paging metadata (#893). */
export function parseSubscriptionGrantPage(
    value: unknown,
): DirectoryListPage<SubscriptionGrant> | null {
    if (!isRecord(value) || !isValidHttpStatus(value.statusCode)) {
        return null
    }
    const content = parseBoundedArray(value.data, 200, parseSubscriptionGrant)
    const meta = parseGrantPagingMeta(value.metadata)
    if (content === null || meta === null) {
        return null
    }
    return {content, ...meta}
}

function parseAccessCode(value: unknown): AccessCode | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.code, 32) ||
        value.code.length === 0 ||
        !isPositiveSafeInteger(value.productId) ||
        !isBoundedString(value.productSlug) ||
        !isBoundedString(value.productTitle) ||
        !isPositiveSafeInteger(value.durationDays) ||
        typeof value.active !== 'boolean' ||
        !isBoundedString(value.createdAt, 64) ||
        !isNullableString(value.redeemedAt, 64) ||
        (value.redeemedByEmail !== null &&
            value.redeemedByEmail !== undefined &&
            !isBoundedString(value.redeemedByEmail, 254))
    ) {
        return null
    }

    return {
        id: value.id,
        code: value.code,
        productId: value.productId,
        productSlug: value.productSlug,
        productTitle: value.productTitle,
        durationDays: value.durationDays,
        active: value.active,
        createdAt: value.createdAt,
        redeemedAt: value.redeemedAt ?? null,
        redeemedByEmail:
            typeof value.redeemedByEmail === 'string'
                ? value.redeemedByEmail
                : null,
    }
}

export function parseAccessCodeEnvelope(
    value: unknown,
): ApiEnvelope<AccessCode> | null {
    return parseEnvelope(value, parseAccessCode)
}

export function parseAccessCodeListEnvelope(
    value: unknown,
): ApiEnvelope<AccessCode[]> | null {
    return parseEnvelope(value, (data) => parseBoundedArray(data, 500, parseAccessCode))
}

export function parseAccessCodePage(
    value: unknown,
): DirectoryListPage<AccessCode> | null {
    if (!isRecord(value) || !isValidHttpStatus(value.statusCode)) {
        return null
    }
    const content = parseBoundedArray(value.data, 200, parseAccessCode)
    const meta = parseGrantPagingMeta(value.metadata)
    if (content === null || meta === null) {
        return null
    }
    return {content, ...meta}
}

// ---------------------------------------------------------------------------
// Formats / categories
// ---------------------------------------------------------------------------

function parseFormatSummary(value: unknown): FormatSummary | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.slug) ||
        !isBoundedString(value.name) ||
        typeof value.active !== 'boolean' ||
        !isNullableString(value.description, 20000) ||
        !(
            value.requiredLevelSortOrder === null ||
            value.requiredLevelSortOrder === undefined ||
            (isSafeInteger(value.requiredLevelSortOrder) &&
                value.requiredLevelSortOrder >= 0)
        ) ||
        !isNonNegativeSafeInteger(value.sortOrder) ||
        !(
            value.coverAssetId === null ||
            value.coverAssetId === undefined ||
            isPositiveSafeInteger(value.coverAssetId)
        )
    ) {
        return null
    }

    return {
        id: value.id,
        slug: value.slug,
        name: value.name,
        active: value.active,
        description: value.description,
        requiredLevelSortOrder:
            value.requiredLevelSortOrder === null ||
            value.requiredLevelSortOrder === undefined
                ? null
                : value.requiredLevelSortOrder,
        sortOrder: value.sortOrder,
        coverAssetId:
            value.coverAssetId === null || value.coverAssetId === undefined
                ? null
                : value.coverAssetId,
    }
}

export function parseFormatListEnvelope(
    value: unknown,
): ApiEnvelope<FormatSummary[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 500, parseFormatSummary),
    )
}

export function parseFormatEnvelope(
    value: unknown,
): ApiEnvelope<FormatSummary> | null {
    return parseEnvelope(value, parseFormatSummary)
}

function parseCategorySummary(value: unknown): CategorySummary | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.slug) ||
        !isBoundedString(value.name) ||
        !(value.parentId === null || isPositiveSafeInteger(value.parentId)) ||
        typeof value.active !== 'boolean'
    ) {
        return null
    }

    return {
        id: value.id,
        slug: value.slug,
        name: value.name,
        parentId: value.parentId,
        active: value.active,
    }
}

export function parseCategoryListEnvelope(
    value: unknown,
): ApiEnvelope<CategorySummary[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 500, parseCategorySummary),
    )
}

export function parseCategoryEnvelope(
    value: unknown,
): ApiEnvelope<CategorySummary> | null {
    return parseEnvelope(value, parseCategorySummary)
}

// ---------------------------------------------------------------------------
// Site configuration (studio shape — requires the studio desk config)
// ---------------------------------------------------------------------------

type StudioDesks = SiteConfig['studioDesks']
type StudioHomeValue = SiteConfig['studioHome']

function parseStudioDesks(value: unknown): StudioDesks | null {
    if (!Array.isArray(value) || value.length > 2) {
        return null
    }

    const desks: StudioDesks = []
    for (const item of value) {
        if (item === 'WRITE' || item === 'PODCAST') {
            desks.push(item)
        } else {
            return null
        }
    }

    return desks
}

function parseStudioHome(value: unknown): StudioHomeValue | null {
    if (value === 'OVERVIEW' || value === 'WRITE_DESK' || value === 'PODCAST_DESK') {
        return value
    }

    return null
}

interface BrandingShape {
    siteTitle: string | null
    primaryColor: string | null
    secondaryColor: string | null
    logoUrl: string | null
    faviconUrl: string | null
}

function parseBranding(data: Record<string, unknown>): BrandingShape | null {
    if (
        !isRecord(data.branding) ||
        !isNullableString(data.branding.siteTitle) ||
        !isNullableString(data.branding.primaryColor) ||
        !isNullableString(data.branding.secondaryColor) ||
        !isNullableString(data.branding.logoUrl) ||
        !isNullableString(data.branding.faviconUrl)
    ) {
        return null
    }

    return {
        siteTitle: data.branding.siteTitle,
        primaryColor: data.branding.primaryColor,
        secondaryColor: data.branding.secondaryColor,
        logoUrl: data.branding.logoUrl,
        faviconUrl: data.branding.faviconUrl,
    }
}

interface TenantShape {
    slug: string
    name: string
}

function parseTenantInfo(data: Record<string, unknown>): TenantShape | null {
    if (
        !isRecord(data.tenant) ||
        !isBoundedString(data.tenant.slug) ||
        !isBoundedString(data.tenant.name)
    ) {
        return null
    }

    return {slug: data.tenant.slug, name: data.tenant.name}
}

/**
 * Parses the studio variant of the public site-config envelope. Requires the
 * studio desk configuration (`studioHome`, `studioDesks`) that the dashboard
 * depends on; the backend always serializes these fields.
 */
export function parseStudioSiteConfigEnvelope(
    value: unknown,
): ApiEnvelope<SiteConfig> | null {
    return parseEnvelope(value, (data) => {
        if (!isRecord(data) || !isStringArray(data.enabledModules)) {
            return null
        }

        const tenant = parseTenantInfo(data)
        const branding = parseBranding(data)
        const studioHome = parseStudioHome(data.studioHome)
        const studioDesks = parseStudioDesks(data.studioDesks)
        if (
            tenant === null ||
            branding === null ||
            studioHome === null ||
            studioDesks === null
        ) {
            return null
        }

        return {
            tenant,
            enabledModules: data.enabledModules,
            branding,
            publicSiteUrl: isNullableString(data.publicSiteUrl) ? data.publicSiteUrl : null,
            publicRssUrl: isNullableString(data.publicRssUrl)
                ? data.publicRssUrl
                : null,
            publicArticleRssUrl: isNullableString(data.publicArticleRssUrl)
                ? data.publicArticleRssUrl
                : null,
            analytics: parseSiteAnalytics(data.analytics),
            studioHome,
            studioDesks,
            emailNotifyAvailable: data.emailNotifyAvailable === true,
        }
    })
}

// ---------------------------------------------------------------------------
// Tenant settings: branding / domains / users / subscribers / templates
// ---------------------------------------------------------------------------

function parseTenantBranding(value: unknown): TenantBranding | null {
    if (
        !isRecord(value) ||
        !isNullableString(value.siteTitle, 255) ||
        !isNullableString(value.primaryColor, 16) ||
        !isNullableString(value.secondaryColor, 16) ||
        !isNullableString(value.logoUrl, 2048) ||
        !isNullableString(value.faviconUrl, 2048) ||
        !isNullableString(value.umamiWebsiteId, 64) ||
        !isNullableString(value.umamiHostUrl, 512)
    ) {
        return null
    }

    return {
        siteTitle: value.siteTitle,
        primaryColor: value.primaryColor,
        secondaryColor: value.secondaryColor,
        logoUrl: value.logoUrl,
        faviconUrl: value.faviconUrl,
        umamiWebsiteId: value.umamiWebsiteId,
        umamiHostUrl: value.umamiHostUrl,
    }
}

export function parseBrandingEnvelope(
    value: unknown,
): ApiEnvelope<TenantBranding> | null {
    return parseEnvelope(value, parseTenantBranding)
}

function parseTenantContactEmail(value: unknown): TenantContactEmail | null {
    if (!isRecord(value) || !isNullableString(value.contactEmail, 255)) {
        return null
    }

    return {contactEmail: value.contactEmail}
}

export function parseContactEmailEnvelope(
    value: unknown,
): ApiEnvelope<TenantContactEmail> | null {
    return parseEnvelope(value, parseTenantContactEmail)
}

function parseTenantDomain(value: unknown): TenantDomain | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.host, 253) ||
        typeof value.primary !== 'boolean' ||
        typeof value.verified !== 'boolean'
    ) {
        return null
    }

    return {
        host: value.host,
        primary: value.primary,
        verified: value.verified,
    }
}

export function parseDomainListEnvelope(
    value: unknown,
): ApiEnvelope<TenantDomain[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 100, parseTenantDomain),
    )
}

export function parseDomainEnvelope(
    value: unknown,
): ApiEnvelope<TenantDomain> | null {
    return parseEnvelope(value, parseTenantDomain)
}

function parseDomainVerificationChallenge(
    value: unknown,
): DomainVerificationChallenge | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.host, 253) ||
        !isBoundedString(value.token, 512) ||
        !isBoundedString(value.dnsTxtValue, 512) ||
        !isBoundedString(value.dnsNameHint, 512)
    ) {
        return null
    }

    return {
        host: value.host,
        token: value.token,
        dnsTxtValue: value.dnsTxtValue,
        dnsNameHint: value.dnsNameHint,
    }
}

export function parseDomainVerificationEnvelope(
    value: unknown,
): ApiEnvelope<DomainVerificationChallenge> | null {
    return parseEnvelope(value, parseDomainVerificationChallenge)
}

function isTenantApiKeyScope(value: unknown): value is TenantApiKeyScope {
    return value === 'content:read' || value === 'content:write'
}

function parseTenantApiKeyScopes(value: unknown): TenantApiKeyScope[] | null {
    if (!Array.isArray(value) || value.length === 0 || value.length > 8) {
        return null
    }
    const scopes: TenantApiKeyScope[] = []
    for (const item of value) {
        if (!isTenantApiKeyScope(item)) {
            return null
        }
        scopes.push(item)
    }
    return scopes
}

function parseTenantApiKey(value: unknown): TenantApiKey | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.name, 100) ||
        !isBoundedString(value.prefix, 16) ||
        !isBoundedString(value.createdAt, 64) ||
        !isNullableString(value.lastUsedAt, 64) ||
        !isNullableString(value.expiresAt, 64) ||
        !isNullableString(value.revokedAt, 64)
    ) {
        return null
    }
    const scopes = parseTenantApiKeyScopes(value.scopes)
    if (scopes === null) {
        return null
    }
    return {
        id: value.id,
        name: value.name,
        prefix: value.prefix,
        scopes,
        createdAt: value.createdAt,
        lastUsedAt: value.lastUsedAt,
        expiresAt: value.expiresAt,
        revokedAt: value.revokedAt,
    }
}

function parseCreatedTenantApiKey(value: unknown): CreatedTenantApiKey | null {
    const base = parseTenantApiKey(value)
    if (base === null || !isRecord(value) || !isBoundedString(value.secret, 512)) {
        return null
    }
    return {...base, secret: value.secret}
}

export function parseTenantApiKeyListEnvelope(
    value: unknown,
): ApiEnvelope<TenantApiKey[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 100, parseTenantApiKey),
    )
}

export function parseTenantApiKeyEnvelope(
    value: unknown,
): ApiEnvelope<TenantApiKey> | null {
    return parseEnvelope(value, parseTenantApiKey)
}

export function parseCreatedTenantApiKeyEnvelope(
    value: unknown,
): ApiEnvelope<CreatedTenantApiKey> | null {
    return parseEnvelope(value, parseCreatedTenantApiKey)
}

function isMembershipStatus(value: unknown): value is MembershipStatus {
    return value === 'ACTIVE' || value === 'INVITED' || value === 'DISABLED'
}

function parseTenantUser(value: unknown): TenantUser | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.userId) ||
        !isBoundedString(value.email, 254) ||
        !isValidEmail(value.email) ||
        !isNullableString(value.name, 200) ||
        !isStringArray(value.roles) ||
        !isMembershipStatus(value.status) ||
        (value.invitedAt !== undefined && !isNullableString(value.invitedAt, 64)) ||
        (value.lastLoginAt !== undefined && !isNullableString(value.lastLoginAt, 64))
    ) {
        return null
    }

    return {
        userId: value.userId,
        email: value.email,
        name: value.name,
        roles: value.roles,
        status: value.status,
        invitedAt: value.invitedAt ?? null,
        lastLoginAt: value.lastLoginAt ?? null,
    }
}

export function parseTenantUserListEnvelope(
    value: unknown,
): ApiEnvelope<TenantUser[]> | null {
    return parseEnvelope(value, (data) => parseBoundedArray(data, 500, parseTenantUser))
}

function parseDirectoryPagingMeta(
    metadata: unknown,
): {page: number; size: number; totalElements: number} | null {
    if (!isRecord(metadata)) {
        return null
    }
    const page = metadata.page
    const size = metadata.size
    const totalElements = metadata.totalElements
    if (
        typeof page !== 'number' ||
        !Number.isSafeInteger(page) ||
        page < 0 ||
        typeof size !== 'number' ||
        !Number.isSafeInteger(size) ||
        size < 1 ||
        size > 100 ||
        typeof totalElements !== 'number' ||
        !Number.isSafeInteger(totalElements) ||
        totalElements < 0
    ) {
        return null
    }
    return {page, size, totalElements}
}

/**
 * Parses a paged tenant-user directory response (#561).
 * Bound is 100 to match the API's max page size.
 */
export function parseTenantUserDirectoryPage(
    value: unknown,
): DirectoryListPage<TenantUser> | null {
    if (!isRecord(value) || !isValidHttpStatus(value.statusCode)) {
        return null
    }
    const content = parseBoundedArray(value.data, 100, parseTenantUser)
    const meta = parseDirectoryPagingMeta(value.metadata)
    if (content === null || meta === null) {
        return null
    }
    return {content, ...meta}
}

export function parseTenantUserEnvelope(
    value: unknown,
): ApiEnvelope<TenantUser> | null {
    return parseEnvelope(value, parseTenantUser)
}

function parseInviteTenantUserResponse(value: unknown): InviteTenantUserResponse | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.email, 254) ||
        !isValidEmail(value.email) ||
        !isBoundedString(value.role) ||
        !isBoundedString(value.status) ||
        !(value.inviteToken === null || isBoundedString(value.inviteToken, 512))
    ) {
        return null
    }

    return {
        email: value.email,
        role: value.role,
        status: value.status,
        inviteToken: value.inviteToken,
    }
}

export function parseInviteTenantUserEnvelope(
    value: unknown,
): ApiEnvelope<InviteTenantUserResponse> | null {
    return parseEnvelope(value, parseInviteTenantUserResponse)
}

// ---------------------------------------------------------------------------
// Subscriber feed admin views (tenant scope)
// ---------------------------------------------------------------------------

function parseSubscriberFeedAdminView(value: unknown): SubscriberFeedAdminView | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isPositiveSafeInteger(value.userId) ||
        !isBoundedString(value.userEmail, 255) ||
        !isBoundedString(value.title, 255) ||
        typeof value.isDefault !== 'boolean' ||
        typeof value.enabled !== 'boolean' ||
        !isBoundedString(value.createdAt, 64) ||
        !isBoundedString(value.updatedAt, 64)
    ) {
        return null
    }

    const formatIds =
        value.formatIds === undefined
            ? []
            : Array.isArray(value.formatIds) &&
                value.formatIds.length <= 50 &&
                value.formatIds.every(isPositiveSafeInteger)
              ? value.formatIds
              : null
    const formats =
        value.formats === undefined ? [] : parseTagArray(value.formats)
    if (formatIds === null || formats === null) {
        return null
    }

    return {
        id: value.id,
        userId: value.userId,
        userEmail: value.userEmail,
        title: value.title,
        isDefault: value.isDefault,
        enabled: value.enabled,
        formatIds,
        formats,
        createdAt: value.createdAt,
        updatedAt: value.updatedAt,
    }
}

function parseFeedPagingMeta(
    metadata: unknown,
): {page: number; size: number; totalElements: number} | null {
    if (!isRecord(metadata)) {
        return null
    }
    const {page, size, totalElements} = metadata
    if (
        typeof page !== 'number' ||
        !Number.isSafeInteger(page) ||
        page < 0 ||
        typeof size !== 'number' ||
        !Number.isSafeInteger(size) ||
        size < 1 ||
        size > 200 ||
        typeof totalElements !== 'number' ||
        !Number.isSafeInteger(totalElements) ||
        totalElements < 0
    ) {
        return null
    }
    return {page, size, totalElements}
}

/** One page of the subscriber feed admin list with the server-side total (#1233). */
export function parseSubscriberFeedAdminPage(
    value: unknown,
): DirectoryListPage<SubscriberFeedAdminView> | null {
    if (!isRecord(value) || !isValidHttpStatus(value.statusCode)) {
        return null
    }
    const content = parseBoundedArray(value.data, 200, parseSubscriberFeedAdminView)
    const meta = parseFeedPagingMeta(value.metadata)
    if (content === null || meta === null) {
        return null
    }
    return {content, ...meta}
}

export function parseSubscriberFeedAdminEnvelope(
    value: unknown,
): ApiEnvelope<SubscriberFeedAdminView> | null {
    return parseEnvelope(value, parseSubscriberFeedAdminView)
}

// ---------------------------------------------------------------------------
// Article feed admin views (tenant scope)
// ---------------------------------------------------------------------------

function parseArticleFeedAdminView(value: unknown): ArticleFeedAdminView | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isPositiveSafeInteger(value.userId) ||
        !isBoundedString(value.userEmail, 255) ||
        !isBoundedString(value.title, 255) ||
        typeof value.isDefault !== 'boolean' ||
        typeof value.enabled !== 'boolean' ||
        !isBoundedString(value.createdAt, 64) ||
        !isBoundedString(value.updatedAt, 64)
    ) {
        return null
    }

    const categoryIds =
        value.categoryIds === undefined
            ? []
            : Array.isArray(value.categoryIds) &&
                value.categoryIds.length <= 50 &&
                value.categoryIds.every(isPositiveSafeInteger)
              ? value.categoryIds
              : null
    const categories =
        value.categories === undefined
            ? []
            : parseBoundedArray(value.categories, 50, parsePublicCategory)
    if (categoryIds === null || categories === null) {
        return null
    }

    return {
        id: value.id,
        userId: value.userId,
        userEmail: value.userEmail,
        title: value.title,
        isDefault: value.isDefault,
        enabled: value.enabled,
        categoryIds,
        categories,
        createdAt: value.createdAt,
        updatedAt: value.updatedAt,
    }
}

/** One page of the article feed admin list with the server-side total (#1233). */
export function parseArticleFeedAdminPage(
    value: unknown,
): DirectoryListPage<ArticleFeedAdminView> | null {
    if (!isRecord(value) || !isValidHttpStatus(value.statusCode)) {
        return null
    }
    const content = parseBoundedArray(value.data, 200, parseArticleFeedAdminView)
    const meta = parseFeedPagingMeta(value.metadata)
    if (content === null || meta === null) {
        return null
    }
    return {content, ...meta}
}

export function parseArticleFeedAdminEnvelope(
    value: unknown,
): ApiEnvelope<ArticleFeedAdminView> | null {
    return parseEnvelope(value, parseArticleFeedAdminView)
}

// ---------------------------------------------------------------------------
// Subscribers
// ---------------------------------------------------------------------------

function parseTenantSubscriberSubscription(
    value: unknown,
): TenantSubscriberSubscription | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isPositiveSafeInteger(value.productId) ||
        !isBoundedString(value.productSlug, 128) ||
        !isBoundedString(value.productTitle, 255) ||
        !isBoundedString(value.status, 64) ||
        !isBoundedString(value.source, 64) ||
        !isNullableString(value.startedAt, 64) ||
        !isNullableString(value.endsAt, 64) ||
        !isNullableString(value.externalSubscriptionId, 64)
    ) {
        return null
    }

    return {
        id: value.id,
        productId: value.productId,
        productSlug: value.productSlug,
        productTitle: value.productTitle,
        status: value.status,
        source: value.source,
        startedAt: value.startedAt,
        endsAt: value.endsAt,
        externalSubscriptionId: value.externalSubscriptionId,
    }
}

/**
 * Parses a tenant subscriber response.
 *
 * @param value - The value to validate and convert into a tenant subscriber
 * @returns A parsed tenant subscriber, or `null` for an invalid value
 */
function parseTenantSubscriber(value: unknown): TenantSubscriber | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.userId) ||
        !isBoundedString(value.email, 254) ||
        !isNullableString(value.name, 255) ||
        !isBoundedString(value.status, 64)
    ) {
        return null
    }

    const subscriptions = parseBoundedArray(
        value.subscriptions,
        100,
        parseTenantSubscriberSubscription,
    )
    if (subscriptions === null) {
        return null
    }

    return {
        userId: value.userId,
        email: value.email,
        name: value.name,
        status: value.status,
        subscriptions,
    }
}

export function parseSubscriberListEnvelope(
    value: unknown,
): ApiEnvelope<TenantSubscriber[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 5000, parseTenantSubscriber),
    )
}

/**
 * Parses a paged subscriber directory response (#561).
 * Bound is 100 to match the API's max page size.
 */
function parseSubscriberAccessMatchedRule(
    value: unknown,
): SubscriberAccessMatchedRule | null {
    if (
        !isRecord(value) ||
        !isNullableSafeInteger(value.ruleId) ||
        !isPositiveSafeInteger(value.productId) ||
        !isBoundedString(value.productSlug, 128) ||
        !isBoundedString(value.productTitle, 255) ||
        !isBoundedString(value.scopeType, 32) ||
        !isNullableSafeInteger(value.scopeId)
    ) {
        return null
    }
    return {
        ruleId: value.ruleId,
        productId: value.productId,
        productSlug: value.productSlug,
        productTitle: value.productTitle,
        scopeType: value.scopeType,
        scopeId: value.scopeId,
    }
}

function parseSubscriberAccessSubject(value: unknown): SubscriberAccessSubject | null {
    if (
        !isRecord(value) ||
        typeof value.free !== 'boolean' ||
        !isSafeInteger(value.requiredLevelSortOrder) ||
        !isNullableSafeInteger(value.maxFormatRequiredLevel) ||
        !isNullableSafeInteger(value.seriesId)
    ) {
        return null
    }
    const formatIds = parseBoundedArray(value.formatIds, 200, (id) =>
        isPositiveSafeInteger(id) ? id : null,
    )
    const categoryIds = parseBoundedArray(value.categoryIds, 200, (id) =>
        isPositiveSafeInteger(id) ? id : null,
    )
    if (formatIds === null || categoryIds === null) {
        return null
    }
    return {
        free: value.free,
        requiredLevelSortOrder: value.requiredLevelSortOrder,
        maxFormatRequiredLevel: value.maxFormatRequiredLevel,
        seriesId: value.seriesId,
        formatIds,
        categoryIds,
    }
}

function parseSubscriberAccessCheck(value: unknown): SubscriberAccessCheck | null {
    if (
        !isRecord(value) ||
        (value.kind !== 'EPISODE' && value.kind !== 'ARTICLE') ||
        !isPositiveSafeInteger(value.id) ||
        !isNullableString(value.title, 512) ||
        !isNullableString(value.slug, 128) ||
        typeof value.allowed !== 'boolean' ||
        !isBoundedString(value.reason, 64)
    ) {
        return null
    }
    let subject: SubscriberAccessSubject | null = null
    if (value.subject !== null && value.subject !== undefined) {
        subject = parseSubscriberAccessSubject(value.subject)
        if (subject === null) {
            return null
        }
    }
    const matchedRules = parseBoundedArray(
        value.matchedRules,
        100,
        parseSubscriberAccessMatchedRule,
    )
    if (matchedRules === null) {
        return null
    }
    return {
        kind: value.kind,
        id: value.id,
        title: value.title,
        slug: value.slug,
        allowed: value.allowed,
        reason: value.reason,
        subject,
        matchedRules,
    }
}

function parseSubscriberAccess(value: unknown): SubscriberAccess | null {
    if (!isRecord(value) || !isPositiveSafeInteger(value.userId)) {
        return null
    }
    if (!isNullableSafeInteger(value.maxLevelSortOrder)) {
        return null
    }
    const activeLevels = parseBoundedArray(value.activeLevels, 100, parseLevelSummary)
    if (activeLevels === null) {
        return null
    }
    const activePackages = parseBoundedArray(value.activePackages, 100, (pkg) => {
        if (
            !isRecord(pkg) ||
            !isPositiveSafeInteger(pkg.id) ||
            !isBoundedString(pkg.slug, 128) ||
            !isBoundedString(pkg.title, 255)
        ) {
            return null
        }
        return {
            id: pkg.id,
            slug: pkg.slug,
            title: pkg.title,
        }
    })
    if (activePackages === null) {
        return null
    }
    let check: SubscriberAccessCheck | null = null
    if (value.check !== null && value.check !== undefined) {
        check = parseSubscriberAccessCheck(value.check)
        if (check === null) {
            return null
        }
    }
    return {
        userId: value.userId,
        activeLevels,
        maxLevelSortOrder: value.maxLevelSortOrder,
        activePackages,
        check,
    }
}

export function parseSubscriberAccessEnvelope(
    value: unknown,
): ApiEnvelope<SubscriberAccess> | null {
    return parseEnvelope(value, parseSubscriberAccess)
}

export function parseSubscriberDirectoryPage(
    value: unknown,
): DirectoryListPage<TenantSubscriber> | null {
    if (!isRecord(value) || !isValidHttpStatus(value.statusCode)) {
        return null
    }
    const content = parseBoundedArray(value.data, 100, parseTenantSubscriber)
    const meta = parseDirectoryPagingMeta(value.metadata)
    if (content === null || meta === null) {
        return null
    }
    return {content, ...meta}
}

// ---------------------------------------------------------------------------
// Content email templates
// ---------------------------------------------------------------------------

function parseContentEmailTemplateType(
    value: unknown,
): ContentEmailTemplateType | null {
    return value === 'EPISODE' || value === 'ARTICLE' ? value : null
}

function parseContentEmailTemplate(value: unknown): ContentEmailTemplate | null {
    if (!isRecord(value)) {
        return null
    }

    const contentType = parseContentEmailTemplateType(value.contentType)
    if (
        contentType === null ||
        !isBoundedString(value.subjectTemplate, 512) ||
        !isBoundedString(value.bodyHtml, 65_535) ||
        !isNullableString(value.updatedAt, 64)
    ) {
        return null
    }

    return {
        contentType,
        subjectTemplate: value.subjectTemplate,
        bodyHtml: value.bodyHtml,
        updatedAt: value.updatedAt,
    }
}

export function parseContentEmailTemplateEnvelope(
    value: unknown,
): ApiEnvelope<ContentEmailTemplate | null> | null {
    if (!isRecord(value) || !isValidHttpStatus(value.statusCode)) {
        return null
    }

    let data: ContentEmailTemplate | null
    if (value.data === null) {
        data = null
    } else {
        data = parseContentEmailTemplate(value.data)
        if (data === null) {
            return null
        }
    }

    return {
        statusCode: value.statusCode,
        statusMessage: isBoundedString(value.statusMessage) ? value.statusMessage : '',
        data,
        errors: [],
        metadata: {},
    }
}

// ---------------------------------------------------------------------------
// Stripe / billing dashboard
// ---------------------------------------------------------------------------

function parseStripeStatus(value: unknown): StripeStatus | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.status, 64) ||
        typeof value.moduleEnabled !== 'boolean' ||
        !isBoundedString(value.message, 512) ||
        typeof value.chargesEnabled !== 'boolean' ||
        typeof value.payoutsEnabled !== 'boolean' ||
        typeof value.detailsSubmitted !== 'boolean'
    ) {
        return null
    }

    return {
        status: value.status,
        moduleEnabled: value.moduleEnabled,
        message: value.message,
        chargesEnabled: value.chargesEnabled,
        payoutsEnabled: value.payoutsEnabled,
        detailsSubmitted: value.detailsSubmitted,
    }
}

function parseBillingStats(value: unknown): BillingStats | null {
    if (
        !isRecord(value) ||
        !isNonNegativeSafeInteger(value.activeSubscriptions) ||
        !isNonNegativeSafeInteger(value.activePaidSubscriptions) ||
        !isNonNegativeSafeInteger(value.activeGrantSubscriptions) ||
        !isNonNegativeSafeInteger(value.uniqueActiveMembers) ||
        !isNonNegativeSafeInteger(value.newThisMonth) ||
        !isNonNegativeSafeInteger(value.canceledThisMonth) ||
        !isNonNegativeSafeInteger(value.pastDueSubscriptions) ||
        !isNonNegativeSafeInteger(value.incompleteSubscriptions) ||
        !isNonNegativeSafeInteger(value.totalMemberships) ||
        !Array.isArray(value.monthlyTotals) ||
        value.monthlyTotals.some(
            (entry) =>
                !isRecord(entry) ||
                !isBoundedString(entry.currency, 3) ||
                !isNonNegativeSafeInteger(entry.amountCents),
        )
    ) {
        return null
    }
    return {
        activeSubscriptions: value.activeSubscriptions,
        activePaidSubscriptions: value.activePaidSubscriptions,
        activeGrantSubscriptions: value.activeGrantSubscriptions,
        uniqueActiveMembers: value.uniqueActiveMembers,
        newThisMonth: value.newThisMonth,
        canceledThisMonth: value.canceledThisMonth,
        pastDueSubscriptions: value.pastDueSubscriptions,
        incompleteSubscriptions: value.incompleteSubscriptions,
        totalMemberships: value.totalMemberships,
        monthlyTotals: value.monthlyTotals.map((entry) => ({
            currency: entry.currency,
            amountCents: entry.amountCents,
        })),
    }
}

function parseBillingMembership(value: unknown): BillingMembership | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isPositiveSafeInteger(value.userId) ||
        !isBoundedString(value.email, 320) ||
        !isPositiveSafeInteger(value.productId) ||
        !isBoundedString(value.productSlug, 128) ||
        !isBoundedString(value.productTitle) ||
        !isBoundedString(value.status, 32) ||
        !isBoundedString(value.source, 32) ||
        !isNullableString(value.startedAt, 64) ||
        !isNullableString(value.endsAt, 64) ||
        !isNullableString(value.externalSubscriptionId, 64)
    ) {
        return null
    }
    return {
        id: value.id,
        userId: value.userId,
        email: value.email,
        productId: value.productId,
        productSlug: value.productSlug,
        productTitle: value.productTitle,
        status: value.status,
        source: value.source,
        startedAt: value.startedAt,
        endsAt: value.endsAt,
        externalSubscriptionId: value.externalSubscriptionId,
    }
}

function parseBillingDashboard(value: unknown): BillingDashboard | null {
    if (!isRecord(value)) {
        return null
    }
    const stripe = parseStripeStatus(value.stripe)
    const stats = parseBillingStats(value.stats)
    if (
        stripe === null ||
        stats === null ||
        !Array.isArray(value.memberships) ||
        value.memberships.length > 100
    ) {
        return null
    }
    const memberships = parseBoundedArray(value.memberships, 100, parseBillingMembership)
    if (memberships === null) {
        return null
    }
    return {stripe, stats, memberships}
}

export function parseBillingDashboardEnvelope(
    value: unknown,
): ApiEnvelope<BillingDashboard> | null {
    return parseEnvelope(value, parseBillingDashboard)
}

export function parseStripeStatusEnvelope(
    value: unknown,
): ApiEnvelope<StripeStatus> | null {
    return parseEnvelope(value, parseStripeStatus)
}

// ---------------------------------------------------------------------------
// Digital publications
// ---------------------------------------------------------------------------

function isDigitalPublicationStatus(
    value: unknown,
): value is DigitalPublicationStatus {
    return value === 'DRAFT' || value === 'PUBLISHED' || value === 'ARCHIVED'
}

export function parseDigitalPublication(value: unknown): DigitalPublication | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.slug, 64) ||
        !isBoundedString(value.title, 255) ||
        !isPositiveSafeInteger(value.assetId) ||
        !parseAccessPolicy(value.accessPolicy) ||
        !isDigitalPublicationStatus(value.status) ||
        !isBoundedString(value.createdAt, 64) ||
        !isBoundedString(value.updatedAt, 64)
    ) {
        return null
    }

    const requiredLevelSortOrder =
        value.requiredLevelSortOrder === null ||
        value.requiredLevelSortOrder === undefined
            ? null
            : isSafeInteger(value.requiredLevelSortOrder) &&
                value.requiredLevelSortOrder >= 0
              ? value.requiredLevelSortOrder
              : null
    if (
        value.requiredLevelSortOrder !== null &&
        value.requiredLevelSortOrder !== undefined &&
        requiredLevelSortOrder === null
    ) {
        return null
    }

    const sizeBytes =
        value.sizeBytes === null || value.sizeBytes === undefined
            ? null
            : isNonNegativeSafeInteger(value.sizeBytes)
              ? value.sizeBytes
              : null
    if (
        value.sizeBytes !== null &&
        value.sizeBytes !== undefined &&
        sizeBytes === null
    ) {
        return null
    }

    return {
        id: value.id,
        slug: value.slug,
        title: value.title,
        description: isNullableString(value.description, 10_000)
            ? value.description
            : null,
        assetId: value.assetId,
        originalFilename: isNullableString(value.originalFilename, 512)
            ? value.originalFilename
            : null,
        mimeType: isNullableString(value.mimeType, 255) ? value.mimeType : null,
        sizeBytes,
        accessPolicy: value.accessPolicy,
        requiredLevelSortOrder,
        status: value.status,
        publishedAt: isNullableString(value.publishedAt, 64)
            ? value.publishedAt
            : null,
        createdBy: parseNullableUserId(value.createdBy),
        createdAt: value.createdAt,
        updatedAt: value.updatedAt,
        availableActions: parsePublicationActions(value.availableActions),
    }
}

export function parseDigitalPublicationEnvelope(
    value: unknown,
): ApiEnvelope<DigitalPublication> | null {
    return parseEnvelope(value, parseDigitalPublication)
}

export function parseDigitalPublicationListEnvelope(
    value: unknown,
): ApiEnvelope<DigitalPublication[]> | null {
    return parseEnvelope(value, (data) =>
        parseBoundedArray(data, 500, parseDigitalPublication),
    )
}

// ---------------------------------------------------------------------------
// Media storage summary
// ---------------------------------------------------------------------------

function isKnownAssetType(value: unknown): value is AssetType {
    return typeof value === 'string' && (ASSET_TYPES as readonly string[]).includes(value)
}

function isKnownAssetStatus(value: unknown): value is AssetStatus {
    return (
        typeof value === 'string' &&
        (ASSET_STATUSES as readonly string[]).includes(value)
    )
}

function parseMediaStorageBucket(value: unknown): MediaStorageBucket | null {
    if (
        !isRecord(value) ||
        !isKnownAssetType(value.assetType) ||
        !isKnownAssetStatus(value.status) ||
        !isNonNegativeSafeInteger(value.assetCount) ||
        !isNonNegativeSafeInteger(value.totalBytes)
    ) {
        return null
    }

    return {
        assetType: value.assetType,
        status: value.status,
        assetCount: value.assetCount,
        totalBytes: value.totalBytes,
    }
}

export function parseMediaStorageSummary(
    value: unknown,
): MediaStorageSummary | null {
    if (
        !isRecord(value) ||
        !isNonNegativeSafeInteger(value.totalAssets) ||
        !isNonNegativeSafeInteger(value.totalBytes)
    ) {
        return null
    }

    const buckets = parseBoundedArray(value.buckets, 100, parseMediaStorageBucket)
    if (buckets === null) {
        return null
    }

    return {
        totalAssets: value.totalAssets,
        totalBytes: value.totalBytes,
        buckets,
    }
}

export function parseMediaStorageSummaryEnvelope(
    value: unknown,
): ApiEnvelope<MediaStorageSummary> | null {
    return parseEnvelope(value, parseMediaStorageSummary)
}

// ---------------------------------------------------------------------------
// Tenant integrations
// ---------------------------------------------------------------------------

export function parseEspConnection(value: unknown): EspConnection | null {
    if (
        !isRecord(value) ||
        !isBoundedString(value.provider, 64) ||
        !isBoundedString(value.domain, 255) ||
        !isBoundedString(value.fromEmail, 320) ||
        !isBoundedString(value.region, 8) ||
        !isBoundedString(value.status, 64) ||
        typeof value.apiKeyConfigured !== 'boolean'
    ) {
        return null
    }

    return {
        provider: value.provider,
        domain: value.domain,
        fromEmail: value.fromEmail,
        fromName: isNullableString(value.fromName, 255) ? value.fromName : null,
        region: value.region,
        status: value.status,
        connectedAt: isNullableString(value.connectedAt, 64)
            ? value.connectedAt
            : null,
        apiKeyConfigured: value.apiKeyConfigured,
    }
}

export function parseEspConnectionEnvelope(
    value: unknown,
): ApiEnvelope<EspConnection | null> | null {
    if (!isRecord(value) || !isValidHttpStatus(value.statusCode)) {
        return null
    }

    if (value.data === null) {
        return {
            statusCode: value.statusCode,
            statusMessage: isBoundedString(value.statusMessage)
                ? value.statusMessage
                : '',
            data: null,
            errors: [],
            metadata: {},
        }
    }

    const connection = parseEspConnection(value.data)
    if (connection === null) {
        return null
    }

    return {
        statusCode: value.statusCode,
        statusMessage: isBoundedString(value.statusMessage)
            ? value.statusMessage
            : '',
        data: connection,
        errors: [],
        metadata: {},
    }
}

function parseEmailNotifyIntegrationStatus(
    value: unknown,
): IntegrationsStatus['emailNotify'] | null {
    if (
        !isRecord(value) ||
        typeof value.moduleEnabled !== 'boolean' ||
        typeof value.platformSenderReady !== 'boolean' ||
        !isNonNegativeSafeInteger(value.customTemplateCount)
    ) {
        return null
    }

    let mailgun: EspConnection | null = null
    if (value.mailgun !== null && value.mailgun !== undefined) {
        mailgun = parseEspConnection(value.mailgun)
        if (mailgun === null) {
            return null
        }
    }

    return {
        moduleEnabled: value.moduleEnabled,
        platformSenderReady: value.platformSenderReady,
        platformProvider: isNullableString(value.platformProvider, 64)
            ? value.platformProvider
            : null,
        customTemplateCount: value.customTemplateCount,
        mailgun,
    }
}

function parseAnalyticsIntegrationStatus(
    value: unknown,
): IntegrationsStatus['analytics'] | null {
    if (!isRecord(value) || typeof value.moduleEnabled !== 'boolean') {
        return null
    }
    return {moduleEnabled: value.moduleEnabled}
}

export function parseIntegrationsStatus(value: unknown): IntegrationsStatus | null {
    if (!isRecord(value)) {
        return null
    }

    const emailNotify = parseEmailNotifyIntegrationStatus(value.emailNotify)
    const analytics = parseAnalyticsIntegrationStatus(value.analytics)
    const stripe = parseStripeStatus(value.stripe)
    if (emailNotify === null || analytics === null || stripe === null) {
        return null
    }

    return {emailNotify, analytics, stripe}
}

export function parseIntegrationsStatusEnvelope(
    value: unknown,
): ApiEnvelope<IntegrationsStatus> | null {
    return parseEnvelope(value, parseIntegrationsStatus)
}

export function parseMailgunTestSendResult(
    value: unknown,
): MailgunTestSendResult | null {
    if (
        !isRecord(value) ||
        !isNonNegativeSafeInteger(value.queuedCount) ||
        !isNonNegativeSafeInteger(value.failedCount) ||
        !Array.isArray(value.results)
    ) {
        return null
    }

    const results: MailgunTestSendResult['results'] = []
    for (const item of value.results) {
        if (
            !isRecord(item) ||
            !isBoundedString(item.email, 320) ||
            !isBoundedString(item.status, 32)
        ) {
            return null
        }
        results.push({
            email: item.email,
            status: item.status,
            error: isNullableString(item.error, 500) ? item.error : null,
        })
    }

    return {
        queuedCount: value.queuedCount,
        failedCount: value.failedCount,
        results,
    }
}

export function parseMailgunTestSendResultEnvelope(
    value: unknown,
): ApiEnvelope<MailgunTestSendResult> | null {
    return parseEnvelope(value, parseMailgunTestSendResult)
}

function parseStudioOverviewCounts(value: unknown): StudioOverviewCounts | null {
    if (
        !isRecord(value) ||
        !isNonNegativeSafeInteger(value.total) ||
        !isNonNegativeSafeInteger(value.draft) ||
        !isNonNegativeSafeInteger(value.scheduled) ||
        !isNonNegativeSafeInteger(value.published)
    ) {
        return null
    }
    return {
        total: value.total,
        draft: value.draft,
        scheduled: value.scheduled,
        published: value.published,
    }
}

function parseStudioOverviewItem(value: unknown): StudioOverviewItem | null {
    if (
        !isRecord(value) ||
        !isPositiveSafeInteger(value.id) ||
        !isBoundedString(value.title, 512) ||
        !isPublicationStatus(value.status) ||
        !isNullableString(value.publishedAt, 64)
    ) {
        return null
    }
    const accessPolicy = value.accessPolicy === undefined ? null : value.accessPolicy
    if (accessPolicy !== null && !parseAccessPolicy(accessPolicy)) {
        return null
    }
    return {
        id: value.id,
        title: value.title,
        status: value.status,
        accessPolicy,
        publishedAt: value.publishedAt,
    }
}

export function parseStudioOverviewEnvelope(
    value: unknown,
): ApiEnvelope<StudioOverview> | null {
    return parseEnvelope(value, (data) => {
        if (!isRecord(data)) {
            return null
        }
        const articles = parseStudioOverviewCounts(data.articles)
        const episodes = parseStudioOverviewCounts(data.episodes)
        const series = parseStudioOverviewCounts(data.series)
        if (
            articles === null ||
            episodes === null ||
            series === null ||
            typeof data.hasPublishedContent !== 'boolean' ||
            !Array.isArray(data.articleQueue) ||
            !Array.isArray(data.episodeQueue) ||
            !Array.isArray(data.seriesQueue)
        ) {
            return null
        }
        const articleQueue = parseBoundedArray(data.articleQueue, 50, parseStudioOverviewItem)
        const episodeQueue = parseBoundedArray(data.episodeQueue, 50, parseStudioOverviewItem)
        const seriesQueue = parseBoundedArray(data.seriesQueue, 50, parseStudioOverviewItem)
        if (articleQueue === null || episodeQueue === null || seriesQueue === null) {
            return null
        }
        return {
            articles,
            episodes,
            series,
            hasPublishedContent: data.hasPublishedContent,
            articleQueue,
            episodeQueue,
            seriesQueue,
        }
    })
}

export interface DisplayLabels {
    subscriptionSources: Record<'stripe' | 'manual' | 'accessCode', string>
    subscriptionStatuses: Record<'active' | 'pastDue' | 'incomplete' | 'canceled' | 'expired', string>
    offeringTypes: Record<'level' | 'package', string>
    productScopes: Record<'allPodcasts' | 'podcastSeries' | 'format' | 'category' | 'digitalAsset', string>
    assetTypes: Record<'audio' | 'image' | 'video' | 'document', string>
    mediaStatuses: Record<'pending' | 'ready' | 'pendingDelete' | 'archived', string>
    visibilities: Record<'public' | 'private', string>
}

export const DEFAULT_DISPLAY_LABELS: DisplayLabels = {
    subscriptionSources: {stripe: 'Stripe', manual: 'Freischaltung', accessCode: 'Zugangscode'},
    subscriptionStatuses: {
        active: 'Aktiv',
        pastDue: 'Zahlungsrückstand',
        incomplete: 'Unvollständig',
        canceled: 'Gekündigt',
        expired: 'Abgelaufen',
    },
    offeringTypes: {level: 'Stufe', package: 'Paket'},
    productScopes: {
        allPodcasts: 'Alle Podcasts',
        podcastSeries: 'Sendung',
        format: 'Format',
        category: 'Kategorie',
        digitalAsset: 'Bonusdatei',
    },
    assetTypes: {audio: 'Audio', image: 'Bild', video: 'Video', document: 'Dokument'},
    mediaStatuses: {
        pending: 'Ausstehend',
        ready: 'Bereit',
        pendingDelete: 'Wird gelöscht',
        archived: 'Archiviert',
    },
    visibilities: {public: 'Öffentlich', private: 'Privat'},
}

export function subscriptionSourceLabel(
    source: string,
    labels: DisplayLabels = DEFAULT_DISPLAY_LABELS,
): string {
    if (source === 'STRIPE') {
        return labels.subscriptionSources.stripe
    }
    if (source === 'MANUAL' || source === 'SEED') {
        return labels.subscriptionSources.manual
    }
    if (source === 'ACCESS_CODE') {
        return labels.subscriptionSources.accessCode
    }
    return source
}

export function subscriptionStatusLabel(
    status: string,
    labels: DisplayLabels = DEFAULT_DISPLAY_LABELS,
): string {
    switch (status) {
        case 'ACTIVE':
            return labels.subscriptionStatuses.active
        case 'PAST_DUE':
            return labels.subscriptionStatuses.pastDue
        case 'INCOMPLETE':
            return labels.subscriptionStatuses.incomplete
        case 'CANCELED':
            return labels.subscriptionStatuses.canceled
        case 'EXPIRED':
            return labels.subscriptionStatuses.expired
        default:
            return status
    }
}

export function offeringTypeLabel(
    offeringType: string | null | undefined,
    labels: DisplayLabels = DEFAULT_DISPLAY_LABELS,
): string {
    switch (offeringType) {
        case 'LEVEL':
            return labels.offeringTypes.level
        case 'PACKAGE':
            return labels.offeringTypes.package
        default:
            return offeringType ?? '—'
    }
}

export function productScopeLabel(
    scopeType: string,
    labels: DisplayLabels = DEFAULT_DISPLAY_LABELS,
): string {
    switch (scopeType) {
        case 'ALL_PODCASTS':
            return labels.productScopes.allPodcasts
        case 'PODCAST_SERIES':
            return labels.productScopes.podcastSeries
        case 'FORMAT':
            return labels.productScopes.format
        case 'CATEGORY':
            return labels.productScopes.category
        case 'DIGITAL_ASSET':
            return labels.productScopes.digitalAsset
        default:
            return scopeType
    }
}

export function assetTypeLabel(
    assetType: string,
    labels: DisplayLabels = DEFAULT_DISPLAY_LABELS,
): string {
    switch (assetType) {
        case 'AUDIO':
            return labels.assetTypes.audio
        case 'IMAGE':
            return labels.assetTypes.image
        case 'VIDEO':
            return labels.assetTypes.video
        case 'DOCUMENT':
            return labels.assetTypes.document
        default:
            return assetType
    }
}

export function mediaStatusLabel(
    status: string,
    labels: DisplayLabels = DEFAULT_DISPLAY_LABELS,
): string {
    switch (status) {
        case 'PENDING':
            return labels.mediaStatuses.pending
        case 'READY':
            return labels.mediaStatuses.ready
        case 'PENDING_DELETE':
            return labels.mediaStatuses.pendingDelete
        case 'ARCHIVED':
            return labels.mediaStatuses.archived
        default:
            return status
    }
}

export function visibilityLabel(
    visibility: string | null | undefined,
    labels: DisplayLabels = DEFAULT_DISPLAY_LABELS,
): string {
    switch (visibility) {
        case 'PUBLIC':
            return labels.visibilities.public
        case 'PRIVATE':
            return labels.visibilities.private
        default:
            return visibility ?? '—'
    }
}

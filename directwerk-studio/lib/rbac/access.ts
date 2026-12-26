'use client'

import type {
    EffectiveRights,
    PermissionRestriction,
    RbacEffectiveAccess,
    RbacEntityType,
    RbacOperation,
    RbacRestrictionScope,
} from '@directwerk/api/types'

import {t} from '@/lib/i18n/dictionary'
import {
    RBAC_ENTITY_TYPES,
    RBAC_OWN_ONLY_OPERATIONS,
    RBAC_RESTRICTABLE_OPERATIONS,
} from '@directwerk/api/types'

export interface RbacLabelMessages {
    entities: Record<
        'episode' | 'article' | 'series' | 'mediaAsset' | 'mediaFolder',
        string
    >
    operations: Record<
        | 'create'
        | 'read'
        | 'update'
        | 'delete'
        | 'publish'
        | 'schedule'
        | 'unpublish'
        | 'archive'
        | 'unarchive'
        | 'move',
        string
    >
    access: Record<'full' | 'ownOnly' | 'denied', string>
}

export const DEFAULT_RBAC_LABELS: RbacLabelMessages = {
    entities: {
        episode: 'Folgen',
        article: 'Beiträge',
        series: 'Sendungen',
        mediaAsset: 'Medien',
        mediaFolder: 'Ordner',
    },
    operations: {
        create: 'Anlegen',
        read: 'Lesen',
        update: 'Bearbeiten',
        delete: 'Löschen',
        publish: 'Veröffentlichen',
        schedule: 'Planen',
        unpublish: 'Zurückziehen',
        archive: 'Archivieren',
        unarchive: 'Wiederherstellen',
        move: 'Verschieben',
    },
    access: {full: 'Vollzugriff', ownOnly: 'Nur eigene', denied: 'Kein Zugriff'},
}

const ENTITY_LABEL_KEYS: Record<RbacEntityType, keyof RbacLabelMessages['entities']> = {
    EPISODE: 'episode',
    ARTICLE: 'article',
    SERIES: 'series',
    MEDIA_ASSET: 'mediaAsset',
    MEDIA_FOLDER: 'mediaFolder',
}

const OPERATION_LABEL_KEYS: Record<RbacOperation, keyof RbacLabelMessages['operations']> = {
    CREATE: 'create',
    READ: 'read',
    UPDATE: 'update',
    DELETE: 'delete',
    PUBLISH: 'publish',
    SCHEDULE: 'schedule',
    UNPUBLISH: 'unpublish',
    ARCHIVE: 'archive',
    UNARCHIVE: 'unarchive',
    MOVE: 'move',
}

const ACCESS_LABEL_KEYS: Record<RbacEffectiveAccess, keyof RbacLabelMessages['access']> = {
    FULL: 'full',
    OWN_ONLY: 'ownOnly',
    DENIED: 'denied',
}

export function rbacEntityLabel(
    entity: RbacEntityType,
    labels: RbacLabelMessages = DEFAULT_RBAC_LABELS,
): string {
    return labels.entities[ENTITY_LABEL_KEYS[entity]]
}

export function rbacOperationLabel(
    operation: RbacOperation,
    labels: RbacLabelMessages = DEFAULT_RBAC_LABELS,
): string {
    return labels.operations[OPERATION_LABEL_KEYS[operation]]
}

export function rbacAccessLabel(
    access: RbacEffectiveAccess,
    labels: RbacLabelMessages = DEFAULT_RBAC_LABELS,
): string {
    return labels.access[ACCESS_LABEL_KEYS[access]]
}

/**
 * Maps RBAC API failures to localized UI messages. The API is English-first for
 * integrators, so known failure modes are recognized by their stable message
 * fragments; unknown errors surface verbatim.
 */
export function rbacErrorMessage(
    error: unknown,
    messages: {
        aktionEigeneInhalteBeschraenkt: string
        aktionKontoEingeschraenktWendeDichTenant: string
        aktionFehlgeschlagen?: string
    } = {
        aktionEigeneInhalteBeschraenkt: 'Diese Aktion ist auf eigene Inhalte beschränkt.',
        aktionKontoEingeschraenktWendeDichTenant:
            'Diese Aktion wurde für dein Konto eingeschränkt. Wende dich an einen Tenant-Admin.',
    },
): string {
    const message =
        error instanceof Error ? error.message : (messages.aktionFehlgeschlagen ?? 'Aktion fehlgeschlagen.')
    if (
        message.includes('restricted to the content creator') ||
        message.includes('NOT_CONTENT_OWNER')
    ) {
        return messages.aktionEigeneInhalteBeschraenkt
    }
    if (
        message.includes('was restricted for your account') ||
        message.includes('OPERATION_DENIED_BY_POLICY')
    ) {
        return messages.aktionKontoEingeschraenktWendeDichTenant
    }
    return message
}

/**
 * Tri-state access of one (entity, operation) pair from restriction rows.
 * Used by the team rights editor; the API validates authoritatively.
 */
export function restrictionAccess(
    restrictions: PermissionRestriction[],
    entity: RbacEntityType,
    operation: RbacOperation,
): RbacEffectiveAccess {
    let ownOnly = false
    for (const restriction of restrictions) {
        if (restriction.entityType !== entity || restriction.operation !== operation) {
            continue
        }
        if (restriction.scope === 'DENY') {
            return 'DENIED'
        }
        ownOnly = true
    }
    return ownOnly ? 'OWN_ONLY' : 'FULL'
}

/**
 * Builds the PUT payload from tri-state UI selections. Selections equal to the
 * baseline (FULL, or invalid combinations like OWN_ONLY on CREATE) produce no rows.
 */
export function restrictionsFromAccess(
    selections: Partial<Record<RbacEntityType, Partial<Record<RbacOperation, RbacEffectiveAccess>>>>,
): PermissionRestriction[] {
    const restrictions: PermissionRestriction[] = []
    for (const entity of RBAC_ENTITY_TYPES) {
        for (const operation of RBAC_RESTRICTABLE_OPERATIONS) {
            const access = selections[entity]?.[operation] ?? 'FULL'
            if (access === 'FULL') {
                continue
            }
            if (access === 'OWN_ONLY' && !RBAC_OWN_ONLY_OPERATIONS.includes(operation)) {
                continue
            }
            const scope: RbacRestrictionScope = access === 'DENIED' ? 'DENY' : 'OTHERS_ONLY'
            restrictions.push({entityType: entity, operation, scope})
        }
    }
    return restrictions
}

export interface DeskAccess {
    canCreate: boolean
    createBlockedReason: string | null
    canEdit: boolean
    editBlockedReason: string | null
    canPublish: boolean
    publishBlockedReason: string | null
    canDelete: boolean
}

function effectiveAccessOf(
    effective: EffectiveRights['effective'] | null,
    entity: RbacEntityType,
    operation: RbacOperation,
): RbacEffectiveAccess {
    return effective?.[entity]?.[operation] ?? 'FULL'
}

/**
 * Localized templates and verbs for {@link deskAccess} (issue #565). The defaults are the
 * German copy, so callers that do not pass `messages` keep today's strings; the studio passes
 * its dictionary so an English session sees English reasons.
 */
export interface DeskAccessMessages {
    verbs: Record<'create' | 'edit' | 'publish' | 'delete', string>
    verbsInfinitive: Record<'create' | 'edit' | 'publish' | 'delete', string>
    /** `${verb} wurde für dein Konto eingeschränkt. …` */
    denied: string
    /** `${verb} ist auf eigene ${plural} beschränkt.` */
    ownOnly: string
    /** `Du kannst nur eigene ${plural} ${verbInfinitive}.` */
    foreignOnly: string
    /** Plural for the content kind; empty keeps the German default from `kind`. */
    plural?: string
}

export const DEFAULT_DESK_ACCESS_MESSAGES: DeskAccessMessages = {
    verbs: {create: 'Anlegen', edit: 'Bearbeiten', publish: 'Veröffentlichen', delete: 'Löschen'},
    verbsInfinitive: {create: 'anlegen', edit: 'bearbeiten', publish: 'veröffentlichen', delete: 'löschen'},
    denied: '${verb} wurde für dein Konto eingeschränkt. Wende dich an einen Tenant-Admin.',
    ownOnly: '${verb} ist auf eigene ${plural} beschränkt.',
    foreignOnly: 'Du kannst nur eigene ${plural} ${verbInfinitive}.',
}

/**
 * Computes desk permissions from the server-resolved rights matrix.
 *
 * UI adaptation is convenience-only — the backend enforces authoritatively per
 * row. Unknown state (rights failed to load, unknown owner, unknown user id)
 * resolves permissively except for own-only rights on unknown owners, which
 * mirror the backend's fail-closed NOT_CONTENT_OWNER.
 *
 * @param kind publication kind label for messages ("Folge" or "Beitrag").
 * @param messages localized templates and verbs; defaults to the German copy.
 */
export function deskAccess({
    effective,
    entity,
    ownerUserId,
    myUserId,
    kind,
    messages = DEFAULT_DESK_ACCESS_MESSAGES,
}: {
    effective: EffectiveRights['effective'] | null
    entity: RbacEntityType
    ownerUserId: number | null
    myUserId: number | null
    kind: string
    messages?: DeskAccessMessages
}): DeskAccess {
    const isOwn = myUserId === null || ownerUserId === null ? null : ownerUserId === myUserId
    const plural = messages.plural !== undefined && messages.plural.length > 0
        ? messages.plural
        : (kind === 'Folge' ? 'Folgen' : 'Beiträge')

    function check(
        operation: RbacOperation,
        verb: string,
        verbInfinitive: string,
    ): {allowed: boolean; reason: string | null} {
        const access = effectiveAccessOf(effective, entity, operation)
        if (access === 'FULL') {
            return {allowed: true, reason: null}
        }
        if (access === 'DENIED') {
            return {
                allowed: false,
                reason: t(messages.denied, {verb}),
            }
        }
        // OWN_ONLY: unknown user id resolves permissively (the backend decides
        // authoritatively); unknown/foreign owners stay blocked like the backend.
        if (myUserId === null || isOwn === true) {
            return {allowed: true, reason: null}
        }
        return {
            allowed: false,
            reason:
                ownerUserId === null
                    ? t(messages.ownOnly, {verb, plural})
                    : t(messages.foreignOnly, {plural, verbInfinitive}),
        }
    }

    const creation = check('CREATE', messages.verbs.create, messages.verbsInfinitive.create)
    const edit = check('UPDATE', messages.verbs.edit, messages.verbsInfinitive.edit)
    const publish = check('PUBLISH', messages.verbs.publish, messages.verbsInfinitive.publish)
    const deletion = check('DELETE', messages.verbs.delete, messages.verbsInfinitive.delete)

    return {
        canCreate: creation.allowed,
        createBlockedReason: creation.reason,
        canEdit: edit.allowed,
        editBlockedReason: edit.reason,
        canPublish: publish.allowed,
        publishBlockedReason: publish.reason,
        canDelete: deletion.allowed,
    }
}

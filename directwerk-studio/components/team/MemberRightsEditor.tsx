'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useEffect, useRef, useState} from 'react'

import {useDictionary} from '@/components/i18n/LocaleProvider'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'

import {
    RBAC_ENTITY_TYPES,
    RBAC_OWN_ONLY_OPERATIONS,
    RBAC_RESTRICTABLE_OPERATIONS,
    type PermissionRestriction,
    type RbacEffectiveAccess,
    type RbacEntityType,
    type RbacOperation,
    type TenantUser,
} from '@directwerk/api/types'
import {listUserRestrictions, replaceUserRestrictions} from '@/lib/api/tenantSettingsApi'

import {AUTH_REQUIRED} from '@directwerk/api/constants'
import {
    rbacAccessLabel,
    rbacEntityLabel,
    rbacErrorMessage,
    rbacOperationLabel,
    restrictionAccess,
    restrictionsFromAccess,
} from '@/lib/rbac/access'

type AccessMatrix = Partial<Record<RbacEntityType, Partial<Record<RbacOperation, RbacEffectiveAccess>>>>

function matrixFromRestrictions(restrictions: PermissionRestriction[]): AccessMatrix {
    const matrix: AccessMatrix = {}
    for (const entity of RBAC_ENTITY_TYPES) {
        for (const operation of RBAC_RESTRICTABLE_OPERATIONS) {
            const access = restrictionAccess(restrictions, entity, operation)
            if (access !== 'FULL') {
                matrix[entity] = {...matrix[entity], [operation]: access}
            }
        }
    }
    return matrix
}

/**
 * Per-editor rights editor for tenant admins (issue #148). Tri-state per
 * restrictable (entity, operation) pair; saving replaces all rows atomically.
 * Tenant admins always keep full rights — the editor is not offered for them.
 */
export default function MemberRightsEditor({
    user,
    onAuthRequired,
}: {
    user: TenantUser
    onAuthRequired: () => void
}): React.JSX.Element {
    const team = useDictionary().team
    const [matrix, setMatrix] = useState<AccessMatrix>({})
    const [isLoading, setIsLoading] = useState(true)
    const [loaded, setLoaded] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)
    const [reloadToken, setReloadToken] = useState(0)

    const isEditor = user.roles.includes('EDITOR') && !user.roles.includes('TENANT_ADMIN')

    // TeamClient passes a fresh inline callback each render; keeping it in a ref stops every
    // parent state change (each search keystroke) from re-fetching and resetting unsaved edits
    // (#1064).
    const onAuthRequiredRef = useRef(onAuthRequired)
    useEffect(() => {
        onAuthRequiredRef.current = onAuthRequired
    }, [onAuthRequired])
    useEffect(() => {
        if (!isEditor) {
            setIsLoading(false)
            return
        }
        let active = true
        setIsLoading(true)
        setLoaded(false)
        setErrorMessage(null)
        listUserRestrictions( user.userId)
            .then((restrictions) => {
                if (active) {
                    setMatrix(matrixFromRestrictions(restrictions))
                    setLoaded(true)
                    setIsLoading(false)
                }
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (error instanceof Error && error.message === AUTH_REQUIRED) {
                    onAuthRequiredRef.current()
                    return
                }
                setErrorMessage(
                    error instanceof Error ? error.message : team.rechteKonntenGeladen,
                )
                setIsLoading(false)
            })
        return () => {
            active = false
        }
    }, [isEditor, reloadToken, user.userId])

    if (!isEditor) {
        return (
            <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="note">
                {user.roles.includes('TENANT_ADMIN')
                    ? team.tenantAdminsImmerVollzugriffEinschraenkungen
                    : team.einschraenkungenGeltenRedakteure}
            </p>
        )
    }

    if (isLoading) {
        return (
            <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">
                Rechte werden geladen…
            </p>
        )
    }

    function setAccess(entity: RbacEntityType, operation: RbacOperation, access: RbacEffectiveAccess): void {
        setMatrix((current) => ({...current, [entity]: {...current[entity], [operation]: access}}))
        setStatusMessage(null)
    }

    async function handleSave(): Promise<void> {
        setIsSaving(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            const saved = await replaceUserRestrictions(
                user.userId,
                restrictionsFromAccess(matrix),
            )
            setMatrix(matrixFromRestrictions(saved))
            setStatusMessage(team.zugriffsrechteGespeichert)
        } catch (error) {
            if (error instanceof Error && error.message === AUTH_REQUIRED) {
                onAuthRequired()
                return
            }
            setErrorMessage(rbacErrorMessage(error))
        } finally {
            setIsSaving(false)
        }
    }

    return (
        <div className={style({display: 'grid', gap: 12})}>
            <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                Lesen ist für Redakteure immer erlaubt. „Nur eigene“ beschränkt eine Aktion auf
                selbst erstellte Inhalte (ältere Inhalte ohne Autor zählen als fremd).
            </p>
            {RBAC_ENTITY_TYPES.map((entity) => (
                <details className={style({display: 'grid', gap: 8, borderRadius: 'lg', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', padding: 12})} key={entity} open={entity === 'EPISODE'}>
                    <summary className={style({cursor: 'pointer', fontSize: 'body-sm', fontWeight: 'medium'})}>
                        {rbacEntityLabel(entity)}
                    </summary>
                    <div className={style({display: 'grid', gap: 8, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)'}})}>
                        {RBAC_RESTRICTABLE_OPERATIONS.map((operation) => {
                            const supportsOwnOnly = RBAC_OWN_ONLY_OPERATIONS.includes(operation)
                            const value = matrix[entity]?.[operation] ?? 'FULL'
                            return (
                                <label className={style({display: 'grid', gap: 4, fontSize: 'body-sm'})} key={operation}>
                                    <span className={style({fontWeight: 'medium'})}>{rbacOperationLabel(operation)}</span>
                                    <select
                                        aria-label={`${rbacEntityLabel(entity)}: ${rbacOperationLabel(operation)}`}
                                        className="dw-select"
                                        disabled={isSaving}
                                        onChange={(event) =>
                                            setAccess(entity, operation, event.target.value as RbacEffectiveAccess)
                                        }
                                        value={value}
                                    >
                                        <option value="FULL">{rbacAccessLabel('FULL')}</option>
                                        {supportsOwnOnly ? (
                                            <option value="OWN_ONLY">{rbacAccessLabel('OWN_ONLY')}</option>
                                        ) : null}
                                        <option value="DENIED">{rbacAccessLabel('DENIED')}</option>
                                    </select>
                                </label>
                            )
                        })}
                    </div>
                </details>
            ))}
            {errorMessage !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
            ) : null}
            {statusMessage !== null ? (
                <Alert role="status">
                    <AlertDescription>{statusMessage}</AlertDescription>
                </Alert>
            ) : null}
            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                <Button disabled={isSaving || !loaded} onClick={() => void handleSave()} type="button">
                    {isSaving ? 'Speichert…' : team.rechteSpeichern}
                </Button>
                <Button
                    disabled={isSaving}
                    onClick={() => setReloadToken((value) => value + 1)}
                    type="button"
                    variant="outline"
                >
                    Zurücksetzen
                </Button>
            </div>
        </div>
    )
}

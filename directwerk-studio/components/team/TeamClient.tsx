'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Form from 'next/form'
import {useRouter} from 'next/navigation'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useLocalizedPath} from '@/components/i18n/useLocalizedPath'
import {t} from '@/lib/i18n/dictionary'
import {useActionState, useCallback, useEffect, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import type {EntityListViewItem} from '@directwerk/ui/components/entity-list-view'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import SelectControl from '@/components/studio/SelectControl'
import MemberRightsEditor from '@/components/team/MemberRightsEditor'
import {listAllTenantEditors} from '@/lib/api/listAllTenantEditors'
import {deactivateTenantUser, inviteTenantUser, listTenantUsers, reactivateTenantUser} from '@/lib/api/tenantSettingsApi'
import {useTwoStepConfirm} from '@/lib/hooks/useTwoStepConfirm'
import {
    TENANT_INVITABLE_ROLES,
    type TenantInvitableRole,
    type TenantUser,
} from '@directwerk/api/types'
import {useMe} from '@/lib/auth/MeProvider'

import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {isValidEmail} from '@directwerk/api/validation/input'

interface InviteState {
    error: string | null
    success: string | null
    inviteToken: string | null
}

const INITIAL_INVITE_STATE: InviteState = {
    error: null,
    success: null,
    inviteToken: null,
}

const PAGE_SIZE = 50

type TeamMessages = ReturnType<typeof useDictionary>['team']

function roleLabel(role: string, team: TeamMessages): string {
    switch (role) {
        case 'TENANT_ADMIN':
            return team.roleTenantAdmin
        case 'EDITOR':
            return team.roleEditor
        case 'SUBSCRIBER':
            return team.roleSubscriber
        case 'GUEST':
            return team.roleGuest
        default:
            return role
    }
}

function statusLabel(status: string, team: TeamMessages): string {
    switch (status) {
        case 'ACTIVE':
            return team.statusActive
        case 'INVITED':
            return team.statusInvited
        case 'DISABLED':
            return team.statusDisabled
        default:
            return status
    }
}

function roleDescription(role: string, team: TeamMessages): string {
    switch (role) {
        case 'TENANT_ADMIN':
            return team.vollerZugriffInklEinstellungenTeamZahlungen
        case 'EDITOR':
            return team.erstelltVeroeffentlichtInhalteKeineEinstellu
        case 'SUBSCRIBER':
            return team.liestBezahlteInhalteKeinStudioZugriff
        case 'GUEST':
            return team.eingeschraenkterZugriffLesen
        default:
            return ''
    }
}

export default function TeamClient(): React.JSX.Element {
    const dict = useDictionary()
    const team = dict.team
    const router = useRouter()
    const localize = useLocalizedPath()
    const authRedirect = useAuthRequired()
    const me = useMe()
    const [users, setUsers] = useState<TenantUser[]>([])
    const [totalMembers, setTotalMembers] = useState(0)
    const [page, setPage] = useState(0)
    const [pageSize, setPageSize] = useState(PAGE_SIZE)
    const [searchInput, setSearchInput] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [editors, setEditors] = useState<TenantUser[]>([])
    const [editorsReady, setEditorsReady] = useState(false)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [hasLoadedDirectory, setHasLoadedDirectory] = useState(false)
    const [isLoading, setIsLoading] = useState(true)
    const [actionError, setActionError] = useState<string | null>(null)
    const [busyUserId, setBusyUserId] = useState<number | null>(null)
    const [rightsUserId, setRightsUserId] = useState<number | null>(null)
    const [reloadToken, setReloadToken] = useState(0)
    const {pending: pendingDeactivateId, arm: armDeactivate, reset: resetDeactivate} =
        useTwoStepConfirm<number>()
    const {viewMode, setViewMode} = useListViewMode()

    useEffect(() => {
        const handle = window.setTimeout(() => {
            setSearchQuery(searchInput.trim())
            setPage(0)
        }, 300)
        return () => window.clearTimeout(handle)
    }, [searchInput])

    const reloadDirectory = useCallback(async (): Promise<void> => {
        const directory = await listTenantUsers({
            page,
            size: PAGE_SIZE,
            ...(searchQuery.length > 0 ? {q: searchQuery} : {}),
        })
        setUsers(directory.content)
        setTotalMembers(directory.totalElements)
        setPageSize(directory.size)
    }, [page, searchQuery])

    const reloadEditors = useCallback(async (): Promise<void> => {
        setEditors(await listAllTenantEditors())
    }, [])

    const reload = useCallback(async (): Promise<void> => {
        await Promise.all([reloadDirectory(), reloadEditors()])
    }, [reloadDirectory, reloadEditors])

    useEffect(() => {
        let active = true

        setLoadError(null)
        reloadDirectory()
            .then(() => {
                if (!active) {
                    return
                }
                setHasLoadedDirectory(true)
                setIsLoading(false)
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (authRedirect(error)) return
                setLoadError(
                    error instanceof Error
                        ? error.message
                        : team.teamKonnteGeladen,
                )
                setIsLoading(false)
            })

        return () => {
            active = false
        }
    }, [reloadDirectory, reloadToken, router])

    useEffect(() => {
        let active = true

        setEditorsReady(false)
        reloadEditors()
            .then(() => {
                if (!active) {
                    return
                }
                setEditorsReady(true)
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (authRedirect(error)) return
                setLoadError(
                    error instanceof Error
                        ? error.message
                        : team.teamKonnteGeladen,
                )
                setEditorsReady(true)
            })

        return () => {
            active = false
        }
    }, [reloadEditors, reloadToken])

    async function inviteAction(
        _previous: InviteState,
        formData: FormData,
    ): Promise<InviteState> {
        const email = String(formData.get('email') ?? '').trim().toLowerCase()
        const name = String(formData.get('name') ?? '').trim()
        const role = String(formData.get('role') ?? '').trim() as TenantInvitableRole

        if (!isValidEmail(email)) {
            return {...INITIAL_INVITE_STATE, error: team.gueltigeEMailEingeben}
        }
        if (!(TENANT_INVITABLE_ROLES as readonly string[]).includes(role)) {
            return {...INITIAL_INVITE_STATE, error: team.rolleWaehlen}
        }

        try {
            const response = await inviteTenantUser( {
                email,
                ...(name.length > 0 ? {name} : {}),
                role,
            })
            // The invitation is already sent; a failed list refresh only
            // means the table is stale, not that the invitation failed.
            try {
                await reload()
            } catch (error: unknown) {
                if (authRedirect(error)) return INITIAL_INVITE_STATE
            }
            return {
                error: null,
                success: t(team.einladungGesendet, {email: response.email, role: roleLabel(response.role, team)}),
                inviteToken: response.inviteToken,
            }
        } catch (error: unknown) {
            if (authRedirect(error)) return INITIAL_INVITE_STATE
            return {
                ...INITIAL_INVITE_STATE,
                error:
                    error instanceof Error
                        ? error.message
                        : team.einladungFehlgeschlagen,
            }
        }
    }

    const [inviteState, inviteFormAction, invitePending] = useActionState(
        inviteAction,
        INITIAL_INVITE_STATE,
    )

    async function toggleMembership(user: TenantUser): Promise<void> {
        if (user.status !== 'DISABLED' && !armDeactivate(user.userId)) {
            return
        }
        setBusyUserId(user.userId)
        setActionError(null)
        try {
            if (user.status === 'DISABLED') {
                await reactivateTenantUser( user.userId)
            } else {
                await deactivateTenantUser( user.userId)
            }
            // The membership change already landed; report a failed refresh
            // separately so the user does not retry the mutation.
            try {
                await reload()
            } catch (error: unknown) {
                if (authRedirect(error)) return
                setActionError(team.teamKonnteGeladen)
            }
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setActionError(
                error instanceof Error
                    ? error.message
                    : team.mitgliedschaftKonnteGeaendert,
            )
        } finally {
            setBusyUserId(null)
            resetDeactivate()
        }
    }

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader
                    description={team.ladeRedakteureWeitereMandantenAdminsAbonnen}
                    eyebrow={dict.nav.verwaltung.team}
                    title={team.membersTitle}
                />
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loading}</p>
                <Skeleton className={style({height: 80, width: 'full'})} />
                <Skeleton className={style({height: 256, width: 'full', maxWidth: 576})} />
            </PageStack>
        )
    }

    if (loadError !== null && !hasLoadedDirectory) {
        return (
            <PageStack>
                <PageHeader
                    description={team.ladeRedakteureWeitereMandantenAdminsAbonnen}
                    eyebrow={dict.nav.verwaltung.team}
                    title={team.membersTitle}
                />
                <Alert variant="destructive">
                    <AlertDescription>{loadError}</AlertDescription>
                    <Button
                        className={style({marginTop: 12})}
                        onClick={() => {
                            setIsLoading(true)
                            setReloadToken((value) => value + 1)
                        }}
                        type="button"
                        variant="outline"
                    >
                        {dict.common.retry}
                    </Button>
                </Alert>
            </PageStack>
        )
    }

    const memberItems: EntityListViewItem[] = users.map((user) => {
        const isSelf = user.email === me.email
        return {
            id: user.userId,
            title: `${user.name ?? user.email}${isSelf ? ' (Du)' : ''}`,
            description: `${user.email} · ${user.roles.map((role) => roleLabel(role, team)).join(', ')}`,
            trailing: (
                <Badge variant={user.status === 'ACTIVE' ? 'default' : user.status === 'DISABLED' ? 'outline' : 'secondary'}>
                    {statusLabel(user.status, team)}
                </Badge>
            ),
            actions:
                !isSelf ? (
                    <div className="flex flex-wrap gap-2">
                        <Button
                            disabled={busyUserId === user.userId}
                            onClick={() => {
                                void toggleMembership(user)
                            }}
                            size="sm"
                            type="button"
                            variant={
                                pendingDeactivateId === user.userId ? 'destructive' : 'outline'
                            }
                        >
                            {busyUserId === user.userId
                                ? 'Arbeiten…'
                                : user.status === 'DISABLED'
                                  ? 'Reaktivieren'
                                  : pendingDeactivateId === user.userId
                                    ? 'Wirklich deaktivieren'
                                    : 'Deaktivieren'}
                        </Button>
                        {pendingDeactivateId === user.userId ? (
                            <Button
                                disabled={busyUserId === user.userId}
                                onClick={() => resetDeactivate()}
                                size="sm"
                                type="button"
                                variant="ghost"
                            >
                                Abbrechen
                            </Button>
                        ) : null}
                    </div>
                ) : undefined,
        }
    })

    const hasPreviousPage = page > 0
    const hasNextPage = (page + 1) * pageSize < totalMembers
    const selectedEditor =
        editors.find((user) => user.userId === rightsUserId) ?? editors[0] ?? null

    return (
        <PageStack>
            <PageHeader
                description={team.ladeRedakteureWeitereMandantenAdminsAbonnenten}
                eyebrow={dict.nav.verwaltung.team}
                title={team.membersTitle}
            />

            <section aria-labelledby="team-list-heading" className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                <SectionHeader
                    id="team-list-heading"
                    title={t(team.mitglieder, {totalMembers})}
                    description={team.deaktivierteKontenVerlierenSofortZugriffRea}
                />
                <div className={style({display: 'grid', width: 'full', maxWidth: 576, gap: 8})}>
                    <Label htmlFor="team-search">{team.searchLabel}</Label>
                    <Input
                        id="team-search"
                        onChange={(event) => setSearchInput(event.target.value)}
                        placeholder={team.searchPlaceholder}
                        type="search"
                        value={searchInput}
                    />
                </div>
            {totalMembers === 0 && searchQuery.length === 0 ? (
                <EmptyState
                    title={team.keineMitglieder}
                    description={team.inviteFirst}
                />
            ) : totalMembers === 0 ? (
                <EmptyState
                    title={team.keineMitgliederSuche}
                    description={team.passeSuchbegriffWeitereMitgliederSehen}
                    action={
                        <Button onClick={() => setSearchInput('')} type="button" variant="outline">
                            {dict.podcast.resetSearch}
                        </Button>
                    }
                />
            ) : (
                <>
                <EntityListSection
                    items={memberItems}
                    onViewModeChange={setViewMode}
                    showSelection={false}
                    viewMode={viewMode}
                />
                <p aria-live="polite" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                    {t(team.pageSummary, {
                        page: page + 1,
                        pageSize,
                        totalMembers,
                    })}
                </p>
                <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                    <Button
                        disabled={!hasPreviousPage}
                        onClick={() => setPage((current) => Math.max(0, current - 1))}
                        type="button"
                        variant="outline"
                    >
                        {team.previousPage}
                    </Button>
                    <Button
                        disabled={!hasNextPage}
                        onClick={() => setPage((current) => current + 1)}
                        type="button"
                        variant="outline"
                    >
                        {team.nextPage}
                    </Button>
                </div>
                </>
            )}
            </section>

            {actionError ?? loadError ? (
                <Alert variant="destructive">
                    <AlertDescription>{actionError ?? loadError}</AlertDescription>
                </Alert>
            ) : null}

            <section aria-labelledby="team-rights-heading" className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                <SectionHeader
                    id="team-rights-heading"
                    title={team.accessRights}
                    description={team.redakteureStandardmaessigVollenZugriffInhalt}
                />
                {!editorsReady ? (
                    <Skeleton className={style({height: 96, width: 'full', maxWidth: 672})} />
                ) : editors.length === 0 ? (
                    <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                        Keine aktiven Redakteure vorhanden — lade unten jemanden als Redakteur ein,
                        um Rechte zu vergeben.
                    </p>
                ) : (
                    <div className={style({display: 'grid', maxWidth: 672, gap: 12})}>
                        <label className={style({display: 'grid', gap: 8, fontSize: 'body-sm', fontWeight: 'medium'})} htmlFor="rights-user">
                            <span>Mitglied</span>
                            <select
                                className="dw-select"
                                id="rights-user"
                                onChange={(event) => setRightsUserId(Number(event.target.value))}
                                value={selectedEditor !== null ? selectedEditor.userId : ''}
                            >
                                {editors.map((user) => (
                                    <option key={user.userId} value={user.userId}>
                                        {user.name ?? user.email} ({user.email})
                                    </option>
                                ))}
                            </select>
                        </label>
                        {selectedEditor !== null ? (
                            <MemberRightsEditor
                                key={selectedEditor.userId}
                                onAuthRequired={() => router.replace(localize('/login'))}
                                user={selectedEditor}
                            />
                        ) : null}
                    </div>
                )}
            </section>

            <Card className={style({maxWidth: 576})}>
                <CardHeader>
                    <CardTitle>Person einladen</CardTitle>
                    <CardDescription>
                        Die Einladung gilt für diesen Mandanten. Neue Mitglieder erhalten eine E-Mail mit Aktivierungslink.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    <Form action={inviteFormAction} className={style({display: 'grid', gap: 20})}>
                        <div className={style({display: 'grid', gap: 8})}>
                            <Label htmlFor="invite-email">E-Mail</Label>
                            <Input
                                aria-describedby="invite-email-help"
                                autoComplete="email"
                                id="invite-email"
                                maxLength={254}
                                name="email"
                                placeholder="name@beispiel.de"
                                required
                                type="email"
                            />
                            <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="invite-email-help">
                                An diese Adresse geht die Einladung. Bereits registrierte Konten werden direkt hinzugefügt.
                            </p>
                        </div>
                        <div className={style({display: 'grid', gap: 8})}>
                            <Label htmlFor="invite-name">Name <span className={style({fontWeight: 'normal', color: 'neutral-subdued'})}>(optional)</span></Label>
                            <Input
                                aria-describedby="invite-name-help"
                                autoComplete="name"
                                id="invite-name"
                                maxLength={200}
                                name="name"
                                placeholder="z. B. Alex Muster"
                                type="text"
                            />
                            <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="invite-name-help">
                                Wird im Team angezeigt. Leer lassen, um den Namen aus dem Konto zu übernehmen.
                            </p>
                        </div>
                        <div className={style({display: 'grid', gap: 8})}>
                            <Label htmlFor="invite-role">Rolle</Label>
                            <SelectControl
                                aria-describedby="invite-role-help"
                                defaultValue="EDITOR"
                                id="invite-role"
                                name="role"
                                required
                            >
                                {TENANT_INVITABLE_ROLES.map((role) => (
                                    <option key={role} value={role}>
                                        {roleLabel(role, team)}
                                    </option>
                                ))}
                            </SelectControl>
                            <ul className={style({display: 'grid', gap: 4, fontSize: 'ui-xs', color: 'neutral-subdued'})} id="invite-role-help">
                                {TENANT_INVITABLE_ROLES.map((role) => (
                                    <li key={role}>
                                        <span className={style({fontWeight: 'medium', color: 'neutral'})}>{roleLabel(role, team)}:</span>{' '}
                                        {roleDescription(role, team)}
                                    </li>
                                ))}
                            </ul>
                        </div>
                        {inviteState.error ? (
                            <Alert variant="destructive">
                                <AlertDescription>{inviteState.error}</AlertDescription>
                            </Alert>
                        ) : null}
                        {inviteState.success ? (
                            <Alert role="status">
                                <AlertDescription>{inviteState.success}</AlertDescription>
                            </Alert>
                        ) : null}
                        {inviteState.inviteToken && process.env.NODE_ENV !== 'production' ? (
                            <div className={style({display: 'grid', gap: 8})}>
                                <Label htmlFor="invite-token">Dev-Einladungs-Token</Label>
                                <Input
                                    aria-describedby="invite-token-help"
                                    id="invite-token"
                                    readOnly
                                    type="text"
                                    value={inviteState.inviteToken}
                                />
                                <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="invite-token-help">
                                    Nur in Entwicklungsumgebungen sichtbar — im Produktivbetrieb erhält die Person eine E-Mail.
                                </p>
                            </div>
                        ) : null}
                        <div>
                        <Button disabled={invitePending} type="submit">
                            {invitePending ? 'Einladen…' : team.einladungSenden}
                        </Button>
                        </div>
                    </Form>
                </CardContent>
            </Card>
        </PageStack>
    )
}

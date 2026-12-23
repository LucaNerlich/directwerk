'use client'

import LocaleLink from '@/components/i18n/LocaleLink'
import {useParams} from 'next/navigation'
import {useMemo, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {Input} from '@directwerk/ui/components/input'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {publicNewsletterSubscribeUrl} from '@directwerk/api/urls/publicContentUrls'
import {parseCanonicalIdParam} from '@/lib/routing/parseIdParam'

import PublishedLinksPanel from '@/components/publication/PublishedLinksPanel'
import {
    archiveNewsletterList,
    listNewsletterLists,
    listNewsletterSubscriptions,
    removeNewsletterSubscription,
    updateNewsletterList,
} from '@/lib/api/newsletterListsApi'

import {useAuthedQuery} from '@directwerk/api/client/useAuthedQuery'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'
import {isTenantAdminRole} from '@/lib/api/studioHelpers'
import {useOptionalMe} from '@/lib/auth/MeProvider'

export default function NewsletterListDetailClient(): React.JSX.Element {
    const dict = useDictionary()
    const params = useParams<{listId: string}>()
    // Issue #420: a non-numeric segment yielded NaN, which was passed straight into the API call
    // instead of short-circuiting. Guard it and render a not-found state.
    const listId = parseCanonicalIdParam(params.listId)
    const config = useSiteConfig()
    const listsQuery = useAuthedQuery(
        () => listNewsletterLists(),
        {
            fallbackError: 'Liste konnte nicht geladen werden.',
            mapError: () => null,
        },
    )
    const list = listsQuery.data?.find((item) => item.id === listId) ?? null
    const subsQuery = useAuthedQuery(
        () => listNewsletterSubscriptions( listId ?? 0),
        {
            fallbackError: 'Abonnenten konnten nicht geladen werden.',
            mapError: () => null,
            queryKey: `newsletter-subscriptions:${listId}`,
            // A missing or unreadable list must not trigger a second 404 fetch.
            enabled: listId !== null && list !== null,
        },
    )
    const [name, setName] = useState<string | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const me = useOptionalMe()
    const isTenantAdmin = me !== null && isTenantAdminRole(me.roles)

    const displayName = name ?? list?.name ?? ''
    const subscribeUrl = useMemo(() => {
        if (list === null || list.status !== 'ACTIVE') {
            return null
        }
        return publicNewsletterSubscribeUrl(config.publicSiteUrl, list.slug)
    }, [config.publicSiteUrl, list])

    async function save(): Promise<void> {
        if (list === null) return
        setBusy(true)
        setError(null)
        try {
            await updateNewsletterList( list.id, {name: displayName.trim()})
            listsQuery.reload()
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.')
        } finally {
            setBusy(false)
        }
    }

    if (listId === null) {
        return (
            <PageStack className="page-container">
                <Alert variant="destructive">
                    <AlertDescription>Liste nicht gefunden.</AlertDescription>
                    <Button nativeButton={false} render={<LocaleLink href="/write/lists" />} variant="outline">
                        {dict.common.back}
                    </Button>
                </Alert>
            </PageStack>
        )
    }

    if (listsQuery.error !== null) {
        // Early return so a failed reload cannot leave a stale editable form behind the
        // destructive alert (the hook keeps previous data).
        return (
            <PageStack className="page-container">
                <Alert variant="destructive">
                    <AlertDescription>{listsQuery.error}</AlertDescription>
                    <Button onClick={() => void listsQuery.reload()} type="button" variant="outline">
                        Liste erneut laden
                    </Button>
                    <Button nativeButton={false} render={<LocaleLink href="/write/lists" />} variant="outline">
                        {dict.common.back}
                    </Button>
                </Alert>
            </PageStack>
        )
    }

    if (list === null) {
        return (
            <PageStack className="page-container">
                {listsQuery.isLoading ? (
                    <Skeleton className="h-24 w-full" />
                ) : (
                    <Alert variant="destructive">
                        <AlertDescription>Liste nicht gefunden.</AlertDescription>
                        <Button nativeButton={false} render={<LocaleLink href="/write/lists" />} variant="outline">
                            {dict.common.back}
                        </Button>
                    </Alert>
                )}
            </PageStack>
        )
    }

    return (
        <PageStack>
            <PageHeader
                eyebrow={dict.shell.home.writeDeskEyebrow}
                title={list?.name ?? 'Newsletter-Liste'}
                description={list ? `Slug: ${list.slug}` : undefined}
                actions={
                    <Button nativeButton={false} render={<LocaleLink href="/write/lists" />} variant="outline">
                        {dict.common.back}
                    </Button>
                }
            />
            {list && isTenantAdmin ? (
                <div className="grid max-w-xl gap-3">
                    <label className="grid gap-1 text-sm font-medium">
                        Name
                        <Input
                            disabled={busy}
                            onChange={(event) => setName(event.target.value)}
                            value={displayName}
                        />
                    </label>
                    <div className="flex flex-wrap gap-2">
                        <Button disabled={busy} onClick={() => void save()} type="button">
                            {dict.common.save}
                        </Button>
                        {list.status === 'ACTIVE' ? (
                            <Button
                                disabled={busy}
                                onClick={() => {
                                    void (async () => {
                                        setBusy(true)
                                        try {
                                            await archiveNewsletterList( list.id)
                                            listsQuery.reload()
                                        } catch (err: unknown) {
                                            setError(err instanceof Error ? err.message : 'Archivieren fehlgeschlagen.')
                                        } finally {
                                            setBusy(false)
                                        }
                                    })()
                                }}
                                type="button"
                                variant="outline"
                            >
                                {dict.common.archive}
                            </Button>
                        ) : null}
                    </div>
                </div>
            ) : null}
            {list?.status === 'ACTIVE' ? (
                <PublishedLinksPanel
                    title="Anmelde-Link"
                    links={
                        subscribeUrl !== null
                            ? [{label: 'Öffentliche Anmeldeseite', url: subscribeUrl}]
                            : []
                    }
                    hint={
                        subscribeUrl === null
                            ? 'Öffentliche Site-URL ist noch nicht konfiguriert. Unter Einstellungen → Domains eine verifizierte Domain hinterlegen, dann erscheint hier der teilbare Link.'
                            : 'Diesen Link teilen, damit Leser die Liste ohne Konto abonnieren können.'
                    }
                />
            ) : null}
            {error ? (
                <Alert variant="destructive">
                    <AlertDescription>{error}</AlertDescription>
                </Alert>
            ) : null}
            <section className="grid gap-2">
                <h2 className="text-lg font-semibold">Abonnenten</h2>
                {subsQuery.isLoading ? <Skeleton className="h-12 w-full" /> : null}
                {subsQuery.error !== null ? (
                    <Alert variant="destructive">
                        <AlertDescription>{subsQuery.error}</AlertDescription>
                        <Button onClick={() => void subsQuery.reload()} type="button" variant="outline">
                            Abonnenten erneut laden
                        </Button>
                    </Alert>
                ) : null}
                {subsQuery.data?.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Noch keine Anmeldungen.</p>
                ) : null}
                <ul className="grid gap-2">
                    {subsQuery.data?.map((row) => (
                        <li
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                            key={row.id}
                        >
                            <span>
                                {row.email}{' '}
                                <span className="text-muted-foreground">({row.status})</span>
                            </span>
                            {isTenantAdmin && row.status !== 'UNSUBSCRIBED' ? (
                                <Button
                                    aria-label={`Abonnement entfernen: ${row.email}`}
                                    disabled={busy}
                                    onClick={() => {
                                        void (async () => {
                                            setBusy(true)
                                            try {
                                                await removeNewsletterSubscription(
                                                    listId,
                                                    row.id,
                                                )
                                                subsQuery.reload()
                                            } catch (err: unknown) {
                                                setError(
                                                    err instanceof Error
                                                        ? err.message
                                                        : 'Entfernen fehlgeschlagen.',
                                                )
                                            } finally {
                                                setBusy(false)
                                            }
                                        })()
                                    }}
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                >
                                    Entfernen
                                </Button>
                            ) : null}
                        </li>
                    ))}
                </ul>
            </section>
        </PageStack>
    )
}

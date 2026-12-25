'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import {Input} from '@directwerk/ui/components/input'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import {
    createNewsletterList,
    listNewsletterLists,
} from '@/lib/api/newsletterListsApi'
import {isTenantAdminRole, suggestSlug} from '@/lib/api/studioHelpers'
import {useOptionalMe} from '@/lib/auth/MeProvider'

import {useAuthedQuery} from '@directwerk/api/client/useAuthedQuery'
import {useDictionary} from '@/components/i18n/LocaleProvider'

export default function NewsletterListClient(): React.JSX.Element {
    const dict = useDictionary()
    const {viewMode, setViewMode} = useListViewMode()
    const {data: lists, error: errorMessage, isLoading, reload} = useAuthedQuery(
        () => listNewsletterLists(),
        {fallbackError: 'Listen konnten nicht geladen werden.'},
    )
    const [name, setName] = useState('')
    const [slug, setSlug] = useState('')
    const [busy, setBusy] = useState(false)
    const [createError, setCreateError] = useState<string | null>(null)
    const me = useOptionalMe()
    const isTenantAdmin = me !== null && isTenantAdminRole(me.roles)

    const listItems =
        lists?.map((list) => ({
            id: list.id,
            title: list.name,
            href: `/write/lists/${list.id}`,
            description: (
                <span className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                    <code className={style({borderRadius: 'default', backgroundColor: 'neutral-subtle', paddingX: 4, paddingY: 2, fontFamily: 'code', fontSize: 'ui-xs'})}>{list.slug}</code>
                    {' · '}
                    {list.activeCount} aktiv · {list.pendingCount} ausstehend
                    {list.status === 'ARCHIVED' ? ' · archiviert' : ''}
                </span>
            ),
        })) ?? []

    async function handleCreate(): Promise<void> {
        setBusy(true)
        setCreateError(null)
        try {
            await createNewsletterList( {
                name: name.trim(),
                slug: slug.trim() || suggestSlug(name),
            })
            setName('')
            setSlug('')
            reload()
        } catch (error: unknown) {
            setCreateError(error instanceof Error ? error.message : 'Anlegen fehlgeschlagen.')
        } finally {
            setBusy(false)
        }
    }

    return (
        <PageStack>
            <PageHeader
                eyebrow={dict.shell.home.writeDeskEyebrow}
                title="Newsletter-Listen"
                description={dict.write.newsletterListsDescription}
            />

            {isTenantAdmin ? (
                <form
                    className={style({display: 'grid', maxWidth: 576, gap: 12, borderRadius: 'lg', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', padding: 16})}
                    onSubmit={(event) => {
                        event.preventDefault()
                        void handleCreate()
                    }}
                >
                    <label className={style({display: 'grid', gap: 4, fontSize: 'body-sm', fontWeight: 'medium'})}>
                        Name
                        <Input
                            disabled={busy}
                            onChange={(event) => {
                                setName(event.target.value)
                                if (slug.trim().length === 0) {
                                    setSlug(suggestSlug(event.target.value))
                                }
                            }}
                            required
                            value={name}
                        />
                    </label>
                    <label className={style({display: 'grid', gap: 4, fontSize: 'body-sm', fontWeight: 'medium'})}>
                        Slug
                        <Input
                            disabled={busy}
                            onChange={(event) => setSlug(event.target.value)}
                            pattern="[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,62}[a-zA-Z0-9])?"
                            required
                            value={slug}
                        />
                    </label>
                    {createError ? (
                        <Alert variant="destructive">
                            <AlertDescription>{createError}</AlertDescription>
                        </Alert>
                    ) : null}
                    <Button disabled={busy || name.trim().length === 0} type="submit">
                        Liste anlegen
                    </Button>
                </form>
            ) : null}

            {errorMessage ? (
                <Alert variant="destructive">
                    <AlertDescription>
                        {errorMessage}{' '}
                        <Button onClick={reload} size="sm" type="button" variant="outline">
                            Wiederholen
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : null}
            {isLoading && !errorMessage ? (
                <div className={style({display: 'grid', gap: 12})} aria-busy="true">
                    <Skeleton className={style({height: 64, width: 'full'})} />
                </div>
            ) : null}
            {lists && lists.length === 0 ? (
                <EmptyState
                    title="Noch keine Listen"
                    description={dict.write.emptyListsDescription}
                />
            ) : null}
            {lists && lists.length > 0 ? (
                <EntityListSection
                    items={listItems}
                    linkComponent={LocaleLink}
                    onViewModeChange={setViewMode}
                    viewMode={viewMode}
                />
            ) : null}
        </PageStack>
    )
}

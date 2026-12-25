'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useId, useMemo, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {isTenantAdminRole} from '@/lib/api/studioHelpers'
import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import {Input} from '@directwerk/ui/components/input'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import {listFormats} from '@/lib/api/catalogApi'
import type {FormatSummary} from '@directwerk/api/types'

import {useAuthedQuery} from '@directwerk/api/client/useAuthedQuery'
import {useOptionalMe} from '@/lib/auth/MeProvider'
import {fuzzyFilter} from '@directwerk/ui/lib/fuzzy'

export default function FormatListClient(): React.JSX.Element {
    const dict = useDictionary()
    const p = dict.podcast
    const {viewMode, setViewMode} = useListViewMode()
    const {data: formats, error: errorMessage, isLoading} = useAuthedQuery<FormatSummary[]>(
        () => listFormats(),
        {fallbackError: p.formatsLoadFailed},
    )
    const searchInputId = useId()
    const [query, setQuery] = useState('')
    const me = useOptionalMe()
    const isTenantAdmin = me !== null && isTenantAdminRole(me.roles)

    const filteredFormats = useMemo(
        () => fuzzyFilter(formats ?? [], query, {keys: ['name', 'slug']}),
        [formats, query],
    )

    const listItems = filteredFormats.map((format) => ({
        id: format.id,
        title: format.name,
        description: <code>{format.slug}</code>,
        trailing: (
            <Badge variant={format.active ? 'secondary' : 'outline'}>
                {format.active ? dict.common.active : dict.common.inactive}
            </Badge>
        ),
        href: isTenantAdmin ? `/podcast/formats/${format.id}` : undefined,
    }))

    return (
        <PageStack>
            <PageHeader
                actions={
                    isTenantAdmin ? (
                        <LocaleButtonLink size="lg" href={"/podcast/formats/new"}>
                            {p.neuesFormat}
                        </LocaleButtonLink>
                    ) : undefined
                }
                description={p.formateSortierenFolgenHauptfolge}
                eyebrow={p.setupTitle}
                title={p.formatsTitle}
            />

            {errorMessage ? (
                <Alert variant="destructive">
                    <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
            ) : null}
            {isLoading && !errorMessage ? (
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{p.formatsLoading}</p>
            ) : null}
            {formats && formats.length === 0 ? (
                <EmptyState
                    action={
                        isTenantAdmin ? (
                            <LocaleButtonLink href={"/podcast/formats/new"}>
                                {p.createFirstFormat}
                            </LocaleButtonLink>
                        ) : undefined
                    }
                    description={p.empfohlenAberOptionalFormatenHoererSpaeter}
                    title={p.emptyFormatsTitle}
                />
            ) : null}
            {formats && formats.length > 0 ? (
                <div className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                    {formats.length > 1 ? (
                        <div className={style({display: 'grid', gap: 4})}>
                            <label className={style({fontSize: 'body-sm', fontWeight: 'medium'})} htmlFor={searchInputId}>
                                {p.formateDurchsuchen}
                            </label>
                            <Input
                                aria-label={p.formateDurchsuchen}
                                className={style({maxWidth: {sm: 320}})}
                                id={searchInputId}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder={p.nameSlugSuchen}
                                type="search"
                                value={query}
                            />
                        </div>
                    ) : null}
                    {filteredFormats.length === 0 ? (
                        <EmptyState
                            action={
                                <Button onClick={() => setQuery('')} type="button" variant="outline">
                                    {p.resetSearch}
                                </Button>
                            }
                            description={p.searchNoResultsDescription}
                            title={p.keineTreffer}
                        />
                    ) : (
                        <EntityListSection
                            ariaLabel={p.formatsTitle}
                            items={listItems}
                            linkComponent={LocaleLink}
                            onViewModeChange={setViewMode}
                            viewMode={viewMode}
                        />
                    )}
                </div>
            ) : null}

            <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                {p.setupDonePrompt}{' '}
                <LocaleLink href="/podcast/episodes/new">{p.createNewEpisode}</LocaleLink>
                {' · '}
                <LocaleLink href="/podcast">{p.podcastUebersicht}</LocaleLink>
            </p>
        </PageStack>
    )
}

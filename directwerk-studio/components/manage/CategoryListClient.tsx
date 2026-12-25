'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import {listCategories} from '@/lib/api/catalogApi'
import {isTenantAdminRole} from '@/lib/api/studioHelpers'
import {useOptionalMe} from '@/lib/auth/MeProvider'
import type {CategorySummary} from '@directwerk/api/types'

import {useAuthedQuery} from '@directwerk/api/client/useAuthedQuery'

export default function CategoryListClient(): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.manage
    const me = useOptionalMe()
    const isTenantAdmin = me !== null && isTenantAdminRole(me.roles)
    const {viewMode, setViewMode} = useListViewMode()
    const {data: categories, error: errorMessage, isLoading, reload} = useAuthedQuery<
        CategorySummary[]
    >(() => listCategories(), {
        fallbackError: m.kategorienKonntenGeladen,
    })

    const listItems =
        categories?.map((category) => ({
            id: category.id,
            title: category.name,
            href: isTenantAdmin ? `/manage/categories/${category.id}` : undefined,
            description: (
                <code className={style({borderRadius: 'default', backgroundColor: 'neutral-subtle', paddingX: 4, paddingY: 2, fontFamily: 'code', fontSize: 'ui-xs'})}>
                    {category.slug}
                </code>
            ),
            trailing: category.active ? dict.common.active : dict.common.inactive,
        })) ?? []

    return (
        <PageStack>
            <PageHeader
                eyebrow={dict.nav.verwaltung.organisation}
                title={m.categoriesTitle}
                description={m.optionaleThemenTagsFolgenBeitraegeGetrennt}
                actions={
                    isTenantAdmin ? (
                        <LocaleButtonLink size="lg" href={"/manage/categories/new"}>
                            {m.neueKategorie}
                        </LocaleButtonLink>
                    ) : undefined
                }
            />

            {errorMessage ? (
                <Alert variant="destructive">
                    <AlertDescription>
                        {errorMessage}{' '}
                        <Button onClick={reload} size="sm" type="button" variant="outline">
                            {dict.common.retryShort}
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : null}
            {isLoading && !errorMessage ? (
                <div className={style({display: 'grid', gap: 12})} aria-busy="true">
                    <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loadingShort}</p>
                    <Skeleton className={style({height: 64, width: 'full'})} />
                    <Skeleton className={style({height: 64, width: 'full'})} />
                </div>
            ) : null}
            {categories && categories.length === 0 ? (
                <EmptyState
                    title={m.keineKategorien}
                    description={m.kategorienOptionalIhnenSortierstBeitraege}
                    action={
                        isTenantAdmin ? (
                            <LocaleButtonLink href={"/manage/categories/new"}>
                                {m.createFirstCategory}
                            </LocaleButtonLink>
                        ) : undefined
                    }
                />
            ) : null}
            {categories && categories.length > 0 ? (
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

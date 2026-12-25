'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import EmptyState from '@directwerk/ui/components/empty-state'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import {EntityListToolbar} from '@directwerk/ui/components/entity-list-toolbar'
import {
    EntityListView,
    type EntityListViewItem,
} from '@directwerk/ui/components/entity-list-view'
import type {ViewMode} from '@directwerk/ui/components/view-mode-toggle'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import {listProducts} from '@/lib/api/subscriptionApi'
import type {SubscriptionProduct} from '@directwerk/api/types'
import {useAuthedQuery} from '@directwerk/api/client/useAuthedQuery'
import {formatMoney} from '@directwerk/api/format'

function ProductGroups({
    products,
    viewMode,
    onViewModeChange,
}: {
    products: SubscriptionProduct[]
    viewMode: ViewMode
    onViewModeChange: (mode: ViewMode) => void
}): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.manage
    const levels = products
        .filter((product) => product.offeringType === 'LEVEL')
        .sort((a, b) => a.sortOrder - b.sortOrder)
    const packages = products
        .filter((product) => product.offeringType === 'PACKAGE')
        .sort((a, b) => a.title.localeCompare(b.title))

    const levelItems: EntityListViewItem[] = levels.map((product, index) => ({
        id: product.id,
        title: product.title,
        description: t(m.productMetaLine, {
            sortOrder: product.sortOrder,
            slug: product.slug,
            price: formatMoney(product.priceCents, product.currency, product.billingInterval),
        }),
        trailing: (
            <Badge variant={product.active ? 'default' : 'outline'}>
                {product.active ? dict.common.active : dict.common.inactive}
            </Badge>
        ),
        href: `/manage/products/${product.id}`,
        leading: (
            <span className={style({display: 'flex', size: 32, flexShrink: 0, alignItems: 'center', justifyContent: 'center', borderRadius: 'full', borderWidth: 1, borderStyle: 'solid', borderColor: 'gray-300', backgroundColor: 'neutral-subtle', fontSize: 'ui-xs', fontWeight: 'bold'})}>
                {index + 1}
            </span>
        ),
    }))

    const packageItems: EntityListViewItem[] = packages.map((product) => ({
        id: product.id,
        title: product.title,
        description: t(m.packageMetaLine, {
            slug: product.slug,
            price: formatMoney(product.priceCents, product.currency, product.billingInterval),
        }),
        trailing: (
            <Badge variant={product.active ? 'default' : 'outline'}>
                {product.active ? dict.common.active : dict.common.inactive}
            </Badge>
        ),
        href: `/manage/products/${product.id}`,
    }))

    return (
        <div className={style({display: 'flex', flexDirection: 'column', gap: 32})}>
            <EntityListToolbar
                onViewModeChange={onViewModeChange}
                showSelection={false}
                viewMode={viewMode}
            />
            {levels.length > 0 ? (
                <section aria-labelledby="product-levels-heading" className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                    <SectionHeader
                        id="product-levels-heading"
                        title={t(m.stufenLeiter, {'levels.length': levels.length})}
                        description={m.hoehereStufeSchliesstAlleNiedrigerenSortier}
                    />
                    <EntityListView
                        ariaLabel={m.membershipLevelsAria}
                        items={levelItems}
                        linkComponent={LocaleLink}
                        viewMode={viewMode}
                    />
                </section>
            ) : null}

            {packages.length > 0 ? (
                <section aria-labelledby="product-packages-heading" className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                    <SectionHeader
                        id="product-packages-heading"
                        title={t(m.pakete, {'packages.length': packages.length})}
                        description={m.schaltenInhalteIhrenZugriffsregelnFrei}
                    />
                    <EntityListView
                        ariaLabel={m.packagesAria}
                        items={packageItems}
                        linkComponent={LocaleLink}
                        viewMode={viewMode}
                    />
                </section>
            ) : null}
        </div>
    )
}

export default function ProductListClient(): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.manage
    const {viewMode, setViewMode} = useListViewMode()
    const {data: products, error: errorMessage, isLoading, reload} = useAuthedQuery(
        () => listProducts(),
        {fallbackError: m.produkteKonntenGeladen},
    )

    return (
        <PageStack>
            <PageHeader
                eyebrow={dict.nav.verwaltung.subscriptions}
                title={m.productsTitle}
                description={m.stufenPaketeHoererinnenHoererKaufenFreischa}
                actions={
                    <LocaleButtonLink size="lg" href={"/manage/products/new"}>
                        {m.neuesProdukt}
                    </LocaleButtonLink>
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
                <div className={style({display: 'flex', flexDirection: 'column', gap: 12})} aria-busy="true">
                    <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loadingShort}</p>
                    <Skeleton className={style({height: 80, width: 'full'})} />
                    <Skeleton className={style({height: 80, width: 'full'})} />
                </div>
            ) : null}
            {products && products.length === 0 ? (
                <EmptyState
                    title={m.keineProdukte}
                    description={m.legeZuerstAboProduktDanachKannst}
                    action={
                        <LocaleButtonLink href={"/manage/products/new"}>
                            {m.createFirstProduct}
                        </LocaleButtonLink>
                    }
                />
            ) : null}
            {products && products.length > 0 ? (
                <ProductGroups
                    onViewModeChange={setViewMode}
                    products={products}
                    viewMode={viewMode}
                />
            ) : null}
        </PageStack>
    )
}

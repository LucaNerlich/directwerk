'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {HTML_SLUG_PATTERN} from '@directwerk/api/constants'
import SelectControl from '@/components/studio/SelectControl'
import {suggestSlug} from '@/lib/api/studioHelpers'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import {Checkbox} from '@directwerk/ui/components/checkbox'
import ConfirmDialog from '@directwerk/ui/components/confirm-dialog'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import {Skeleton} from '@directwerk/ui/components/skeleton'

import LocaleLink from '@/components/i18n/LocaleLink'

import ProductRulesEditor from '@/components/manage/ProductRulesEditor'
import {parsePriceEurosToCents} from '@/lib/manage/productPrice'
import {createProduct, deactivateProduct, listProducts, syncProductStripe, updateProduct} from '@/lib/api/subscriptionApi'
import type {
    BillingInterval,
    CreateProductInput,
    OfferingType,
    SubscriptionProduct,
    UpdateProductInput,
} from '@directwerk/api/types'
import {formatMoney} from '@directwerk/api/format'

import {useResourceEditor} from '@/lib/hooks/useResourceEditor'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useState} from 'react'

interface ProductEditorProps {
    productId?: number
}

interface ProductFormValues {
    title: string
    slug: string
    sortOrder: string
    offeringType: OfferingType
    description: string
    priceEuros: string
    currency: string
    billingInterval: BillingInterval
    active: boolean
}

const INITIAL_VALUES: ProductFormValues = {
    title: '',
    slug: '',
    sortOrder: '0',
    offeringType: 'LEVEL',
    description: '',
    priceEuros: '',
    currency: 'EUR',
    billingInterval: 'MONTH',
    active: true,
}

function toProductValues(product: SubscriptionProduct): ProductFormValues {
    return {
        title: product.title,
        slug: product.slug,
        sortOrder: String(product.sortOrder),
        offeringType: product.offeringType,
        description: product.description ?? '',
        priceEuros: product.priceCents !== null ? (product.priceCents / 100).toString() : '',
        currency: product.currency,
        billingInterval: product.billingInterval,
        active: product.active,
    }
}

function resolveSlug(values: ProductFormValues): string {
    return values.slug.trim() || suggestSlug(values.title) || 'produkt'
}

function parseSortOrder(values: ProductFormValues): number {
    const parsed = Number.parseInt(values.sortOrder, 10)
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0
}

function parsePrice(values: ProductFormValues): number | undefined {
    const parsed = parsePriceEurosToCents(values.priceEuros)
    return parsed.valid ? parsed.priceCents : undefined
}

function validatePrice(values: ProductFormValues): string | null {
    const parsed = parsePriceEurosToCents(values.priceEuros)
    return parsed.valid ? null : parsed.message
}

export default function ProductEditor({
    productId,
}: ProductEditorProps): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.manage
    const [confirmDeactivateOpen, setConfirmDeactivateOpen] = useState(false)
    const {
        entity: product,
        values,
        setField,
        isNew,
        isLoading,
        loadError,
        isSaving,
        isDeactivating,
        errorMessage,
        statusMessage,
        handleSubmit,
        handleDeactivate,
        runAction,
        applyEntity,
        setStatusMessage,
    } = useResourceEditor<
        SubscriptionProduct,
        ProductFormValues,
        CreateProductInput,
        UpdateProductInput
    >({
        id: productId,
        load: listProducts,
        create: createProduct,
        update: updateProduct,
        deactivate: deactivateProduct,
        initialValues: INITIAL_VALUES,
        toValues: toProductValues,
        validate: (current): string | null =>
            validatePrice(current) ??
            (product !== undefined && product !== null && product.priceCents !== null && current.priceEuros.trim() === ''
                ? dict.manage.preisKannNichtEntferntWerden
                : null),
        buildCreate: (current) => ({
            title: current.title.trim() || dict.publication.ohneTitel,
            slug: resolveSlug(current),
            sortOrder: parseSortOrder(current),
            offeringType: current.offeringType,
            description: current.description.trim() || undefined,
            priceCents: parsePrice(current),
            currency: current.currency.trim().toUpperCase() || 'EUR',
            billingInterval: current.billingInterval,
        }),
        buildUpdate: (current) => ({
            title: current.title.trim() || dict.publication.ohneTitel,
            sortOrder: parseSortOrder(current),
            active: current.active,
            description: current.description.trim(),
            priceCents: parsePrice(current),
            currency: current.currency.trim().toUpperCase() || 'EUR',
            billingInterval: current.billingInterval,
        }),
        redirectPath: (created) => `/manage/products/${created.id}`,
        updateSuccessMessage: dict.manage.produktGespeichert,
        deactivateSuccessMessage: dict.manage.produktDeaktiviert,
        messages: {
            notFound: dict.manage.produktGefunden,
            loadFailed: dict.manage.produktKonnteGeladen,
            saveFailed: dict.common.errorGeneric,
            deactivateFailed: dict.manage.deaktivierungFehlgeschlagen,
        },
    })

    async function handleSyncStripe(): Promise<void> {
        if (productId === undefined) {
            return
        }
        await runAction(
            async () => {
                const updated = await syncProductStripe( productId)
                applyEntity(updated, {resetValues: false})
                setStatusMessage(dict.manage.produktStripeSynchronisiert)
            },
            {failedMessage: dict.manage.stripeSynchronisationFehlgeschlagen},
        )
    }

    if (loadError) {
        return (
            <PageStack>
                <Alert variant="destructive">
                    <AlertDescription>
                        {loadError}{' '}
                        <LocaleLink className={style({textDecoration: 'underline'})} href="/manage/products">
                            {dict.common.backToList}
                        </LocaleLink>
                    </AlertDescription>
                </Alert>
            </PageStack>
        )
    }

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader
                    eyebrow={dict.nav.verwaltung.subscriptions}
                    title={isNew ? dict.manage.neuesProdukt : dict.manage.produktBearbeiten}
                    description={dict.manage.titelTypPreisAbrechnungsintervallBestimmen}
                />
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loadingShort}</p>
                <Skeleton className={style({height: 256, width: 'full', maxWidth: 672})} />
            </PageStack>
        )
    }

    return (
        <PageStack>
            <PageHeader
                eyebrow={dict.nav.verwaltung.subscriptions}
                title={isNew ? dict.manage.neuesProdukt : dict.manage.produktBearbeiten}
                description={dict.manage.typBestimmtWasProduktFreischaltetAbrechnung}
                actions={
                    <LocaleButtonLink variant="outline" href={"/manage/products"}>
                        {dict.common.backToList}
                    </LocaleButtonLink>
                }
            />

            {errorMessage ? (
                <Alert variant="destructive">
                    <AlertDescription>{errorMessage}</AlertDescription>
                </Alert>
            ) : null}
            {statusMessage ? (
                <Alert role="status">
                    <AlertDescription>{statusMessage}</AlertDescription>
                </Alert>
            ) : null}

            <form className={style({display: 'flex', width: 'full', maxWidth: 672, flexDirection: 'column', gap: 24})} onSubmit={(event) => void handleSubmit(event)}>
                <Card>
                    <CardHeader>
                        <CardTitle>{m.grundlagen}</CardTitle>
                        <CardDescription>{m.nameKennungTypProdukts}</CardDescription>
                    </CardHeader>
                    <CardContent className={style({display: 'grid', gap: 20})}>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="product-title">{dict.common.title}</Label>
                    <Input
                        aria-describedby="product-title-help"
                        id="product-title"
                        maxLength={255}
                        onChange={(event) => setField('title', event.target.value)}
                        placeholder={m.titelPlatzhalter}
                        required
                        type="text"
                        value={values.title}
                    />
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="product-title-help">
                        {m.oeffentlicherNameCheckoutEMails}
                    </p>
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="product-slug">Slug</Label>
                    <Input
                        aria-describedby="product-slug-help"
                        disabled={!isNew}
                        id="product-slug"
                        maxLength={64}
                        onChange={(event) => setField('slug', event.target.value)}
                        pattern={HTML_SLUG_PATTERN}
                        placeholder={m.slugPlatzhalter}
                        type="text"
                        value={values.slug}
                    />
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="product-slug-help">
                        {m.kennungHinweis}{' '}
                        {isNew ? m.titelVorgeschlagenWennLeerLaesst : m.anlegenMehrAenderbar}
                    </p>
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="product-offering">{m.typWasFreigeschaltet}</Label>
                    <SelectControl
                        aria-describedby="product-offering-help"
                        disabled={!isNew}
                        id="product-offering"
                        onChange={(event) =>
                            setField('offeringType', event.target.value as OfferingType)
                        }
                        value={values.offeringType}
                    >
                        <option value="LEVEL">{m.stufeLeiterHoehereZahlSchliesstNiedrigere}</option>
                        <option value="PACKAGE">{m.paketInhalteRegeln}</option>
                    </SelectControl>
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="product-offering-help">
                        {values.offeringType === 'PACKAGE'
                            ? dict.manage.speichernRegelnSetzenOhneRegelnSchaltet
                            : dict.manage.stufenVergleichenSortierzahlMindestStufeZug}
                    </p>
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="product-sort">{m.sortierzahlStufe}</Label>
                    <Input
                        aria-describedby="product-sort-help"
                        id="product-sort"
                        min={0}
                        onChange={(event) => setField('sortOrder', event.target.value)}
                        type="number"
                        value={values.sortOrder}
                    />
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="product-sort-help">
                        {m.sortierzahlHinweis}
                    </p>
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="product-description">{m.beschreibungLabel}</Label>
                    <Input
                        aria-describedby="product-description-help"
                        id="product-description"
                        maxLength={2000}
                        onChange={(event) => setField('description', event.target.value)}
                        placeholder={m.beschreibungPlatzhalter}
                        type="text"
                        value={values.description}
                    />
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="product-description-help">
                        {m.beschreibungHinweis}
                    </p>
                </div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader>
                        <CardTitle>{m.priceAndBilling}</CardTitle>
                        <CardDescription>{m.betragWaehrungLaufzeitStripeCheckout}</CardDescription>
                    </CardHeader>
                    <CardContent className={style({display: 'grid', gap: 20})}>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="product-price">{m.preisLabel}</Label>
                    <Input
                        aria-describedby="product-price-help"
                        id="product-price"
                        inputMode="decimal"
                        onChange={(event) => setField('priceEuros', event.target.value)}
                        placeholder={m.preisPlatzhalter}
                        type="text"
                        value={values.priceEuros}
                    />
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="product-price-help">
                        {m.preisHinweis}
                    </p>
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="product-currency">{m.waehrung}</Label>
                    <SelectControl
                        id="product-currency"
                        onChange={(event) => setField('currency', event.target.value)}
                        value={values.currency}
                    >
                        {['EUR', 'USD', 'GBP'].includes(values.currency) ? null : (
                            <option value={values.currency}>{values.currency}</option>
                        )}
                        <option value="EUR">{m.waehrungEur}</option>
                        <option value="USD">{m.waehrungUsd}</option>
                        <option value="GBP">{m.waehrungGbp}</option>
                    </SelectControl>
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="product-interval">{m.abrechnungsintervallWieBezahlt}</Label>
                    <SelectControl
                        aria-describedby="product-interval-help"
                        id="product-interval"
                        onChange={(event) =>
                            setField('billingInterval', event.target.value as BillingInterval)
                        }
                        value={values.billingInterval}
                    >
                        <option value="MONTH">{m.monatlichAboZugangSolangeAktiv}</option>
                        <option value="YEAR">{m.jaehrlichAboZugangSolangeAktiv}</option>
                        <option value="ONE_TIME">{m.einmaligDauerhafterZugangZahlung}</option>
                    </SelectControl>
                    {values.billingInterval === 'ONE_TIME' ? (
                        <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="product-interval-help">
                            {m.einmalzahlungHinweis}
                        </p>
                    ) : (
                        <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id="product-interval-help">
                            {m.abosEndenHinweis}
                        </p>
                    )}
                </div>
                {!isNew ? (
                    <Checkbox
                        checked={values.active}
                        className={style({fontWeight: 'normal'})}
                        id="product-active"
                        onCheckedChange={(checked) => setField('active', checked === true)}
                    >
                        <span>{dict.common.active} <span className={style({color: 'neutral-subdued'})}>{m.inaktiveProdukteKaufbar}</span></span>
                    </Checkbox>
                ) : null}
                    </CardContent>
                </Card>
                <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                    <Button disabled={isSaving} type="submit">
                        {isSaving ? dict.common.saving : dict.common.save}
                    </Button>
                    {!isNew ? (
                        <>
                            <Button
                                disabled={isSaving}
                                onClick={() => void handleSyncStripe()}
                                type="button"
                                variant="outline"
                            >
                                {m.mitStripeSynchronisieren}
                            </Button>
                        </>
                    ) : null}
                    {!isNew && values.active ? (
                        <>
                            <Button
                                disabled={isSaving || isDeactivating}
                                onClick={() => setConfirmDeactivateOpen(true)}
                                type="button"
                                variant="outline"
                            >
                                {m.deaktivieren}
                            </Button>
                        </>
                    ) : null}
                </div>
            </form>
            <ConfirmDialog
                cancelLabel={dict.common.cancel}
                confirmLabel={m.produktDeaktivieren}
                description={m.produktDeaktivierenBeschreibung}
                destructive
                onConfirm={() => {
                    void handleDeactivate().finally(() => setConfirmDeactivateOpen(false))
                }}
                onOpenChange={(open) => {
                    if (!open && isDeactivating) return
                    setConfirmDeactivateOpen(open)
                }}
                open={confirmDeactivateOpen}
                pending={isDeactivating}
                pendingLabel={m.deaktiviert}
                title={m.produktDeaktivierenTitel}
            />

            {!isNew && product !== null ? (
                <Card className={style({maxWidth: 672})}>
                    <CardContent className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingTop: 24, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                        <span>{formatMoney(product.priceCents, product.currency, product.billingInterval)}</span>
                        <Badge variant={product.stripePriceId !== null ? 'default' : 'outline'}>
                            {product.stripePriceId !== null ? m.stripePreisVorhanden : m.stripeSynchronisiert}
                        </Badge>
                    </CardContent>
                </Card>
            ) : null}

            {!isNew && product?.offeringType === 'PACKAGE' ? (
                <ProductRulesEditor productId={product.id} />
            ) : null}
        </PageStack>
    )
}

'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import SelectControl from '@/components/studio/SelectControl'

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

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'
import {useEffect, useId, useRef, useState, type FormEvent} from 'react'
import {useTwoStepConfirm} from '@/lib/hooks/useTwoStepConfirm'
import {useRouter} from 'next/navigation'

import {grantSubscription, listManualGrants, listProducts, revokeSubscription} from '@/lib/api/subscriptionApi'
import {offeringTypeLabel, subscriptionSourceLabel, subscriptionStatusLabel} from '@/lib/subscription/displayLabels'
import type {
    SubscriptionGrant,
    SubscriptionProduct,
} from '@directwerk/api/types'

import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {isValidEmail} from '@directwerk/api/validation/input'


/**
 * Keeps an explicit product choice across reloads; only defaults when nothing valid is
 * selected. Otherwise the next grant silently targets the first product (#1420). A dropped
 * choice is surfaced instead of being retargeted silently.
 */
export function reconcileProductSelection(
    activeProducts: SubscriptionProduct[],
    current: string,
): {productId: string; notice: string | null} {
    const stillActive = activeProducts.some(
        (product) => String(product.id) === current,
    )
    return {
        productId: stillActive
            ? current
            : activeProducts[0]
              ? String(activeProducts[0].id)
              : '',
        notice:
            current !== '' && !stillActive
                ? 'Das gewählte Produkt ist nicht mehr aktiv. Bitte ein Produkt erneut wählen.'
                : null,
    }
}

const REVOCABLE_GRANT_STATUSES = new Set(['ACTIVE', 'PAST_DUE', 'INCOMPLETE'])
const GRANT_PAGE_SIZE = 100

function revocableGrants(grants: SubscriptionGrant[]): SubscriptionGrant[] {
    return grants
        .filter((grant) => REVOCABLE_GRANT_STATUSES.has(grant.status))
        .sort((left, right) => right.id - left.id)
}

export default function GrantsClient(): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.manage
    const router = useRouter()
    const authRedirect = useAuthRequired()
    const [products, setProducts] = useState<SubscriptionProduct[]>([])
    const [email, setEmail] = useState('')
    const [productId, setProductId] = useState('')
    const [productNotice, setProductNotice] = useState<string | null>(null)
    const productIdRef = useRef(productId)
    productIdRef.current = productId
    const [grants, setGrants] = useState<SubscriptionGrant[]>([])
    const [grantPage, setGrantPage] = useState(0)
    const [grantTotal, setGrantTotal] = useState(0)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [loadError, setLoadError] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [isBusy, setIsBusy] = useState(false)
    const {pending: pendingRevokeId, arm: armRevoke, reset: resetRevoke} = useTwoStepConfirm<number>()
    const [reloadToken, setReloadToken] = useState(0)
    const [emailError, setEmailError] = useState<string | null>(null)
    const {viewMode, setViewMode} = useListViewMode()
    const emailHelpId = useId()
    const productHelpId = useId()

    useEffect(() => {
        let active = true

        setIsLoading(true)
        setLoadError(null)
        Promise.all([
            listProducts(),
            listManualGrants(grantPage, GRANT_PAGE_SIZE),
        ])
            .then(([productResult, grantPageResult]) => {
                if (!active) {
                    return
                }
                const activeProducts = productResult.filter((product) => product.active)
                setProducts(activeProducts)
                const selection = reconcileProductSelection(
                    activeProducts,
                    productIdRef.current,
                )
                setProductNotice(selection.notice)
                setProductId(selection.productId)
                setGrants(revocableGrants(grantPageResult.content))
                setGrantTotal(grantPageResult.totalElements)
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
                        : 'Produkte konnten nicht geladen werden.',
                )
                setIsLoading(false)
            })

        return () => {
            active = false
        }
    }, [grantPage, reloadToken, router])

    async function handleGrant(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault()
        setIsBusy(true)
        setErrorMessage(null)
        setStatusMessage(null)
        setEmailError(null)

        const trimmedEmail = email.trim()
        if (!isValidEmail(trimmedEmail)) {
            setEmailError('Bitte eine gültige E-Mail-Adresse eingeben.')
            setIsBusy(false)
            return
        }

        const parsedProductId = Number.parseInt(productId, 10)
        if (!Number.isSafeInteger(parsedProductId) || parsedProductId < 1) {
            setErrorMessage('Bitte ein Produkt wählen.')
            setIsBusy(false)
            return
        }

        try {
            const grant = await grantSubscription( {
                email: trimmedEmail,
                productId: parsedProductId,
            })
            setStatusMessage(`Freigeschaltet: ${grant.email} → ${grant.productTitle}`)
            setEmail('')
            // Newest first: a fresh grant is on the first page.
            setGrantPage(0)
            setReloadToken((value) => value + 1)
        } catch (error) {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : 'Freischaltung fehlgeschlagen.',
            )
        } finally {
            setIsBusy(false)
        }
    }

    async function handleRevoke(grant: SubscriptionGrant): Promise<void> {
        // Issue #584: access removal is irreversible — require the same arm-then-confirm second
        // step as the subscribers and payments lists instead of acting on the first click.
        // A rebound MANUAL row with a recorded Stripe id also cancels the live subscription.
        if (!armRevoke(grant.id)) {
            setStatusMessage(
                grant.externalSubscriptionId !== null
                    ? 'Nochmal bestätigen: das Stripe-Abo wird gekündigt.'
                    : 'Nochmal bestätigen: der Zugang entfällt sofort.',
            )
            return
        }
        const subscriptionId = grant.id

        setIsBusy(true)
        setErrorMessage(null)
        setStatusMessage(null)

        try {
            const revoked = await revokeSubscription(subscriptionId)
            // The server filters revoked rows out of the list, so refetch the current page.
            setReloadToken((value) => value + 1)
            resetRevoke()
            setStatusMessage(`Widerrufen: ${revoked.email}`)
        } catch (error) {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : 'Widerruf fehlgeschlagen.',
            )
        } finally {
            setIsBusy(false)
            resetRevoke()
        }
    }

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader
                    eyebrow={m.subscriptionsEyebrow}
                    title={m.grantsTitle}
                    description={m.zugangManuellVergebenWiderrufenAktiveFreisc}
                />
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loadingShort}</p>
                <div className={style({display: 'grid', gap: 12})} aria-hidden="true">
                    <Skeleton className={style({height: 96, width: 'full', maxWidth: 576})} />
                    <Skeleton className={style({height: 80, width: 'full'})} />
                </div>
            </PageStack>
        )
    }

    const grantItems: EntityListViewItem[] = grants.map((grant) => ({
        id: grant.id,
        title: grant.email,
        description: `${grant.productTitle} · ${subscriptionSourceLabel(grant.source)}`,
        trailing: <Badge variant="secondary">{subscriptionStatusLabel(grant.status)}</Badge>,
        actions:
            grant.status === 'ACTIVE' ? (
                <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                    <Button
                        disabled={isBusy}
                        onClick={() => void handleRevoke(grant)}
                        size="sm"
                        type="button"
                        variant={pendingRevokeId === grant.id ? 'destructive' : 'outline'}
                    >
                        {pendingRevokeId === grant.id ? 'Wirklich widerrufen' : 'Widerrufen'}
                    </Button>
                    {pendingRevokeId === grant.id ? (
                        <Button
                            disabled={isBusy}
                            onClick={() => {
                                resetRevoke()
                                setStatusMessage(null)
                            }}
                            size="sm"
                            type="button"
                            variant="ghost"
                        >
                            {dict.common.cancel}
                        </Button>
                    ) : null}
                </div>
            ) : undefined,
    }))

    return (
        <PageStack>
            <PageHeader
                eyebrow={m.subscriptionsEyebrow}
                title={m.grantsTitle}
                description={m.zugangManuellVergebenWiderrufen}
                actions={
                    <LocaleButtonLink variant="outline" href={"/manage"}>
                        {m.toPayments}
                    </LocaleButtonLink>
                }
            />

            {products.length === 0 && loadError === null ? (
                <EmptyState
                    title={m.zuerstProduktAnlegen}
                    description={m.ohneAktivesAboProduktKannstNiemanden}
                    action={
                        <LocaleButtonLink href={"/manage/products/new"}>
                            {m.createProduct}
                        </LocaleButtonLink>
                    }
                />
            ) : null}

            {loadError !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{loadError}</AlertDescription>
                    <Button
                        className={style({marginTop: 12})}
                        onClick={() => setReloadToken((value) => value + 1)}
                        type="button"
                        variant="outline"
                    >
                        {dict.common.retry}
                    </Button>
                </Alert>
            ) : null}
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

            {products.length > 0 ? (
            <Card className={style({maxWidth: 576})}>
                <CardHeader>
                    <CardTitle>{m.neueFreischaltung}</CardTitle>
                    <CardDescription>
                        Die Person erhält sofort Zugang — ohne Zahlung. Ideal für Gäste und manuelle Ausnahmen.
                    </CardDescription>
                </CardHeader>
                <CardContent>
            <form className={style({display: 'grid', gap: 20})} onSubmit={(event) => void handleGrant(event)}>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="grant-email">E-Mail</Label>
                    <Input
                        aria-describedby={emailHelpId}
                        aria-invalid={emailError !== null}
                        autoComplete="email"
                        id="grant-email"
                        maxLength={254}
                        onChange={(event) => setEmail(event.target.value)}
                        required
                        type="email"
                        value={email}
                    />
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id={emailHelpId}>
                        An diese Adresse wird der Zugang geknüpft. Bereits registrierte Konten werden sofort freigeschaltet.
                    </p>
                    {emailError !== null ? (
                        <p className={style({fontSize: 'body-sm', color: 'negative'})} role="alert">{emailError}</p>
                    ) : null}
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="grant-product">Produkt</Label>
                    <SelectControl
                        aria-describedby={productHelpId}
                        id="grant-product"
                        onChange={(event) => {
                            setProductId(event.target.value)
                            setProductNotice(null)
                        }}
                        required
                        value={productId}
                    >
                        {products.length === 0 ? (
                            <option value="">Keine aktiven Produkte</option>
                        ) : null}
                        {products.map((product) => (
                            <option key={product.id} value={product.id}>
                                {product.title} ({offeringTypeLabel(product.offeringType)})
                            </option>
                        ))}
                    </SelectControl>
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})} id={productHelpId}>
                        Nur aktive Produkte. Stufen schließen alle niedrigeren Stufen ein; Pakete schalten nur ihre Regeln frei.
                    </p>
                    {productNotice !== null ? (
                        <p className={style({fontSize: 'body-sm', color: 'negative'})} role="alert">
                            {productNotice}
                        </p>
                    ) : null}
                </div>
                <div>
                <Button disabled={isBusy} type="submit">
                    {isBusy ? 'Arbeiten…' : 'Freischalten'}
                </Button>
                </div>
            </form>
                </CardContent>
            </Card>
            ) : null}

            {products.length > 0 ? (
            <section aria-labelledby="grants-list-heading" className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                <SectionHeader
                    id="grants-list-heading"
                    title={t(m.aktiveFreischaltungen, {'grants.length': grantTotal})}
                    description={t(m.grantsPageSummary, {
                        page: grantPage + 1,
                        shown: grants.length,
                        total: grantTotal,
                    })}
                />
            {grants.length > 0 ? (
                <EntityListSection
                    items={grantItems}
                    onViewModeChange={setViewMode}
                    showSelection={false}
                    viewMode={viewMode}
                />
            ) : (
                <EmptyState
                    title={m.keineFreischaltungen}
                    description={m.grantFirstHint}
                />
            )}
            <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                <Button
                    aria-label={m.vorherigeSeite}
                    disabled={grantPage === 0}
                    onClick={() => setGrantPage((current) => Math.max(0, current - 1))}
                    type="button"
                    variant="outline"
                >
                    {m.vorherigeSeite}
                </Button>
                <Button
                    aria-label={m.naechsteSeite}
                    disabled={(grantPage + 1) * GRANT_PAGE_SIZE >= grantTotal}
                    onClick={() => setGrantPage((current) => current + 1)}
                    type="button"
                    variant="outline"
                >
                    {m.naechsteSeite}
                </Button>
            </div>
            </section>
            ) : null}
        </PageStack>
    )
}

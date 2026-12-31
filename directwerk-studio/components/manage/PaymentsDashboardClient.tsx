'use client'
import LocaleButtonLink from '@/components/i18n/LocaleButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {t} from '@/lib/i18n/dictionary'
import {useRouter} from 'next/navigation'
import {useEffect, useMemo, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import EmptyState from '@directwerk/ui/components/empty-state'
import {EntityListSection} from '@directwerk/ui/components/entity-list-section'
import {Input} from '@directwerk/ui/components/input'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'
import StatCard from '@directwerk/ui/components/stat-card'
import {useListViewMode} from '@directwerk/ui/hooks/use-list-view-mode'

import SelectControl from '@/components/studio/SelectControl'
import {getBillingDashboard, revokeSubscription} from '@/lib/api/subscriptionApi'
import {
    subscriptionSourceLabel,
    subscriptionStatusLabel,
} from '@/lib/subscription/displayLabels'
import type {BillingDashboard, BillingMembership} from '@directwerk/api/types'
import {formatMoney} from '@directwerk/api/format'

import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {fuzzyFilter} from '@directwerk/ui/lib/fuzzy'
import {useTwoStepConfirm} from '@/lib/hooks/useTwoStepConfirm'

const REVOCABLE_STATUSES = new Set(['ACTIVE', 'PAST_DUE', 'INCOMPLETE'])

function stripeStatusLabel(
    status: string,
    labels: {
        connected: string
        restricted: string
        pending: string
        notConnected: string
    },
): string {
    switch (status) {
        case 'CONNECTED':
            return labels.connected
        case 'RESTRICTED':
            return labels.restricted
        case 'PENDING':
            return labels.pending
        case 'NOT_CONNECTED':
            return labels.notConnected
        default:
            return status
    }
}

function stripeStatusVariant(status: string): 'default' | 'secondary' | 'outline' | 'destructive' {
    switch (status) {
        case 'CONNECTED':
            return 'default'
        case 'RESTRICTED':
        case 'PENDING':
            return 'secondary'
        default:
            return 'outline'
    }
}

function formatDate(value: string | null, fallback: string): string {
    if (value === null) {
        return fallback
    }
    return value.slice(0, 10)
}

function canRevoke(row: BillingMembership): boolean {
    return REVOCABLE_STATUSES.has(row.status)
}

export default function PaymentsDashboardClient(): React.JSX.Element {
    const dict = useDictionary()
    const m = dict.manage
    const home = dict.shell.home
    const router = useRouter()
    const authRedirect = useAuthRequired()
    const stripeLabels = {
        connected: m.stripeConnected,
        restricted: home.statusRestricted,
        pending: home.statusSetupOpen,
        notConnected: home.statusNotConnected,
    }
    const [dashboard, setDashboard] = useState<BillingDashboard | null>(null)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)
    const [isBusy, setIsBusy] = useState(false)
    const {pending: pendingRevokeId, arm: armRevoke, reset: resetRevoke} = useTwoStepConfirm<number>()
    const [query, setQuery] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [appliedQuery, setAppliedQuery] = useState('')
    const [statusFilter, setStatusFilter] = useState('all')
    const [sourceFilter, setSourceFilter] = useState('all')
    const {viewMode, setViewMode} = useListViewMode()

    useEffect(() => {
        const trimmed = query.trim()
        if (trimmed === '') {
            setSearchQuery('')
            return
        }
        const handle = setTimeout(() => setSearchQuery(trimmed), 300)
        return () => clearTimeout(handle)
    }, [query])

    useEffect(() => {
        let active = true
        getBillingDashboard(searchQuery === '' ? undefined : searchQuery)
            .then((result) => {
                if (active) {
                    setDashboard(result)
                    setAppliedQuery(searchQuery)
                }
            })
            .catch((error: unknown) => {
                if (!active) {
                    return
                }
                if (authRedirect(error)) return
                setErrorMessage(
                    error instanceof Error
                        ? error.message
                        : m.zahlungsuebersichtKonnteGeladen,
                )
            })
        return () => {
            active = false
        }
    }, [authRedirect, m.zahlungsuebersichtKonnteGeladen, router, searchQuery])

    const visibleMemberships = useMemo(() => {
        if (dashboard === null) {
            return []
        }
        const scoped = dashboard.memberships.filter((row) => {
            if (statusFilter !== 'all' && row.status !== statusFilter) {
                return false
            }
            if (sourceFilter !== 'all' && row.source !== sourceFilter) {
                return false
            }
            return true
        })
        return fuzzyFilter(scoped, query, {keys: ['email', 'productTitle']})
    }, [dashboard, query, sourceFilter, statusFilter])

    async function reloadDashboard(): Promise<BillingDashboard> {
        const result = await getBillingDashboard(searchQuery === '' ? undefined : searchQuery)
        setDashboard(result)
        setAppliedQuery(searchQuery)
        return result
    }

    async function handleRetry(): Promise<void> {
        setErrorMessage(null)
        try {
            await reloadDashboard()
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : m.zahlungsuebersichtKonnteGeladen,
            )
        }
    }

    const hasActiveFilters = query.trim().length > 0 || statusFilter !== 'all' || sourceFilter !== 'all'
    const searchActive =
        query.trim() !== '' || searchQuery !== '' || appliedQuery !== ''

    function resetFilters(): void {
        setQuery('')
        setStatusFilter('all')
        setSourceFilter('all')
    }

    async function handleRevoke(row: BillingMembership): Promise<void> {
        if (!armRevoke(row.id)) {
            setStatusMessage(
                row.externalSubscriptionId !== null
                    ? m.nochmalBestaetigenStripeAboGekuendigtZugang
                    : m.nochmalBestaetigenZugangEntfaelltSofort,
            )
            return
        }

        setIsBusy(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            const revoked = await revokeSubscription( row.id)
            resetRevoke()
            setStatusMessage(t(m.zugangBeendet, {'revoked.email': revoked.email}))
            // The revocation already happened; a failed refresh must not be
            // reported as a failed revocation (and must not invite a retry).
            try {
                await reloadDashboard()
            } catch (error: unknown) {
                if (authRedirect(error)) return
                setErrorMessage(dict.manage.zahlungsuebersichtKonnteGeladen)
            }
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : m.widerrufFehlgeschlagen,
            )
        } finally {
            setIsBusy(false)
            resetRevoke()
        }
    }

    return (
        <PageStack>
            <PageHeader
                actions={
                    <LocaleButtonLink size="lg" href={"/settings/stripe"}>
                        Stripe
                    </LocaleButtonLink>
                }
                description={m.uebersichtAktiveMitgliederZahlungsrueckstaend}
                eyebrow={m.subscriptionsEyebrow}
                title={m.zahlungenMitgliedschaften}
            />

            {errorMessage !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>
                        {errorMessage}{' '}
                        <Button onClick={() => void handleRetry()} size="sm" type="button" variant="outline">
                            {dict.common.retryShort}
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : null}
            {statusMessage !== null ? (
                <Alert role="status">
                    <AlertDescription>{statusMessage}</AlertDescription>
                </Alert>
            ) : null}
            {dashboard === null && errorMessage === null ? (
                <div className={style({display: 'flex', flexDirection: 'column', gap: 16})} aria-busy="true">
                    <p className={style({font: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loadingShort}</p>
                    <div className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)'}})} aria-hidden="true">
                        {[0, 1, 2].map((index) => (
                            <Skeleton className={style({height: 112, width: 'full'})} key={index} />
                        ))}
                    </div>
                </div>
            ) : null}

            {dashboard !== null ? (
                <>
                    <Card>
                        <CardHeader>
                            <CardTitle>
                                <span className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})}>
                                    Stripe
                                    <Badge variant={stripeStatusVariant(dashboard.stripe.status)}>
                                        {stripeStatusLabel(dashboard.stripe.status, stripeLabels)}
                                    </Badge>
                                </span>
                            </CardTitle>
                            <CardDescription>{dashboard.stripe.message}</CardDescription>
                        </CardHeader>
                        <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 12})}>
                        <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                            {t(m.zahlungenMoeglichWert, {value: dashboard.stripe.chargesEnabled ? dict.common.yes : dict.common.no})}
                            {' · '}
                            {t(m.auszahlungenMoeglichWert, {value: dashboard.stripe.payoutsEnabled ? dict.common.yes : dict.common.no})}
                        </p>
                        <p className={style({font: 'ui-xs', color: 'neutral-subdued'})}>
                            {m.stripeCheckoutHinweis}
                        </p>
                        {dashboard.stripe.status !== 'CONNECTED' ? (
                            <p>
                                <LocaleButtonLink href={"/settings/stripe"}>
                                    {dict.settings.stripeVerbinden}
                                </LocaleButtonLink>
                            </p>
                        ) : null}
                        </CardContent>
                    </Card>

                    <section aria-labelledby="billing-stats-heading" className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                        <SectionHeader
                            id="billing-stats-heading"
                            title={m.kennzahlen}
                            description={m.aktiveZugaengeZahlungsrueckstaendeGeschaetzte}
                        />
                    <ul className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', sm: 'repeat(2, 1fr)', lg: 'repeat(3, 1fr)'}})}>
                        <li>
                            <StatCard
                                hint={m.aktiveAbonnements}
                                label={m.mitgliedschaftenLabel}
                                value={dashboard.stats.activeSubscriptions}
                            />
                        </li>
                        <li>
                            <StatCard
                                hint={m.eindeutigeKontenMitZugang}
                                label={m.aktiveMitglieder}
                                value={dashboard.stats.uniqueActiveMembers}
                            />
                        </li>
                        <li>
                            <StatCard
                                hint={m.stripeKaeufeVsManuelleFreischaltungen}
                                label={m.bezahltFreischaltungLabel}
                                value={`${dashboard.stats.activePaidSubscriptions} / ${dashboard.stats.activeGrantSubscriptions}`}
                            />
                        </li>
                        <li>
                            <StatCard
                                hint={m.summeAllerAktivenPreiseMonatGerechnet}
                                label={dict.manage.geschaetzterMonatswert}
                                value={dashboard.stats.monthlyTotals.length === 0
                                    ? '–'
                                    : dashboard.stats.monthlyTotals
                                          .map((total) => formatMoney(total.amountCents, total.currency))
                                          .join(" · ")}
                            />
                        </li>
                        <li>
                            <StatCard
                                hint={m.benoetigenAufmerksamkeitZahlungFehlgeschlagen}
                                label={dict.manage.zahlungsrueckstand}
                                value={dashboard.stats.pastDueSubscriptions}
                            />
                        </li>
                        <li>
                            <StatCard
                                hint={m.neueZugaengeVsBeendeteZugaenge}
                                label={m.diesenMonat}
                                value={`+${dashboard.stats.newThisMonth} / −${dashboard.stats.canceledThisMonth}`}
                            />
                        </li>
                    </ul>
                    </section>

                    <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                        <LocaleButtonLink variant="outline" href={"/manage/products"}>
                            {m.productsTitle}
                        </LocaleButtonLink>
                        <LocaleButtonLink variant="outline" href={"/manage/grants"}>
                            {m.grantsTitle}
                        </LocaleButtonLink>
                        <LocaleButtonLink variant="outline" href={"/manage/subscribers"}>
                            {m.subscribersTitle}
                        </LocaleButtonLink>
                    </div>

                    {dashboard.memberships.length === 0 && !searchActive ? (
                        <EmptyState
                            title={m.keineMitgliedschaften}
                            description={m.legeProduktPreisVerbindeStripeVergebe}
                            action={
                                <LocaleButtonLink href={"/manage/products/new"}>
                                    {m.createProduct}
                                </LocaleButtonLink>
                            }
                        />
                    ) : (
                        <section aria-labelledby="memberships-heading" className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
                            {dashboard.stats.totalMemberships > dashboard.memberships.length ? (
                                <Alert>
                                    <AlertDescription>
                                        {t(m.paginationHinweis, {
                                            shown: dashboard.memberships.length,
                                            total: dashboard.stats.totalMemberships,
                                        })}{' '}
                                        <LocaleLink className="dw-link" href="/manage/subscribers">
                                            {m.alleMitgliederDurchsuchen}
                                        </LocaleLink>
                                    </AlertDescription>
                                </Alert>
                            ) : null}
                            <SectionHeader
                                id="memberships-heading"
                                title={t(m.mitgliedschaften, {
                                    'dashboard.memberships.length': dashboard.memberships.length,
                                })}
                                description={m.sucheEMailProduktWiderrufEines}
                                action={
                                    hasActiveFilters ? (
                                        <Button onClick={resetFilters} size="sm" type="button" variant="ghost">
                                            {m.resetFilters}
                                        </Button>
                                    ) : undefined
                                }
                            />
                            <div className={style({display: 'grid', gap: 12, gridTemplateColumns: {default: 'auto', md: 'repeat(3, 1fr)'}})}>
                                <label className={style({display: 'grid', gap: 8, font: 'body-sm', fontWeight: 'medium'})} htmlFor="membership-search">
                                    {m.searchLabel}
                                    <Input
                                        id="membership-search"
                                        onChange={(event) => setQuery(event.target.value)}
                                        placeholder={m.emailOrProduct}
                                        type="search"
                                        value={query}
                                    />
                                </label>
                                <label className={style({display: 'grid', gap: 8, font: 'body-sm', fontWeight: 'medium'})} htmlFor="membership-status">
                                    {m.statusLabel}
                                    <SelectControl
                                        id="membership-status"
                                        onChange={(event) => setStatusFilter(event.target.value)}
                                        value={statusFilter}
                                    >
                                        <option value="all">{dict.common.all}</option>
                                        <option value="ACTIVE">{dict.common.active}</option>
                                        <option value="PAST_DUE">{m.zahlungsrueckstand}</option>
                                        <option value="INCOMPLETE">{m.unvollstaendig}</option>
                                        <option value="CANCELED">{m.gekuendigt}</option>
                                        <option value="EXPIRED">{m.abgelaufen}</option>
                                    </SelectControl>
                                </label>
                                <label className={style({display: 'grid', gap: 8, font: 'body-sm', fontWeight: 'medium'})} htmlFor="membership-source">
                                    {m.sourceLabel}
                                    <SelectControl
                                        id="membership-source"
                                        onChange={(event) => setSourceFilter(event.target.value)}
                                        value={sourceFilter}
                                    >
                                        <option value="all">{dict.common.all}</option>
                                        <option value="STRIPE">Stripe</option>
                                        <option value="MANUAL">{m.grantsTitle}</option>
                                    </SelectControl>
                                </label>
                            </div>
                            <p className={style({font: 'body-sm', color: 'neutral-subdued'})}>
                                {t(m.angezeigtVon, {
                                    shown: visibleMemberships.length,
                                    total: dashboard.memberships.length,
                                })}
                                {dashboard.stats.totalMemberships > dashboard.memberships.length
                                    ? ` · ${t(m.insgesamtAnzahl, {total: dashboard.stats.totalMemberships})}`
                                    : ''}
                            </p>
                            {visibleMemberships.length === 0 ? (
                                <EmptyState
                                    title={m.keineMitgliedschaftenDiesenFilter}
                                    description={m.passeSucheStatusQuelleWeitereEintraege}
                                    action={
                                        <Button onClick={resetFilters} type="button" variant="outline">
                                            {m.resetFilters}
                                        </Button>
                                    }
                                />
                            ) : (
                                <EntityListSection
                                    items={visibleMemberships.map((row) => ({
                                        id: row.id,
                                        title: row.email,
                                        description: `${row.productTitle} · ${subscriptionStatusLabel(row.status, dict.common.labels)} · ${subscriptionSourceLabel(row.source, dict.common.labels)}`,
                                        descriptions: [
                                            row.startedAt !== null
                                                ? `${t(m.abDatum, {date: formatDate(row.startedAt, m.unbefristet)})} · ${
                                                      row.endsAt !== null
                                                          ? t(m.bis, {date: formatDate(row.endsAt, m.unbefristet)})
                                                          : m.unbefristet
                                                  }`
                                                : row.endsAt !== null
                                                  ? t(m.bis, {date: formatDate(row.endsAt, m.unbefristet)})
                                                  : m.unbefristet,
                                        ],
                                        actions: canRevoke(row) ? (
                                            <div className={style({display: 'flex', flexShrink: 0, flexWrap: 'wrap', gap: 8})}>
                                                <Button
                                                    disabled={isBusy}
                                                    onClick={() => {
                                                        void handleRevoke(row)
                                                    }}
                                                    type="button"
                                                    variant={
                                                        pendingRevokeId === row.id
                                                            ? 'destructive'
                                                            : 'outline'
                                                    }
                                                >
                                                    {pendingRevokeId === row.id
                                                        ? m.wirklichBeenden
                                                        : m.zugangBeenden}
                                                </Button>
                                                {pendingRevokeId === row.id ? (
                                                    <Button
                                                        disabled={isBusy}
                                                        onClick={() => {
                                                            resetRevoke()
                                                            setStatusMessage(null)
                                                        }}
                                                        type="button"
                                                        variant="ghost"
                                                    >
                                                        {dict.common.cancel}
                                                    </Button>
                                                ) : null}
                                            </div>
                                        ) : undefined,
                                    }))}
                                    onViewModeChange={setViewMode}
                                    showSelection={false}
                                    viewMode={viewMode}
                                />
                            )}
                        </section>
                    )}
                </>
            ) : null}
        </PageStack>
    )
}

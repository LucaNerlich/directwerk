'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import {EntityListView} from '@directwerk/ui/components/entity-list-view'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'
import SectionHeader from '@directwerk/ui/components/section-header'
import {Skeleton} from '@directwerk/ui/components/skeleton'

import {useCallback, useEffect, useState} from 'react'
import {useRouter} from 'next/navigation'

import {useLocalizedPath} from '@/components/i18n/useLocalizedPath'

import {getStripeStatus, startStripeOnboard} from '@/lib/api/subscriptionApi'
import type {StripeStatus} from '@directwerk/api/types'

import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {safeLinkHref} from '@/lib/url/safeUrl'
import {useDictionary} from '@/components/i18n/LocaleProvider'

function stripeStatusLabel(
    status: string,
    labels: {connected: string; restricted: string; pending: string; notConnected: string},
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

export default function StripeSettingsClient(): React.JSX.Element {
    const dict = useDictionary()
    const s = dict.settings
    const router = useRouter()
    const localize = useLocalizedPath()
    const authRedirect = useAuthRequired()
    const [status, setStatus] = useState<StripeStatus | null>(null)
    const [errorMessage, setErrorMessage] = useState<string | null>(null)
    const [statusMessage, setStatusMessage] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [isBusy, setIsBusy] = useState(false)

    const loadStatus = useCallback(async (): Promise<void> => {
        setIsLoading(true)
        setErrorMessage(null)
        try {
            const result = await getStripeStatus()
            setStatus(result)
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setErrorMessage(
                error instanceof Error ? error.message : s.stripeStatusKonnteGeladen,
            )
        } finally {
            setIsLoading(false)
        }
    }, [router])

    useEffect(() => {
        void loadStatus()
    }, [loadStatus])

    async function handleOnboard(): Promise<void> {
        setIsBusy(true)
        setErrorMessage(null)
        setStatusMessage(null)
        try {
            const origin = window.location.origin
            const url = await startStripeOnboard(
                `${origin}${localize('/settings/stripe?onboard=return')}`,
                `${origin}${localize('/settings/stripe?onboard=refresh')}`,
            )
            if (safeLinkHref(url) === null) {
                throw new Error(s.stripeOnboardingVerfuegbar)
            }
            window.location.assign(url)
        } catch (error: unknown) {
            if (authRedirect(error)) return
            setStatusMessage(
                error instanceof Error ? error.message : s.stripeOnboardingVerfuegbar,
            )
            setIsBusy(false)
        }
    }

    if (isLoading) {
        return (
            <PageStack>
                <PageHeader
                    eyebrow={dict.nav.verwaltung.settings}
                    title="Stripe"
                    description={dict.settings.verbindeStripeKontoDamitHoererinnenHoerer}
                />
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">{dict.common.loading}</p>
                <Skeleton className={style({height: 160, width: 'full', maxWidth: 672})} />
            </PageStack>
        )
    }

    const connected = status?.status === 'CONNECTED'
    const moduleBlocked = status?.moduleEnabled === false
    const statusLabels = {
        connected: s.verbunden,
        restricted: dict.shell.home.statusRestricted,
        pending: dict.shell.home.statusSetupOpen,
        notConnected: dict.shell.home.statusNotConnected,
    }

    const statusItems =
        status === null
            ? []
            : [
                  {
                      id: 'status',
                      title: s.verbindungsstatus,
                      description: status.message,
                      trailing: (
                          <Badge variant={connected ? 'default' : 'outline'}>
                              {stripeStatusLabel(status.status, statusLabels)}
                          </Badge>
                      ),
                  },
                  {
                      id: 'charges',
                      title: s.zahlungenMoeglich,
                      description: s.checkoutZahlungenAnnehmen,
                      trailing: <Badge variant={status.chargesEnabled ? 'default' : 'outline'}>{status.chargesEnabled ? dict.common.yes : dict.common.no}</Badge>,
                  },
                  {
                      id: 'payouts',
                      title: s.auszahlungenMoeglich,
                      description: s.stripeGeldBankkontoAuszahlen,
                      trailing: <Badge variant={status.payoutsEnabled ? 'default' : 'outline'}>{status.payoutsEnabled ? dict.common.yes : dict.common.no}</Badge>,
                  },
                  {
                      id: 'module',
                      title: s.modulStripeBilling,
                      description: s.diesenMandantenAktivSeinSonstBleibt,
                      trailing: (
                          <Badge variant={status.moduleEnabled ? 'default' : 'destructive'}>
                              {status.moduleEnabled ? dict.common.active : s.notActive}
                          </Badge>
                      ),
                  },
              ]

    return (
        <PageStack>
            <PageHeader
                eyebrow={dict.nav.verwaltung.settings}
                title="Stripe"
                description={dict.settings.verbindeStripeKontoDamitHoererinnenHoerer}
            />

            {errorMessage !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>
                        {errorMessage}{' '}
                        <Button onClick={() => void loadStatus()} size="sm" type="button" variant="outline">
                            {dict.common.retryShort}
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : null}

            {statusItems.length > 0 ? (
                <section aria-labelledby="stripe-status-heading" className={style({display: 'flex', maxWidth: 672, flexDirection: 'column', gap: 16})}>
                    <SectionHeader
                        id="stripe-status-heading"
                        title={s.verbindungsstatus}
                        description={dict.settings.erstWennZahlungenMoeglichKaeufeCheckout}
                    />
                <EntityListView items={statusItems} viewMode="list" />
                </section>
            ) : null}

            {moduleBlocked ? (
                <Alert variant="destructive">
                    <AlertDescription>
                        {s.modulStripeInaktivHinweis}
                    </AlertDescription>
                </Alert>
            ) : (
                <Card className={style({maxWidth: 672})}>
                    <CardHeader>
                        <CardTitle>{connected ? s.stripeKontoVerwalten : s.stripeVerbinden}</CardTitle>
                        <CardDescription>
                            {connected
                                ? s.aktualisiereKontodatenHinterlegteBankverbindu
                                : s.wirstStripeWeitergeleitetKontoVerknuepfen}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className={style({display: 'grid', gap: 16})}>
            <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                {s.stripeAktionscodesHinweis}
            </p>

            {statusMessage !== null ? (
                <Alert role="status">
                    <AlertDescription>{statusMessage}</AlertDescription>
                </Alert>
            ) : null}

            <div>
            <Button
                disabled={isBusy || moduleBlocked}
                onClick={() => {
                    void handleOnboard()
                }}
                type="button"
            >
                {isBusy ? s.opening : connected ? s.stripeKontoAktualisieren : s.stripeVerbinden}
            </Button>
            </div>
                    </CardContent>
                </Card>
            )}
        </PageStack>
    )
}

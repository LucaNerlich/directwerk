'use client'
import ButtonLink from '@/components/ButtonLink'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'
import {useRouter, useSearchParams} from 'next/navigation'
import {Suspense, useEffect, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'

import PrivateFeedOnboarding from '@/components/PrivateFeedOnboarding'
import {getAccess, listMySubscriptions} from '@/lib/api/client'
import {AUTH_REQUIRED} from '@directwerk/api/constants'
import type {Access, SubscriptionSummary} from '@directwerk/api/types'
import {getWebClientTenantHost} from '@/lib/tenant/clientHost'
import {userFacingBillingError} from '@/lib/billing/userFacingBillingError'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'
import {useSiteConfig} from '@/lib/site/SiteConfigProvider'

const POLL_MS = 2000
const MAX_ATTEMPTS = 30
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/

function hasGrantedAccess(
    access: Access | null,
    subscriptions: SubscriptionSummary[],
): boolean {
    if (access !== null && access.maxLevelSortOrder !== null) {
        return true
    }
    if (access !== null && access.activeLevels.length > 0) {
        return true
    }
    return subscriptions.some((item) => item.status === 'ACTIVE')
}

function CheckoutSuccessContent(): React.JSX.Element {
    const router = useRouter()
    const lang = useLocale()
    const {billing, common, errors, nav} = useDictionary()
    const siteConfig = useSiteConfig()
    const searchParams = useSearchParams()
    const sessionParam = searchParams.get('session_id') ?? ''
    const sessionId = SESSION_ID_PATTERN.test(sessionParam) ? sessionParam : null
    const [phase, setPhase] = useState<'checking' | 'ready' | 'waiting'>('checking')
    const [error, setError] = useState<string | null>(null)
    const [subscriptions, setSubscriptions] = useState<SubscriptionSummary[]>([])
    const [round, setRound] = useState(0)
    const showPrivateFeedOnboarding =
        phase === 'ready' &&
        (siteConfig?.enabledModules.includes('SUBSCRIPTION') ?? false) &&
        ((siteConfig?.enabledModules.includes('PODCAST_RSS') ?? false) ||
            (siteConfig?.enabledModules.includes('ARTICLE_RSS') ?? false))

    useEffect(() => {
        let cancelled = false
        let attempts = 0
        let timer: ReturnType<typeof setTimeout> | undefined

        async function poll(): Promise<void> {
            try {
                const tenantHost = getWebClientTenantHost()
                const [accessResponse, subscriptionList] = await Promise.all([
                    getAccess(),
                    listMySubscriptions(tenantHost),
                ])
                if (cancelled) {
                    return
                }
                setSubscriptions(subscriptionList)
                setError(null)
                if (hasGrantedAccess(accessResponse.data, subscriptionList)) {
                    setPhase('ready')
                    return
                }
            } catch (pollError: unknown) {
                if (cancelled) {
                    return
                }
                if (
                    pollError instanceof Error &&
                    pollError.message === AUTH_REQUIRED
                ) {
                    router.replace(localizedPath(lang, '/login'))
                    return
                }
                setError(userFacingBillingError(pollError, 'checkout', errors))
            }

            attempts += 1
            if (attempts >= MAX_ATTEMPTS) {
                if (!cancelled) {
                    setPhase('waiting')
                }
                return
            }
            timer = setTimeout(() => {
                void poll()
            }, POLL_MS)
        }

        setPhase('checking')
        void poll()
        return () => {
            cancelled = true
            if (timer !== undefined) {
                clearTimeout(timer)
            }
        }
    }, [errors, lang, round, router])

    function retry(): void {
        setError(null)
        setPhase('checking')
        setRound((current) => current + 1)
    }

    const activeSubscriptions = subscriptions.filter(
        (item) => item.status === 'ACTIVE',
    )

    return (
        <PageStack className="dw-page-container">
            <PageHeader
                title={billing.successTitle}
                description={
                    phase === 'ready'
                        ? billing.successDescReady
                        : phase === 'waiting'
                          ? billing.successDescWaiting
                          : billing.successDescChecking
                }
            />
            <div role="status" aria-live="polite" aria-busy={phase === 'checking'} className={style({maxWidth: 576, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 'body-sm', color: 'neutral-subdued'})}>
                {phase === 'checking' ? (
                    <p className={style({display: 'flex', alignItems: 'center', gap: 8, fontWeight: 'medium', color: 'neutral'})}>
                        <span
                            aria-hidden="true"
                            className={style({size: 16, flexShrink: 0, borderRadius: 'full', borderWidth: 2, borderStyle: 'solid', borderColor: 'gray-300'}) + ' dw-spinner'}
                        />
                        {billing.successChecking}
                    </p>
                ) : null}
                <p>
                    {phase === 'ready'
                        ? billing.successBodyReady
                        : billing.successBodyPending}
                </p>
                {sessionId !== null ? (
                    <p>
                        {billing.orderReference}{' '}
                        <code className={style({borderRadius: 'default', backgroundColor: 'neutral-subtle', paddingX: 4, paddingY: 2, fontFamily: 'code', fontSize: 'ui-xs', color: 'neutral'})}>
                            {sessionId.slice(0, 16)}…
                        </code>
                    </p>
                ) : null}
                {phase === 'ready' && activeSubscriptions.length > 0 ? (
                    <ul className={style({listStyleType: 'disc', display: 'flex', flexDirection: 'column', gap: 4, paddingStart: 20, color: 'neutral'})}>
                        {activeSubscriptions.map((item) => (
                            <li key={item.id}>
                                {item.productTitle}
                                {item.source.length > 0 ? ` (${item.source})` : null}
                            </li>
                        ))}
                    </ul>
                ) : null}
            </div>
            {error !== null ? (
                <Alert variant="destructive" role="alert">
                    <AlertDescription className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 12, alignItems: {sm: 'center'}, justifyContent: {sm: 'space-between'}})}>
                        <span>{error}</span>
                        <Button type="button" variant="outline" size="sm" onClick={retry}>
                            {common.retryCheck}
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : null}
            {phase === 'waiting' ? (
                <Alert role="status">
                    <AlertDescription className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 12, alignItems: {sm: 'center'}, justifyContent: {sm: 'space-between'}})}>
                        <span>{billing.successWaitingAlert}</span>
                        <Button type="button" variant="outline" size="sm" onClick={retry}>
                            {common.retryCheck}
                        </Button>
                    </AlertDescription>
                </Alert>
            ) : null}
            {showPrivateFeedOnboarding ? (
                <PrivateFeedOnboarding enabled variant="full" />
            ) : null}
            <div className={style({display: 'flex', flexWrap: 'wrap', gap: 12})}>
                {showPrivateFeedOnboarding ? (
                    <ButtonLink href={localizedPath(lang, '/feeds?setup=1')}>
                        {billing.successOpenFeeds}
                    </ButtonLink>
                ) : null}
                <ButtonLink href={localizedPath(lang, '/account')} variant={showPrivateFeedOnboarding ? 'outline' : 'default'}>
                    {nav.toAccount}
                </ButtonLink>
                <ButtonLink href={localizedPath(lang, '/downloads')} variant={'outline'}>
                    {nav.downloads}
                </ButtonLink>
            </div>
        </PageStack>
    )
}

export default function CheckoutSuccessPage(): React.JSX.Element {
    const {billing, common} = useDictionary()
    return (
        <Suspense
            fallback={
                <PageStack className="dw-page-container">
                    <PageHeader
                        title={billing.successTitle}
                        description={billing.successDescChecking}
                    />
                    <p role="status" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>
                        {common.checking}
                    </p>
                </PageStack>
            }
        >
            <CheckoutSuccessContent />
        </Suspense>
    )
}

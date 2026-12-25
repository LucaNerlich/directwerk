'use client'

import {useSiteConfig} from '@/lib/site/SiteConfigProvider'

import {useRouter} from 'next/navigation'
import {useCallback, useEffect, useState} from 'react'

import {
    createPortalSession,
    getAccess,
    getMe,
    getNotificationPreferences,
    listMySubscriptions,
    redeemAccessCode,
    updateNotificationPreferences,
} from '@/lib/api/client'
import {AUTH_REQUIRED} from '@directwerk/api/constants'
import {apiErrorCode} from '@directwerk/api/envelope'
import type {Access, Me, SubscriptionSummary} from '@directwerk/api/types'
import {getWebClientTenantHost} from '@/lib/tenant/clientHost'
import {userFacingBillingError} from '@/lib/billing/userFacingBillingError'
import {formatPublishedAt} from '@/lib/format/dateTime'
import type {Dictionary} from '@/lib/i18n/dictionary'
import {interpolate} from '@/lib/i18n/interpolate'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'

export interface AccountDashboardState {
    me: Me | null
    access: Access | null
    subscriptions: SubscriptionSummary[]
    emailNotificationsEnabled: boolean | null
    emailNotifyAvailable: boolean
    error: string | null
    isLoading: boolean
    prefsMessage: string | null
    prefsMessageKind: 'success' | 'error' | null
    prefsBusy: boolean
    portalMessage: string | null
    portalBusy: boolean
    redeemMessage: string | null
    redeemMessageKind: 'success' | 'error' | null
    redeemBusy: boolean
    handleToggleNotifications: (nextValue: boolean) => Promise<void>
    handlePortal: () => Promise<void>
    handleRedeemAccessCode: (code: string) => Promise<boolean>
}

/**
 * Loads the signed-in account's profile, access, notification preferences, and
 * module-gated subscriptions. Authentication failures redirect to login; the
 * returned handlers persist notification changes and open the billing portal.
 */
export function useAccountDashboard(): AccountDashboardState {
    const router = useRouter()
    const lang = useLocale()
    const dictionary = useDictionary()
    const {errors} = dictionary
    const [me, setMe] = useState<Me | null>(null)
    const [access, setAccess] = useState<Access | null>(null)
    const [subscriptions, setSubscriptions] = useState<SubscriptionSummary[]>([])
    const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState<
        boolean | null
    >(null)
    const [emailNotifyAvailable, setEmailNotifyAvailable] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [isLoading, setIsLoading] = useState(true)
    const [prefsMessage, setPrefsMessage] = useState<string | null>(null)
    const [prefsMessageKind, setPrefsMessageKind] = useState<
        'success' | 'error' | null
    >(null)
    const [prefsBusy, setPrefsBusy] = useState(false)
    const [portalMessage, setPortalMessage] = useState<string | null>(null)
    const [portalBusy, setPortalBusy] = useState(false)
    const [redeemMessage, setRedeemMessage] = useState<string | null>(null)
    const [redeemMessageKind, setRedeemMessageKind] = useState<
        'success' | 'error' | null
    >(null)
    const [redeemBusy, setRedeemBusy] = useState(false)

    const siteConfig = useSiteConfig()

    useEffect(() => {
        let isCurrent = true
        const tenantHost = getWebClientTenantHost()
        // Issue #434: the site config comes from SiteConfigProvider instead of a fourth request.
        // Subscriptions only need the module gate (already in context), so load
        // them in parallel with me/access/prefs instead of after (#861).
        const subscriptionPromise: Promise<SubscriptionSummary[]> =
            siteConfig.enabledModules.includes('SUBSCRIPTION')
                ? listMySubscriptions(tenantHost)
                : Promise.resolve([])

        Promise.all([
            getMe(),
            getAccess(),
            getNotificationPreferences(),
            subscriptionPromise,
        ])
            .then(([meResponse, accessResponse, prefs, subscriptionList]) => {
                return {
                    meResponse,
                    accessResponse,
                    prefs,
                    subscriptionList,
                }
            })
            .then(({meResponse, accessResponse, prefs, subscriptionList}) => {
                if (isCurrent) {
                    setMe(meResponse.data)
                    setAccess(accessResponse.data)
                    setEmailNotificationsEnabled(prefs.emailNotificationsEnabled)
                    setEmailNotifyAvailable(prefs.emailNotifyAvailable)
                    setSubscriptions(subscriptionList)
                    setError(null)
                }
            })
            .catch((requestError: unknown) => {
                if (!isCurrent) {
                    return
                }

                if (
                    requestError instanceof Error &&
                    requestError.message === AUTH_REQUIRED
                ) {
                    router.replace(localizedPath(lang, '/login'))
                    return
                }

                setError(userFacingBillingError(requestError, 'account', errors))
            })
            .finally(() => {
                if (isCurrent) {
                    setIsLoading(false)
                }
            })

        return () => {
            isCurrent = false
        }
    }, [errors, lang, router])

    const handleToggleNotifications = useCallback(async (nextValue: boolean) => {
        if (!emailNotifyAvailable && nextValue) {
            return
        }
        setPrefsBusy(true)
        setPrefsMessage(null)
        setPrefsMessageKind(null)
        try {
            const result = await updateNotificationPreferences(
                nextValue,
            )
            setEmailNotificationsEnabled(result.emailNotificationsEnabled)
            setPrefsMessage(dictionary.account.notificationsSaved)
            setPrefsMessageKind('success')
        } catch (requestError: unknown) {
            if (
                requestError instanceof Error &&
                requestError.message === AUTH_REQUIRED
            ) {
                router.replace(localizedPath(lang, '/login'))
                return
            }
            setPrefsMessage(userFacingBillingError(requestError, 'preferences', errors))
            setPrefsMessageKind('error')
        } finally {
            setPrefsBusy(false)
        }
    }, [dictionary.account.notificationsSaved, emailNotifyAvailable, errors, lang, router])

    const handlePortal = useCallback(async () => {
        setPortalBusy(true)
        setPortalMessage(null)
        try {
            const returnUrl = `${window.location.origin}${localizedPath(lang, '/account')}`
            const portalUrl = await createPortalSession(
                getWebClientTenantHost(),
                returnUrl,
            )
            if (portalUrl === null) {
                setPortalMessage(errors.portalUnavailable)
                return
            }
            window.location.assign(portalUrl)
        } catch (requestError: unknown) {
            if (
                requestError instanceof Error &&
                requestError.message === AUTH_REQUIRED
            ) {
                router.replace(localizedPath(lang, '/login'))
                return
            }
            setPortalMessage(userFacingBillingError(requestError, 'portal', errors))
        } finally {
            setPortalBusy(false)
        }
    }, [errors, lang, router])

    const handleRedeemAccessCode = useCallback(async (code: string): Promise<boolean> => {
        setRedeemBusy(true)
        setRedeemMessage(null)
        setRedeemMessageKind(null)
        const tenantHost = getWebClientTenantHost()
        try {
            const result = await redeemAccessCode(tenantHost, code.trim())
            setRedeemMessage(
                interpolate(dictionary.account.redeemSuccess, {
                    product: result.productTitle,
                    date: formatPublishedAt(result.accessUntil, lang, dictionary.format),
                }),
            )
            setRedeemMessageKind('success')
            try {
                const [accessResponse, subscriptionList] = await Promise.all([
                    getAccess(),
                    listMySubscriptions(tenantHost),
                ])
                setAccess(accessResponse.data)
                setSubscriptions(subscriptionList)
            } catch {
                // Redemption already consumed the code; keep success state if refresh fails.
            }
            return true
        } catch (requestError: unknown) {
            if (
                requestError instanceof Error &&
                requestError.message === AUTH_REQUIRED
            ) {
                router.replace(localizedPath(lang, '/login'))
                return false
            }
            setRedeemMessage(redeemErrorMessage(requestError, dictionary.account))
            setRedeemMessageKind('error')
            return false
        } finally {
            setRedeemBusy(false)
        }
    }, [dictionary.account, dictionary.format, lang, router])

    return {
        me,
        access,
        subscriptions,
        emailNotificationsEnabled,
        emailNotifyAvailable,
        error,
        isLoading,
        prefsMessage,
        prefsMessageKind,
        prefsBusy,
        portalMessage,
        portalBusy,
        redeemMessage,
        redeemMessageKind,
        redeemBusy,
        handleToggleNotifications,
        handlePortal,
        handleRedeemAccessCode,
    }
}

function redeemErrorMessage(error: unknown, account: Dictionary['account']): string {
    switch (apiErrorCode(error)) {
        case 'ACCESS_CODE_INVALID':
            return account.redeemErrorInvalid
        case 'ACCESS_CODE_ALREADY_REDEEMED':
            return account.redeemErrorUsed
        case 'ACCESS_CODE_ALREADY_ACTIVE':
            return account.redeemErrorActive
        case 'ACCESS_CODE_PRODUCT_INACTIVE':
        case 'ACCESS_CODE_BILLING_CONFLICT':
            return account.redeemErrorUnavailable
        default:
            return account.redeemErrorGeneral
    }
}

'use client'

import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import OpenIn from '@react-spectrum/s2/icons/OpenIn'
import {LinkButton} from '@react-spectrum/s2/LinkButton'
import {useRouter} from 'next/navigation'
import {useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {clearAllCachedTenantData} from '@directwerk/api/client/useCachedTenantQuery'
import {publicSiteOrigin} from '@directwerk/api/urls/publicContentUrls'
import {getClientTenantHost} from '@directwerk/api/tenant'

import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useLocalizedPath} from '@/components/i18n/useLocalizedPath'
import ModeToggle from '@/components/mode-toggle'
import {t} from '@/lib/i18n/dictionary'
import {useOptionalMe} from '@/lib/auth/MeProvider'
import {clearSessionTokens, invalidatePendingRefresh} from '@/lib/auth/session'
import {safeLinkHref} from '@/lib/url/safeUrl'

async function endStudioSession(): Promise<boolean> {
    try {
        const response = await fetch('/api/auth/logout', {
            method: 'POST',
            cache: 'no-store',
            headers: {
                'Content-Type': 'application/json',
                'X-Tenant-Host': getClientTenantHost(),
            },
            body: '{}',
        })
        return response.ok
    } catch {
        return false
    }
}

const actionButton = style({minWidth: 0, flexGrow: 1, flexBasis: 0})

export default function LogoutButton({
    publicSiteUrl = null,
}: {
    publicSiteUrl?: string | null
}) {
    const router = useRouter()
    const me = useOptionalMe()
    const dict = useDictionary()
    const localize = useLocalizedPath()
    const [actionError, setActionError] = useState<string | null>(null)
    const publicHref = safeLinkHref(publicSiteOrigin(publicSiteUrl))

    return (
        <div className={style({display: 'flex', minWidth: 0, flexDirection: 'column', gap: 8})}>
            {me !== null ? (
                <p
                    className={style({truncate: true, paddingX: 4, fontSize: 'ui-xs', color: 'neutral-subdued'})}
                    title={me.email}
                >
                    {t(dict.shell.signedInAs, {email: me.email})}
                </p>
            ) : null}
            {actionError !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{actionError}</AlertDescription>
                </Alert>
            ) : null}
            <div
                aria-label={dict.shell.accountActionsAria}
                className={style({display: 'flex', minWidth: 0, alignItems: 'stretch', gap: 8})}
                role="group"
            >
                <ModeToggle />
                {publicHref !== null ? (
                    <LinkButton
                        aria-label={dict.shell.openPublicSite}
                        fillStyle="outline"
                        href={publicHref}
                        rel="noopener noreferrer"
                                    size="S"
                        styles={actionButton}
                        target="_blank"
                        variant="secondary"
                    >
                        <OpenIn aria-hidden="true" />
                    </LinkButton>
                ) : (
                    <Button
                        aria-label={dict.shell.publicSiteUnavailable}
                        className={actionButton}
                        disabled
                        size="icon-sm"
                        title={dict.shell.publicSiteUnavailable}
                        type="button"
                        variant="outline"
                    >
                        <OpenIn aria-hidden="true" />
                    </Button>
                )}
                <Button
                    className={style({minWidth: 0, flexGrow: 1, flexBasis: 0, justifyContent: 'start'})}
                    onClick={() => {
                        void (async () => {
                            setActionError(null)
                            invalidatePendingRefresh()
                            const loggedOut = await endStudioSession()
                            if (!loggedOut) {
                                setActionError(dict.shell.logoutFailed)
                                return
                            }
                            clearSessionTokens()
                            clearAllCachedTenantData()
                            router.push(localize('/login'))
                        })()
                    }}
                    type="button"
                    variant="outline"
                >
                    {dict.shell.logout}
                </Button>
            </div>
        </div>
    )
}

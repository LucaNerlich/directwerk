'use client'
import {ButtonLink} from '@directwerk/ui/components/button'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Link from 'next/link'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'

import {useSubscriberAuth} from '@/lib/auth/useSubscriberAuth'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'

/**
 * Displays an authentication-context banner for subscriber content.
 *
 * @param showWhenAuthenticated - Whether to display the banner for authenticated users
 * @returns The context banner, or `null` when authenticated users are excluded
 */
export default function SubscriberContextBanner({
    showWhenAuthenticated = true,
}: {
    showWhenAuthenticated?: boolean
}): React.JSX.Element | null {
    const {isAuthenticated} = useSubscriberAuth()
    const lang = useLocale()
    const {nav, subscriberBanner} = useDictionary()

    if (isAuthenticated && !showWhenAuthenticated) {
        return null
    }

    if (isAuthenticated) {
        return (
            <Alert>
                <AlertDescription className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 12, alignItems: {sm: 'center'}, justifyContent: {sm: 'space-between'}})}>
                    <span>{subscriberBanner.authenticatedMessage}</span>
                    <ButtonLink href={localizedPath(lang, '/account')} variant={'outline'} size={'sm'}>
                        {nav.toAccount}
                    </ButtonLink>
                </AlertDescription>
            </Alert>
        )
    }

    return (
        <Alert>
            <AlertDescription className={style({display: 'flex', flexDirection: {default: 'column', sm: 'row'}, gap: 12, alignItems: {sm: 'center'}, justifyContent: {sm: 'space-between'}})}>
                <span>{subscriberBanner.guestMessage}</span>
                <div className={style({display: 'flex', flexWrap: 'wrap', gap: 8})}>
                    <ButtonLink href={localizedPath(lang, '/login')} size={'sm'}>
                        {nav.login}
                    </ButtonLink>
                    <ButtonLink href={localizedPath(lang, '/register')} variant={'outline'} size={'sm'}>
                        {nav.register}
                    </ButtonLink>
                </div>
            </AlertDescription>
        </Alert>
    )
}

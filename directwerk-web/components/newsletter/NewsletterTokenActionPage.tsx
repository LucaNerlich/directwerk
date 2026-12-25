'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useSearchParams} from 'next/navigation'
import {useEffect, useRef, useState, Suspense} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import PageHeader from '@directwerk/ui/components/page-header'
import PageStack from '@directwerk/ui/components/page-stack'

import {useDictionary} from '@/lib/i18n/LocaleProvider'
import {
    confirmNewsletterSubscription,
    unsubscribeFromNewsletter,
} from '@/lib/api/newsletterApi'

type TokenActionStatus = 'loading' | 'ok' | 'error'

const RUNNERS = {
    confirm: (token: string) => confirmNewsletterSubscription({token}),
    unsubscribe: (token: string) => unsubscribeFromNewsletter({token}),
} as const

export function NewsletterTokenActionPage({
    action,
}: {
    action: keyof typeof RUNNERS
}): React.JSX.Element {
    const {newsletter} = useDictionary()
    return (
        <Suspense fallback={<p className={style({padding: 24, fontSize: 'body-sm'})}>{newsletter.loadingFallback}</p>}>
            <Inner action={action} />
        </Suspense>
    )
}

function Inner({action}: {action: keyof typeof RUNNERS}): React.JSX.Element {
    const {newsletter} = useDictionary()
    const copy =
        action === 'confirm'
            ? {
                  title: newsletter.confirmTitle,
                  loadingMessage: newsletter.confirmLoading,
                  okMessage: newsletter.confirmOk,
                  errorMessage: newsletter.confirmError,
              }
            : {
                  title: newsletter.unsubscribeTitle,
                  loadingMessage: newsletter.unsubscribeLoading,
                  okMessage: newsletter.unsubscribeOk,
                  errorMessage: newsletter.unsubscribeError,
              }
    const params = useSearchParams()
    const token = params.get('token')
    const [status, setStatus] = useState<TokenActionStatus>('loading')
    const started = useRef(false)

    useEffect(() => {
        if (token === null || token.length === 0) {
            setStatus('error')
            return
        }
        if (started.current) {
            return
        }
        started.current = true
        void RUNNERS[action](token)
            .then(() => setStatus('ok'))
            .catch(() => setStatus((current) => (current === 'loading' ? 'error' : current)))
    }, [action, token])

    return (
        <PageStack className="dw-page-container">
            <PageHeader title={copy.title} />
            {status === 'loading' ? (
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{copy.loadingMessage}</p>
            ) : null}
            {status === 'ok' ? (
                <Alert>
                    <AlertDescription>{copy.okMessage}</AlertDescription>
                </Alert>
            ) : null}
            {status === 'error' ? (
                <Alert variant="destructive">
                    <AlertDescription>{copy.errorMessage}</AlertDescription>
                </Alert>
            ) : null}
        </PageStack>
    )
}

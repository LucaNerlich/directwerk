'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Form from 'next/form'
import LocaleLink from '@/components/i18n/LocaleLink'
import {useDictionary} from '@/components/i18n/LocaleProvider'
import {useLocalizedPath} from '@/components/i18n/useLocalizedPath'
import {useSearchParams} from 'next/navigation'
import {Suspense, useActionState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import AuthCard from '@directwerk/ui/components/auth-card'
import {Button} from '@directwerk/ui/components/button'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import {Skeleton} from '@directwerk/ui/components/skeleton'

import {acceptInvite} from '@/lib/api/authApi'
import {parseAcceptInviteInput} from '@directwerk/api/validation/input'

interface AcceptInviteState {
    error: string | null
    success: boolean
}

const INITIAL_STATE: AcceptInviteState = {error: null, success: false}

function AcceptInviteForm() {
    const searchParams = useSearchParams()
    const localize = useLocalizedPath()
    const dict = useDictionary()
    const tokenFromQuery = searchParams.get('token') ?? ''

    const [state, formAction, isPending] = useActionState(
        async (_previousState: AcceptInviteState, formData: FormData) => {
            const input = parseAcceptInviteInput({
                token: formData.get('token'),
                password: formData.get('password'),
                name: formData.get('name') || undefined,
            })
            if (input === null) {
                return {
                    error: dict.auth.inviteTokenPasswordRequired,
                    success: false,
                }
            }

            try {
                await acceptInvite(input)
                window.location.assign(localize('/login'))
                return {error: null, success: true}
            } catch (error) {
                return {
                    error:
                        error instanceof Error
                            ? error.message
                            : dict.auth.inviteAcceptFailed,
                    success: false,
                }
            }
        },
        INITIAL_STATE,
    )

    return (
        <div className={style({display: 'grid', gap: 16})}>
            {tokenFromQuery.length > 0 ? (
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})} role="status">
                    {dict.auth.inviteTokenAdopted}
                </p>
            ) : null}
            <Form action={formAction} className={style({display: 'grid', gap: 16})}>
                {tokenFromQuery.length > 0 ? (
                    <input type="hidden" name="token" value={tokenFromQuery} />
                ) : (
                    <div className={style({display: 'grid', gap: 8})}>
                        <Label htmlFor="token">{dict.auth.inviteToken}</Label>
                        <Input
                            autoComplete="off"
                            id="token"
                            maxLength={512}
                            name="token"
                            required
                            type="text"
                        />
                    </div>
                )}
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="name">
                        {dict.auth.name}{' '}
                        <span className={style({color: 'neutral-subdued'})}>({dict.common.optional})</span>
                    </Label>
                    <Input
                        autoComplete="name"
                        id="name"
                        maxLength={255}
                        name="name"
                        type="text"
                    />
                </div>
                <div className={style({display: 'grid', gap: 8})}>
                    <Label htmlFor="password">{dict.auth.password}</Label>
                    <Input
                        autoComplete="new-password"
                        id="password"
                        maxLength={128}
                        minLength={12}
                        name="password"
                        required
                        type="password"
                    />
                </div>
                <Button className={style({width: 'full'})} disabled={isPending || state.success} type="submit">
                    {isPending ? dict.auth.accepting : dict.auth.acceptInvite}
                </Button>
            </Form>
            {state.error !== null ? (
                <Alert variant="destructive">
                    <AlertDescription>{state.error}</AlertDescription>
                </Alert>
            ) : null}
            {state.success ? (
                <Alert role="status">
                    <AlertDescription>{dict.auth.inviteAcceptedRedirect}</AlertDescription>
                </Alert>
            ) : null}
        </div>
    )
}

function AcceptInviteFallback(): React.JSX.Element {
    const dict = useDictionary()
    return (
        <div
            aria-busy="true"
            aria-live="polite"
            className={style({display: 'grid', gap: 16})}
            role="status"
        >
            <span className="sr-only">{dict.auth.inviteFormLoading}</span>
            <Skeleton className={style({height: 40, width: 'full'})} aria-hidden="true" />
            <Skeleton className={style({height: 40, width: 'full'})} aria-hidden="true" />
            <Skeleton className={style({height: 40, width: 'full'})} aria-hidden="true" />
        </div>
    )
}

export default function AcceptInvitePage() {
    const dict = useDictionary()
    return (
        <AuthCard
            description={dict.auth.setPasswordToJoin}
            footer={
                <LocaleLink className={style({textDecoration: 'underline'})} href="/login">
                    {dict.auth.backToLogin}
                </LocaleLink>
            }
            title={dict.auth.acceptInvite}
        >
            <Suspense fallback={<AcceptInviteFallback />}>
                <AcceptInviteForm />
            </Suspense>
        </AuthCard>
    )
}

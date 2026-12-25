'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Form from 'next/form'
import Link from 'next/link'
import {useRouter, useSearchParams} from 'next/navigation'
import {Suspense, useActionState, useRef, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import AuthCard from '@directwerk/ui/components/auth-card'
import {Button} from '@directwerk/ui/components/button'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'

import {acceptInvite} from '@/lib/api/client'
import {parseAcceptInviteInput} from '@directwerk/api/validation/input'
import {hasFieldErrors, nameFieldError, passwordFieldError, tokenFieldError} from '@/lib/forms/authFields'
import type {AuthFieldErrors} from '@/lib/forms/authFields'
import {useFocusFirstInvalidField} from '@/lib/forms/useFocusFirstInvalidField'
import {userFacingAuthError} from '@/lib/billing/userFacingBillingError'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'

interface AcceptInviteState {
    formError: string | null
    fieldErrors: AuthFieldErrors
    success: boolean
}

const INITIAL_STATE: AcceptInviteState = {
    formError: null,
    fieldErrors: {},
    success: false,
}

function AcceptInviteForm() {
    const lang = useLocale()
    const {auth, common, errors} = useDictionary()
    const router = useRouter()
    const searchParams = useSearchParams()
    const tokenFromQuery = searchParams.get('token') ?? ''
    const [showPassword, setShowPassword] = useState(false)
    const tokenRef = useRef<HTMLInputElement>(null)
    const passwordRef = useRef<HTMLInputElement>(null)
    const nameRef = useRef<HTMLInputElement>(null)

    const [state, formAction, isPending] = useActionState(
        async (_previousState: AcceptInviteState, formData: FormData) => {
            const token = String(formData.get('token') ?? '')
            const password = String(formData.get('password') ?? '')
            const name = String(formData.get('name') ?? '')
            // A hidden link token cannot be corrected inline — surface a
            // form-level error instead of an unreachable field error.
            if (tokenFromQuery.length > 0 && token.trim().length === 0) {
                return {
                    ...INITIAL_STATE,
                    formError: auth.inviteInvalid,
                }
            }
            const fieldErrors: AuthFieldErrors = {
                token: tokenFromQuery.length > 0 ? undefined : tokenFieldError(token, auth),
                password: passwordFieldError(password, auth),
                name: nameFieldError(name, auth),
            }
            if (hasFieldErrors(fieldErrors)) {
                return {...INITIAL_STATE, fieldErrors}
            }

            const input = parseAcceptInviteInput({
                token,
                password,
                name: name || undefined,
            })
            if (input === null) {
                return {
                    ...INITIAL_STATE,
                    formError: auth.checkInputs,
                }
            }

            try {
                await acceptInvite(input)
                router.push(`${localizedPath(lang, '/login')}?invited=1`)
                return {formError: null, fieldErrors: {}, success: true}
            } catch (error) {
                return {
                    ...INITIAL_STATE,
                    formError: userFacingAuthError(error, 'invite', errors),
                }
            }
        },
        INITIAL_STATE,
    )
    useFocusFirstInvalidField(state.fieldErrors, {
        token: tokenRef,
        password: passwordRef,
        name: nameRef,
    })

    return (
        <>
            <Form action={formAction} className={style({display: 'flex', flexDirection: 'column', gap: 16})} noValidate>
                {tokenFromQuery.length > 0 ? (
                    <input type="hidden" name="token" value={tokenFromQuery} />
                ) : (
                    <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                        <Label htmlFor="token">{auth.tokenLabel}</Label>
                        <Input
                            aria-describedby={state.fieldErrors.token !== undefined ? 'token-error' : undefined}
                            aria-invalid={state.fieldErrors.token !== undefined || undefined}
                            id="token"
                            name="token"
                            type="text"
                            autoComplete="off"
                            maxLength={512}
                            ref={tokenRef}
                            required
                        />
                        {state.fieldErrors.token !== undefined ? (
                            <p className={style({fontSize: 'ui-xs', color: 'negative'})} id="token-error">
                                {state.fieldErrors.token}
                            </p>
                        ) : null}
                    </div>
                )}
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="name">{auth.optionalNameLabel}</Label>
                    <Input
                        aria-describedby={state.fieldErrors.name !== undefined ? 'name-error' : undefined}
                        aria-invalid={state.fieldErrors.name !== undefined || undefined}
                        id="name"
                        name="name"
                        type="text"
                        autoComplete="name"
                        maxLength={255}
                        ref={nameRef}
                    />
                    {state.fieldErrors.name !== undefined ? (
                        <p className={style({fontSize: 'ui-xs', color: 'negative'})} id="name-error">
                            {state.fieldErrors.name}
                        </p>
                    ) : null}
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="password">{common.password}</Label>
                    <div className={style({position: 'relative'})}>
                        <Input
                            aria-describedby={state.fieldErrors.password !== undefined ? 'password-error' : undefined}
                            aria-invalid={state.fieldErrors.password !== undefined || undefined}
                            id="password"
                            name="password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            minLength={12}
                            maxLength={128}
                            ref={passwordRef}
                            required
                            className={style({paddingEnd: 96})}
                        />
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className={style({position: 'absolute', top: '50%', insetEnd: 4, translateY: '-50%'})}
                            aria-pressed={showPassword}
                            onClick={() => setShowPassword((current) => !current)}
                        >
                            {showPassword ? common.hidePassword : common.showPassword}
                        </Button>
                    </div>
                    <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>{auth.passwordHint}</p>
                    {state.fieldErrors.password !== undefined ? (
                        <p className={style({fontSize: 'ui-xs', color: 'negative'})} id="password-error">
                            {state.fieldErrors.password}
                        </p>
                    ) : null}
                </div>
                {state.formError !== null ? (
                    <Alert variant="destructive" role="alert">
                        <AlertDescription>{state.formError}</AlertDescription>
                    </Alert>
                ) : null}
                <Button className={style({width: 'full'})} type="submit" disabled={isPending || state.success}>
                    {isPending ? auth.invitePending : auth.inviteSubmit}
                </Button>
                <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                    {auth.loginRateLimitHint}
                </p>
            </Form>
            {state.success && (
                <Alert role="status"><AlertDescription>{auth.inviteRedirecting}</AlertDescription></Alert>
            )}
        </>
    )
}

export default function AcceptInvitePage() {
    const lang = useLocale()
    const {auth, common} = useDictionary()
    return (
        <AuthCard
            title={auth.inviteTitle}
            footer={
                <Link className={style({textDecoration: 'underline'})} href={localizedPath(lang, '/login')}>
                    {auth.resetToLogin}
                </Link>
            }
        >
            <Suspense fallback={<p role="status" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{common.loading}</p>}>
                <AcceptInviteForm />
            </Suspense>
        </AuthCard>
    )
}

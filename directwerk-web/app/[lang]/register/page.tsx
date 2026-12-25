'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Form from 'next/form'
import Link from 'next/link'
import {useSearchParams} from 'next/navigation'
import {Suspense, useActionState, useRef, useState} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import AuthCard from '@directwerk/ui/components/auth-card'
import {Button} from '@directwerk/ui/components/button'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'

import {login, register} from '@/lib/api/client'
import {parseRegisterInput} from '@directwerk/api/validation/input'
import {emailFieldError, hasFieldErrors, nameFieldError, passwordFieldError} from '@/lib/forms/authFields'
import type {AuthFieldErrors} from '@/lib/forms/authFields'
import {useFocusFirstInvalidField} from '@/lib/forms/useFocusFirstInvalidField'

import {setTokens} from '@/lib/auth/tokenStore'
import {invalidatePendingRefresh} from '@/lib/auth/session'
import {safeReturnTo} from '@/lib/auth/safeReturnTo'
import {userFacingAuthError} from '@/lib/billing/userFacingBillingError'
import {useDictionary, useLocale} from '@/lib/i18n/LocaleProvider'
import {localizedPath} from '@/lib/i18n/paths'
import {getWebClientTenantHost} from '@/lib/tenant/clientHost'

interface RegisterState {
    formError: string | null
    fieldErrors: AuthFieldErrors
}

const INITIAL_STATE: RegisterState = {formError: null, fieldErrors: {}}

function RegisterForm() {
    const lang = useLocale()
    const {auth, common, errors, nav} = useDictionary()
    const searchParams = useSearchParams()
    const returnTo = safeReturnTo(searchParams.get('returnTo'), '/account', lang)
    const [showPassword, setShowPassword] = useState(false)
    const nameRef = useRef<HTMLInputElement>(null)
    const emailRef = useRef<HTMLInputElement>(null)
    const passwordRef = useRef<HTMLInputElement>(null)
    const [state, formAction, isPending] = useActionState(
        async (_previousState: RegisterState, formData: FormData) => {
            const name = String(formData.get('name') ?? '')
            const email = String(formData.get('email') ?? '')
            const password = String(formData.get('password') ?? '')
            const fieldErrors: AuthFieldErrors = {
                name: nameFieldError(name, auth),
                email: emailFieldError(email, auth),
                password: passwordFieldError(password, auth),
            }
            if (hasFieldErrors(fieldErrors)) {
                return {formError: null, fieldErrors}
            }

            const input = parseRegisterInput({
                email,
                password,
                name: name || undefined,
            })
            if (input === null) {
                return {
                    formError: auth.checkInputs,
                    fieldErrors: {},
                }
            }

            try {
                const tenantHost = getWebClientTenantHost()
                // Drop any refresh started under the previous identity before the
                // register/login requests, not after their response (#1197).
                invalidatePendingRefresh()
                await register(tenantHost, input)
                const tokens = await login(tenantHost, {
                    email: input.email,
                    password: input.password,
                })
                setTokens(tokens)
                window.location.assign(returnTo)
                return INITIAL_STATE
            } catch (error) {
                return {
                    formError: userFacingAuthError(error, 'register', errors),
                    fieldErrors: {},
                }
            }
        },
        INITIAL_STATE,
    )
    useFocusFirstInvalidField(state.fieldErrors, {
        name: nameRef,
        email: emailRef,
        password: passwordRef,
    })

    return (
        <AuthCard
            title={auth.registerTitle}
            description={auth.registerDescription}
            footer={
                <>
                    <span>{auth.alreadyRegistered} </span>
                    <Link
                        className={style({textDecoration: 'underline'})}
                        href={
                            returnTo === localizedPath(lang, '/account')
                                ? localizedPath(lang, '/login')
                                : `${localizedPath(lang, '/login')}?returnTo=${encodeURIComponent(returnTo)}`
                        }
                    >
                        {nav.login}
                    </Link>
                </>
            }
        >
            <Form action={formAction} className={style({display: 'flex', flexDirection: 'column', gap: 16})} noValidate>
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
                    <Label htmlFor="email">{common.email}</Label>
                    <Input
                        aria-describedby={state.fieldErrors.email !== undefined ? 'email-error' : undefined}
                        aria-invalid={state.fieldErrors.email !== undefined || undefined}
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="username"
                        maxLength={254}
                        ref={emailRef}
                        required
                        spellCheck={false}
                    />
                    {state.fieldErrors.email !== undefined ? (
                        <p className={style({fontSize: 'ui-xs', color: 'negative'})} id="email-error">
                            {state.fieldErrors.email}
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
                <Button className={style({width: 'full'})} type="submit" disabled={isPending}>
                    {isPending ? auth.registerPending : auth.registerTitle}
                </Button>
                <p className={style({fontSize: 'ui-xs', color: 'neutral-subdued'})}>
                    {auth.loginRateLimitHint}
                </p>
            </Form>
        </AuthCard>
    )
}

export default function RegisterPage() {
    const {auth, common} = useDictionary()
    return (
        <Suspense
            fallback={
                <AuthCard
                    title={auth.registerTitle}
                    description={auth.registerPreparing}
                >
                    <p role="status" className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>{common.loading}</p>
                </AuthCard>
            }
        >
            <RegisterForm />
        </Suspense>
    )
}

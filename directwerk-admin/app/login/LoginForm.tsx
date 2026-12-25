'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import Form from 'next/form'
import {useRouter} from 'next/navigation'
import {useActionState, useEffect} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Button} from '@directwerk/ui/components/button'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'
import {isSafeRedirectTarget} from '@directwerk/api/urls/urlPolicy'

import {invalidatePendingRefresh} from '@/lib/auth/session'
import {
    clearTenantSessionTokens,
    invalidatePendingTenantRefresh,
} from '@/lib/auth/tenantSession'
import {storeTokens} from '@/lib/auth/tokenStore'

import {loginAction, type LoginActionState} from './actions'

const INITIAL_STATE: LoginActionState = {error: null, tokens: null}

/**
 * Post-login destination requested via `?next=`. Only same-origin absolute
 * paths are honored — anything else falls back to `/` so a crafted link can
 * never turn the admin login into an open redirect.
 *
 * `isSafeRedirectTarget` resolves the value against a fixed origin and rejects
 * anything that escapes it, so parser-normalised bypasses such as
 * `/\evil.test` or `/%09/evil.test` (backslash/tab are treated as `/`) cannot
 * sneak past the `startsWith('/')` check. The explicit leading-slash test
 * keeps absolute HTTPS URLs from being accepted as post-login deep links.
 */
export function resolvePostLoginPath(search: string): string {
    const next = new URLSearchParams(search).get('next')
    if (next !== null && next.startsWith('/') && isSafeRedirectTarget(next)) {
        return next
    }
    return '/'
}

export default function LoginForm() {
    const router = useRouter()

    const [state, formAction, pending] = useActionState(
        loginAction,
        INITIAL_STATE
    )

    // Client-side effects after a successful server action: store the access
    // token, reset any in-flight refresh for the previous identity, and enter
    // the admin area (or the deep link the auth proxy captured in `?next=`).
    useEffect(() => {
        if (state.tokens === null) {
            return
        }

        invalidatePendingRefresh()
        // A new platform identity must not inherit the previous admin's tenant session: the
        // access token lives in sessionStorage and the httpOnly tenant refresh cookie would let
        // this login keep renewing it (#1389). loginAction also clears the cookies server-side.
        // sessionStorage is per-tab, so a tenant tab that is already open keeps its in-memory
        // access token until its TTL. Binding the tenant session to the platform identity
        // server-side is outside #1389; this effect covers this tab, and onSubmit aborts this
        // tab's in-flight tenant refresh before the server clears the cookies.
        clearTenantSessionTokens()
        storeTokens(state.tokens)
        router.replace(resolvePostLoginPath(window.location.search))
    }, [state.tokens, router])

    return (
        <Form
            action={formAction}
            className={style({display: 'flex', flexDirection: 'column', gap: 16})}
            onSubmit={() => {
                // Abort a tenant refresh before the server clears the cookies: one that lands
                // after the clear would write a rotated cookie back and restore the old session
                // (#1389 review, cf. #1197).
                invalidatePendingTenantRefresh()
            }}
        >
            <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                <Label htmlFor="email">Email</Label>
                <Input
                    autoComplete="username"
                    disabled={pending}
                    id="email"
                    maxLength={254}
                    name="email"
                    required
                    type="email"
                />
            </div>
            <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                <Label htmlFor="password">Password</Label>
                <Input
                    autoComplete="current-password"
                    disabled={pending}
                    id="password"
                    maxLength={1024}
                    name="password"
                    required
                    type="password"
                />
            </div>
            {state.error ? (
                <Alert aria-live="polite" variant="destructive">
                    <AlertDescription>{state.error}</AlertDescription>
                </Alert>
            ) : null}
            <Button className={style({width: 'full'})} disabled={pending} type="submit">
                {pending ? 'Signing in…' : 'Sign in'}
            </Button>
        </Form>
    )
}

'use client'
import {style} from '@react-spectrum/s2/style' with {type: 'macro'}

import {useEffect, useState, type FormEvent} from 'react'

import {Alert, AlertDescription} from '@directwerk/ui/components/alert'
import {Badge} from '@directwerk/ui/components/badge'
import {Button} from '@directwerk/ui/components/button'
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@directwerk/ui/components/card'
import {Input} from '@directwerk/ui/components/input'
import {Label} from '@directwerk/ui/components/label'

import {
    getTenantSessionHostSafe,
    subscribeToTenantTokenStore,
} from '@/lib/auth/tenantTokenStore'
import {
    clearTenantSessionTokens,
    invalidatePendingTenantRefresh,
    loginTenantSession,
} from '@/lib/auth/tenantSession'
import {parseTenantHost} from '@directwerk/api/proxy'

interface TenantSessionPanelProps {
    onSessionChange?: () => void
}

export default function TenantSessionPanel({
    onSessionChange,
}: TenantSessionPanelProps) {
    // Initialized empty/null so server rendering never touches sessionStorage
    // (which does not exist on the server); hydrated from the store on mount.
    const [tenantHost, setTenantHost] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [connectedHost, setConnectedHost] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [status, setStatus] = useState<string | null>(null)
    const [pending, setPending] = useState(false)

    useEffect(() => {
        const storedHost = getTenantSessionHostSafe()
        setTenantHost(storedHost ?? '')
        setConnectedHost(storedHost)
        // Stay in sync when another panel clears the session (e.g. an
        // expired tenant token cleared by the products panel).
        return subscribeToTenantTokenStore(() => {
            setConnectedHost(getTenantSessionHostSafe())
        })
    }, [])

    async function handleLogin(event: FormEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault()
        setPending(true)
        setError(null)
        setStatus(null)

        const parsedHost = parseTenantHost(tenantHost)
        if (parsedHost === null) {
            setError('Enter a valid tenant host (e.g. alpha-a.localhost).')
            setPending(false)
            return
        }

        try {
            await loginTenantSession({
                email: email.trim(),
                password,
                tenantHost: parsedHost,
            })
            setConnectedHost(parsedHost)
            setPassword('')
            setStatus(`Connected as tenant admin on ${parsedHost}.`)
            onSessionChange?.()
        } catch {
            setError(
                'Tenant login failed. Check host, credentials, and TENANT_OAUTH_* env.'
            )
        } finally {
            setPending(false)
        }
    }

    function handleClear(): void {
        // Revoke and clear the httpOnly tenant cookies too, not just sessionStorage:
        // otherwise /api/auth/tenant-refresh could mint a new tenant token afterwards.
        void (async () => {
            // Abort any in-flight tenant refresh before the server clears the cookies:
            // a late response would otherwise restore the rotated refresh cookie and tokens.
            invalidatePendingTenantRefresh()
            let cleared = false
            try {
                const response = await fetch('/api/auth/tenant-logout', {
                    method: 'POST',
                    credentials: 'same-origin',
                })
                cleared = response.ok
            } catch {
                cleared = false
            }
            if (!cleared) {
                // The httpOnly tenant cookie is still valid, so do not claim the session is
                // gone; the platform logout remains the fallback that revokes it.
                setError('Tenant session could not be cleared. Sign out and in again.')
                return
            }
            clearTenantSessionTokens()
            setConnectedHost(null)
            setStatus('Tenant session cleared.')
            setError(null)
            onSessionChange?.()
        })()
    }

    return (
        <Card aria-labelledby="tenant-session-heading" role="region">
            <CardHeader>
            <CardTitle id="tenant-session-heading">Tenant session</CardTitle>
            <CardDescription>
                Platform JWT cannot call <code>/api/v1/tenant/*</code>. Sign in
                with a tenant admin account (separate OAuth client) to manage
                products and grants.
            </CardDescription>
            </CardHeader>
            <CardContent className={style({display: 'flex', flexDirection: 'column', gap: 16})}>
            {connectedHost ? (
                <div className={style({display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8})} role="status">
                    Active tenant host: <Badge variant="outline">{connectedHost}</Badge>
                    <Button onClick={handleClear} type="button" variant="outline">
                        Clear session
                    </Button>
                </div>
            ) : (
                <p className={style({fontSize: 'body-sm', color: 'neutral-subdued'})}>No tenant session.</p>
            )}
            <form className={style({display: 'grid', gap: 16, gridTemplateColumns: {default: 'auto', sm: 'repeat(3, 1fr)'}})} onSubmit={(event) => void handleLogin(event)}>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="tenant-session-host">Tenant host</Label>
                    <Input
                        id="tenant-session-host"
                        onChange={(event) => setTenantHost(event.target.value)}
                        placeholder="alpha-a.localhost"
                        required
                        type="text"
                        value={tenantHost}
                    />
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="tenant-session-email">Email</Label>
                    <Input
                        autoComplete="username"
                        id="tenant-session-email"
                        onChange={(event) => setEmail(event.target.value)}
                        required
                        type="email"
                        value={email}
                    />
                </div>
                <div className={style({display: 'flex', flexDirection: 'column', gap: 8})}>
                    <Label htmlFor="tenant-session-password">Password</Label>
                    <Input
                        autoComplete="current-password"
                        id="tenant-session-password"
                        onChange={(event) => setPassword(event.target.value)}
                        required
                        type="password"
                        value={password}
                    />
                </div>
                {error ? (
                    <Alert aria-live="polite" className={style({gridColumnStart: {default: 'auto', sm: 'span 3'}, gridColumnEnd: {default: 'auto', sm: 'span 3'}})} variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
                ) : null}
                {status ? (
                    <p aria-live="polite" role="status" className={style({fontSize: 'body-sm', color: 'neutral-subdued', gridColumnStart: {default: 'auto', sm: 'span 3'}, gridColumnEnd: {default: 'auto', sm: 'span 3'}})}>
                        {status}
                    </p>
                ) : null}
                <Button className={style({width: 'fit', gridColumnStart: {default: 'auto', sm: 'span 3'}, gridColumnEnd: {default: 'auto', sm: 'span 3'}})} disabled={pending} type="submit">
                    {pending ? 'Signing in…' : 'Sign in to tenant'}
                </Button>
            </form>
            </CardContent>
        </Card>
    )
}

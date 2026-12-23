'use server'

import {safeUpstreamResponse} from '@directwerk/api/server'
import {sealRefreshToken} from '@directwerk/api/auth/cookies'
import {cookies} from 'next/headers'

import type {TokenResponse} from '@directwerk/api/types'
import {parseTokenResponse} from '@directwerk/api/validation/token'

import {
    createConfiguredPlatformTokenRequest,
    PLATFORM_REFRESH_COOKIE,
    revokeTenantRefreshToken,
    TENANT_HOST_COOKIE,
    TENANT_REFRESH_COOKIE,
} from '@/lib/server/api'
import {storeSealedRefreshCookie} from '@/lib/server/platform'
import {verifyTenantHostBinding} from '@/lib/server/tenantHostBinding'
import {validateLoginInput} from '@/lib/validation'

const UPSTREAM_TIMEOUT_MS = 10000

export interface LoginActionState {
    error: string | null
    /** OAuth token response without the refresh token (sealed into a cookie). */
    tokens: TokenResponse | null
}

export async function loginAction(
    _previousState: LoginActionState,
    formData: FormData
): Promise<LoginActionState> {
    const validation = validateLoginInput({
        email: formData.get('email'),
        password: formData.get('password'),
    })

    if (!validation.success) {
        return {error: 'Enter a valid email address and password.', tokens: null}
    }

    try {
        // No BFF-side throttling on purpose: the upstream `/oauth2/token`
        // endpoint is throttled by the API's `AuthRateLimitFilter` per source
        // IP and per username (default 10/min), which bounds brute-force
        // attempts no matter which Next.js instance serves this action.
        const upstreamRequest = createConfiguredPlatformTokenRequest(
            validation.data
        )
        const abortController = new AbortController()
        const timeoutId = setTimeout(
            () => abortController.abort(),
            UPSTREAM_TIMEOUT_MS
        )

        let upstream: Response
        try {
            upstream = await fetch(upstreamRequest.url, {
                ...upstreamRequest.init,
                signal: abortController.signal,
            })
        } finally {
            clearTimeout(timeoutId)
        }

        const sealed = await sealRefreshToken(
            await safeUpstreamResponse(upstream),
            PLATFORM_REFRESH_COOKIE
        )

        if (!sealed.ok) {
            return {error: loginErrorMessage(sealed.status), tokens: null}
        }

        const tokens = parseTokenResponse(await sealed.json())
        if (tokens === null) {
            return {error: 'Login failed. Check your credentials.', tokens: null}
        }
        await storeSealedRefreshCookie(sealed.headers.get('set-cookie'))
        try {
            await clearTenantIdentity()
        } catch {
            // Cleanup must never turn a successful platform login into a reported failure.
        }

        return {error: null, tokens}
    } catch {
        return {error: 'Login is unavailable. Try again later.', tokens: null}
    }
}

function loginErrorMessage(status: number): string {
    // The token endpoint reports bad credentials as 400 invalid_grant; 401 means
    // the BFF's own OAuth client was rejected (misconfigured/revoked client).
    if (status === 400) {
        return 'Login failed. Check your credentials.'
    }
    if (status === 429) {
        return 'Too many login attempts. Try again later.'
    }
    return 'Login is unavailable. Try again later.'
}

/**
 * A new platform identity must not keep the previous admin's tenant session (#1389). Revoke the
 * tenant refresh token upstream when possible and expire both tenant cookies; a revoke failure
 * must not fail the platform login, so the cookies are cleared regardless.
 */
async function clearTenantIdentity(): Promise<void> {
    const cookieStore = await cookies()
    const refreshToken = cookieStore.get(TENANT_REFRESH_COOKIE)?.value
    const tenantHost = verifyTenantHostBinding(
        cookieStore.get(TENANT_HOST_COOKIE)?.value ?? null
    )
    if (refreshToken !== undefined && tenantHost !== undefined) {
        // Never block a successful login for the transport's full 10s timeout.
        const revoke = revokeTenantRefreshToken(refreshToken, tenantHost).catch(() => undefined)
        await Promise.race([
            revoke,
            new Promise<void>((resolve) => {
                setTimeout(resolve, 2000)
            }),
        ])
    }
    cookieStore.delete(TENANT_REFRESH_COOKIE)
    cookieStore.delete(TENANT_HOST_COOKIE)
}

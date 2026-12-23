import 'server-only'

import {cookies} from 'next/headers'

import {safeUpstreamResponse} from '@directwerk/api/server'
import {
    extractApiErrorCode,
    extractApiErrorMessage,
    parseApiEnvelope,
} from '@directwerk/api/envelope'
import {sealRefreshToken} from '@directwerk/api/auth/cookies'
import {parseTokenResponse} from '@directwerk/api/validation/token'

import {
    createConfiguredPlatformApiRequest,
    createConfiguredPlatformRefreshRequest,
    PLATFORM_REFRESH_COOKIE,
} from '@/lib/server/api'

const UPSTREAM_TIMEOUT_MS = 10000

interface PlatformApiSuccess<T> {
    ok: true
    data: T
}

interface PlatformApiFailure {
    ok: false
    /** Upstream (or session) failure status, e.g. 401/403/409/502. */
    status: number
    /** Structured API error code when the upstream body includes one. */
    code?: string
    /** Structured API error message when the upstream body includes one. */
    message?: string
}

export type PlatformApiResult<T> = PlatformApiSuccess<T> | PlatformApiFailure

type PlatformAuthorization =
    | {ok: true; authorization: string}
    | {ok: false; status: number}

/**
 * Issue #556: one in-flight refresh per presented refresh cookie.
 *
 * The three server-side consumers (server actions, route gates, page loads) can
 * overlap while the access token is expired; the upstream rotates the refresh
 * token, so concurrent grants would invalidate each other and sign one tab out.
 * Share the first rotation's promise; late callers await it instead of spending
 * the already-used refresh token.
 */
const inFlightPlatformRefreshes = new Map<string, Promise<PlatformAuthorization>>()

/**
 * Exchanges the sealed refresh cookie for a fresh platform access token and
 * re-seals the (reused) refresh cookie. Server actions cannot read the
 * browser-side token store, so they authenticate through the cookie instead.
 */
export async function resolvePlatformAuthorization(): Promise<PlatformAuthorization> {
    const cookieStore = await cookies()
    const refreshToken = cookieStore.get(PLATFORM_REFRESH_COOKIE)?.value

    if (!refreshToken) {
        return {ok: false, status: 401}
    }

    const inFlight = inFlightPlatformRefreshes.get(refreshToken)
    if (inFlight !== undefined) {
        return inFlight
    }

    const pending = performPlatformRefresh(refreshToken)
    inFlightPlatformRefreshes.set(refreshToken, pending)
    try {
        return await pending
    } finally {
        inFlightPlatformRefreshes.delete(refreshToken)
    }
}

async function performPlatformRefresh(refreshToken: string): Promise<PlatformAuthorization> {
    let upstreamRequest
    try {
        upstreamRequest = createConfiguredPlatformRefreshRequest(refreshToken)
    } catch {
        return {ok: false, status: 502}
    }

    let upstream: Response
    try {
        upstream = await fetch(upstreamRequest.url, {
            ...upstreamRequest.init,
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        })
    } catch {
        return {ok: false, status: 502}
    }

    const sealed = await sealRefreshToken(
        await safeUpstreamResponse(upstream),
        PLATFORM_REFRESH_COOKIE
    )

    if (!sealed.ok) {
        // Spring Authorization Server rejects an expired/revoked refresh token
        // with 400 invalid_grant; normalize token-endpoint rejections to an
        // expired session while preserving throttling and upstream failures.
        const status = sealed.status
        return {
            ok: false,
            status: status === 400 || status === 401 || status === 403 ? 401 : status,
        }
    }

    const payload = parseTokenResponse(await sealed.json().catch(() => null))
    if (payload === null) {
        return {ok: false, status: 502}
    }
    await storeSealedRefreshCookie(sealed.headers.get('set-cookie'))
    return {ok: true, authorization: `Bearer ${payload.access_token}`}
}

/**
 * Moves the refresh cookie produced by `sealRefreshToken` into the mutable
 * cookie store (server actions cannot return `Set-Cookie` headers directly).
 */
export async function storeSealedRefreshCookie(
    setCookie: string | null
): Promise<void> {
    if (setCookie === null) {
        return
    }

    const pair = setCookie.split(';')[0] ?? ''
    const separator = pair.indexOf('=')
    if (separator <= 0) {
        return
    }

    const name = pair.slice(0, separator).trim()
    let value = pair.slice(separator + 1).trim()
    try {
        value = decodeURIComponent(value)
    } catch {
        // Keep the raw value; the cookie store re-encodes safely.
    }

    const cookieStore = await cookies()
    cookieStore.set(name, value, {
        httpOnly: true,
        path: '/',
        sameSite: 'strict',
        secure: process.env.NODE_ENV === 'production'
    })
}

/**
 * Performs an authenticated platform API mutation for server actions.
 * Authenticates via the sealed refresh cookie, unwraps the `{data}` envelope,
 * and reports failures as structured statuses instead of throwing.
 */
export async function callPlatformApi<T>(
    segments: string[],
    init: {
        method: 'POST' | 'PATCH' | 'PUT' | 'DELETE'
        body?: object
    }
): Promise<PlatformApiResult<T>> {
    const auth = await resolvePlatformAuthorization()
    if (!auth.ok) {
        return auth
    }

    let upstreamRequest
    try {
        upstreamRequest = createConfiguredPlatformApiRequest(
            segments,
            new Request('http://admin.local/api/internal', {
                method: init.method,
                headers:
                    init.body === undefined
                        ? undefined
                        : {'Content-Type': 'application/json'},
                body:
                    init.body === undefined
                        ? undefined
                        : JSON.stringify(init.body),
            }),
            auth.authorization
        )
    } catch {
        return {ok: false, status: 502}
    }

    let upstream: Response
    try {
        upstream = await fetch(upstreamRequest.url, {
            ...upstreamRequest.init,
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        })
    } catch {
        return {ok: false, status: 502}
    }

    if (!upstream.ok) {
        let code: string | undefined
        let message: string | undefined
        try {
            const payload: unknown = await upstream.clone().json()
            const extractedCode = extractApiErrorCode(payload)
            if (extractedCode !== null) {
                code = extractedCode
            }
            const extractedMessage = extractApiErrorMessage(payload, upstream.status, {
                fallback: () => '',
            })
            if (extractedMessage.length > 0) {
                message = extractedMessage
            }
        } catch {
            // Non-JSON error bodies are surfaced via status only.
        }
        if (code === undefined && message === undefined) {
            return {ok: false, status: upstream.status}
        }
        return {
            ok: false,
            status: upstream.status,
            ...(code === undefined ? {} : {code}),
            ...(message === undefined ? {} : {message}),
        }
    }

    if (upstream.status === 204 || upstream.status === 205) {
        return {ok: true, data: null as T}
    }

    try {
        const payload: unknown = await upstream.json()
        return {ok: true, data: parseApiEnvelope<T>(payload)}
    } catch {
        return {ok: false, status: 502}
    }
}

/** Maps platform tenant-create 409 codes to operator-facing copy. */
export function createTenantConflictMessage(
    code: string | undefined,
    apiMessage: string | undefined,
): string {
    switch (code) {
        case 'TENANT_SLUG_EXISTS':
            return 'A tenant with this slug already exists.'
        case 'DOMAIN_ALREADY_EXISTS':
            return (
                apiMessage ??
                'This primary domain is already registered to another tenant.'
            )
        case 'USER_ALREADY_MEMBER':
            return 'That admin email is already an active member of this tenant.'
        case 'MODULE_DEPENDENCY_MISSING':
            return (
                apiMessage ??
                'The module preset could not be applied because a required module dependency is missing.'
            )
        case 'CONFLICT':
            return (
                apiMessage ??
                'A database constraint blocked tenant creation. No tenant was saved — check API logs.'
            )
        default:
            return (
                apiMessage ??
                'Tenant creation failed due to a conflict. No tenant was saved — check API logs.'
            )
    }
}

export function statusToFormError(
    status: number,
    messages: {conflict: string; fallback: string},
    apiMessage?: string,
): string {
    switch (status) {
        case 401:
            return 'Your session expired. Sign in again.'
        case 403:
            return 'You do not have permission for this action.'
        case 409:
            return messages.conflict
        case 503:
            return (
                apiMessage ??
                'Directwerk is misconfigured for this action (often email delivery). Check API logs and env vars.'
            )
        case 500:
            return (
                apiMessage ??
                'Directwerk returned an unexpected error. Check API logs and try again.'
            )
        default:
            return apiMessage ?? messages.fallback
    }
}

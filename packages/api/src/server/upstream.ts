import 'server-only'

import {isAllowedOrigin} from './originGuard'
import type {ServerTransportRequest} from './transport'

type DirectwerkMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface DirectwerkServerClientConfig {
    transport: (request: ServerTransportRequest) => Promise<Response>
    /**
     * Environment variable holding the upstream API origin.
     * Defaults to `DIRECTWERK_API_URL`.
     */
    apiUrlEnv?: string
    /** Environment variable holding the OAuth client id. */
    clientIdEnv?: string
    /** Environment variable holding the OAuth client secret. */
    clientSecretEnv?: string
}

export interface DirectwerkFetchRequest {
    path: string
    tenantHost?: string
    method: DirectwerkMethod
    bearerToken?: string
    body?: string
    contentType?: 'application/json' | 'application/x-www-form-urlencoded'
    useOAuthClient?: boolean
    /**
     * Canonical `?…` query appended to the upstream path. Only ever set from the canonical
     * builders in `proxy/path.ts`; those builders are the key/value allowlist. The gate below
     * only proves the string is a canonical `URLSearchParams` serialization, so do not pass
     * request-derived input here directly.
     */
    query?: string
}

function getApiUrl(apiUrlEnv: string): URL {
    const configuredUrl = process.env[apiUrlEnv]
    if (configuredUrl === undefined || configuredUrl.length === 0) {
        throw new Error(`${apiUrlEnv} is not configured`)
    }

    const apiUrl = new URL(configuredUrl)
    if (!isAllowedOrigin(apiUrl)) {
        throw new Error(`${apiUrlEnv} is invalid`)
    }

    return apiUrl
}

/**
 * Accept only a canonically encoded query string. Encoding is what makes an embedded `&`/`=`
 * safe, so compare against the canonical re-serialization instead of a character class that
 * rejected every space, `@`, or umlaut (#1393). This is not an allowlist: keys and values are
 * constrained by the builders in `proxy/path.ts`.
 */
export function isCanonicalProxyQuery(query: string): boolean {
    if (query.length > 2048) {
        return false
    }
    try {
        const canonical = `?${new URLSearchParams(query.startsWith('?') ? query.slice(1) : query).toString()}`
        return canonical === query
    } catch {
        return false
    }
}

function getOAuthAuthorization(clientIdEnv: string, clientSecretEnv: string): string {
    const clientId = process.env[clientIdEnv]
    const clientSecret = process.env[clientSecretEnv]
    if (
        clientId === undefined ||
        clientId.length === 0 ||
        clientSecret === undefined ||
        clientSecret.length === 0
    ) {
        throw new Error('OAuth client credentials are not configured')
    }

    return `Basic ${Buffer.from(`${clientId}:${clientSecret}`, 'utf8').toString('base64')}`
}

export interface DirectwerkServerClient {
    fetch(request: DirectwerkFetchRequest): Promise<Response>
    getOAuthClientId(): string
}

/**
 * Builds the SSRF-guarded upstream API client used by BFF route handlers.
 * Paths must be exactly `/oauth2/token` or `/oauth2/revoke`, or start with `/api/v1/`; the
 * target origin must match the configured API origin.
 */
export function createDirectwerkServerClient(
    config: DirectwerkServerClientConfig,
): DirectwerkServerClient {
    const apiUrlEnv = config.apiUrlEnv ?? 'DIRECTWERK_API_URL'
    const clientIdEnv = config.clientIdEnv ?? 'OAUTH_CLIENT_ID'
    const clientSecretEnv = config.clientSecretEnv ?? 'OAUTH_CLIENT_SECRET'

    return {
        getOAuthClientId(): string {
            const clientId = process.env[clientIdEnv]
            if (clientId === undefined || clientId.length === 0) {
                throw new Error(`${clientIdEnv} is not configured`)
            }

            return clientId
        },

        async fetch({
            path,
            tenantHost,
            method,
            bearerToken,
            body,
            contentType,
            useOAuthClient = false,
            query,
        }: DirectwerkFetchRequest): Promise<Response> {
            if (
                !(path === '/oauth2/token' || path === '/oauth2/revoke' || path.startsWith('/api/v1/')) ||
                path.includes('#') ||
                path.includes('?')
            ) {
                throw new Error('Directwerk request path is invalid')
            }
            if (
                query !== undefined &&
                !isCanonicalProxyQuery(query)
            ) {
                throw new Error('Directwerk request query is invalid')
            }

            const apiUrl = getApiUrl(apiUrlEnv)
            const targetUrl = new URL(`${path}${query ?? ''}`, apiUrl)
            if (targetUrl.origin !== apiUrl.origin) {
                throw new Error('Directwerk request target is invalid')
            }

            return config.transport({
                targetUrl,
                tenantHost,
                method,
                authorization:
                    bearerToken === undefined
                        ? useOAuthClient
                            ? getOAuthAuthorization(clientIdEnv, clientSecretEnv)
                            : undefined
                        : `Bearer ${bearerToken}`,
                body,
                contentType,
            })
        },
    }
}

'use client'

import {createAuthedRequest} from '@directwerk/api/client/authedRequest'
import {envelopeResult, parseApiEnvelope} from '@directwerk/api/envelope'
import {platformTenantAdminPolicy} from '@directwerk/api/client/policies'
import {API_CONTRACT_ERROR, AUTH_REQUIRED} from '@directwerk/api/constants'
import type {ApiEnvelope, DirectoryListPage} from '@directwerk/api/types'
import {
    getTenantSessionHost,
} from '@/lib/auth/tenantTokenStore'
import {
    clearTenantSessionTokens,
    getValidTenantAccessToken,
    refreshTenantAccessToken,
} from '@/lib/auth/tenantSession'

const tenantFetch = createAuthedRequest({
    session: {
        getValidAccessToken: getValidTenantAccessToken,
        refreshAccessToken: refreshTenantAccessToken,
    },
    clearTokens: clearTenantSessionTokens,
    baseHeaders: (): Record<string, string> => {
        const host = getTenantSessionHost()
        if (host === null) return {}
        return {'X-Tenant-Host': host}
    },
    ...platformTenantAdminPolicy,
})

async function tenantFetchRaw(path: string, init: RequestInit): Promise<unknown> {
    const tenantHost = getTenantSessionHost()
    if (!tenantHost) {
        throw new Error(AUTH_REQUIRED)
    }

    return tenantFetch(`/api/tenant-proxy/${path}`, {
        ...init,
        cache: 'no-store',
    })
}

async function tenantRequest<T>(path: string, init: RequestInit): Promise<T> {
    // Keep the transport outside the contract guard: createAuthedRequest signals
    // CONFLICT/REQUEST_FAILED/FORBIDDEN, and callers branch on those codes (#541).
    const raw = await tenantFetchRaw(path, init)
    try {
        return parseApiEnvelope<T>(raw)
    } catch {
        throw new Error(API_CONTRACT_ERROR)
    }
}

export async function getTenantEnvelope<T>(
    path: string,
    parser: (value: unknown) => ApiEnvelope<T> | null,
    invalidMessage: string,
): Promise<T> {
    return envelopeResult(parser, await tenantFetchRaw(path, {method: 'GET'}), invalidMessage).data
}

export async function getTenantPage<T>(
    path: string,
    parser: (value: unknown) => DirectoryListPage<T> | null,
    invalidMessage: string,
): Promise<DirectoryListPage<T>> {
    const page = parser(await tenantFetchRaw(path, {method: 'GET'}))
    if (page === null) {
        throw new Error(invalidMessage)
    }
    return page
}

export async function getTenantData<T>(path: string): Promise<T> {
    return tenantRequest<T>(path, {method: 'GET'})
}

export async function postTenantData<T>(path: string, body: object): Promise<T> {
    return tenantRequest<T>(path, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
    })
}

export async function putTenantData<T>(path: string, body: object): Promise<T> {
    return tenantRequest<T>(path, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
    })
}

export async function deleteTenantData<T>(path: string): Promise<T> {
    return tenantRequest<T>(path, {method: 'DELETE'})
}

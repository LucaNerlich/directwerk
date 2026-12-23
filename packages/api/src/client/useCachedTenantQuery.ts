'use client'

import {useCallback, useRef} from 'react'

import {useAuthedQuery} from './useAuthedQuery'
import type {UseAuthedQueryOptions, UseAuthedQueryResult} from './useAuthedQuery'

interface CachedTenantEntry {
    promise: Promise<unknown>
    at: number
}

const tenantCaches = new Map<string, Map<string, CachedTenantEntry>>()

function cacheKey(namespace: string, tenantHost: string): string {
    return `${namespace}:${tenantHost}`
}

function getTenantCache(namespace: string): Map<string, CachedTenantEntry> {
    const existing = tenantCaches.get(namespace)
    if (existing !== undefined) {
        return existing
    }

    const created = new Map<string, CachedTenantEntry>()
    tenantCaches.set(namespace, created)
    return created
}

export function fetchCachedTenantData<T>(
    namespace: string,
    tenantHost: string,
    fetcher: (host: string) => Promise<T>,
    maxAgeMs = Number.POSITIVE_INFINITY,
): Promise<T> {
    const cache = getTenantCache(namespace)
    const key = cacheKey(namespace, tenantHost)
    const cached = cache.get(key)
    if (cached !== undefined) {
        if (maxAgeMs === Number.POSITIVE_INFINITY || Date.now() - cached.at < maxAgeMs) {
            return cached.promise as Promise<T>
        }
        cache.delete(key)
    }

    const pending = fetcher(tenantHost).catch((error: unknown) => {
        if (cache.get(key)?.promise === pending) {
            cache.delete(key)
        }
        throw error
    })
    cache.set(key, {promise: pending, at: Date.now()})
    return pending
}

export function clearCachedTenantData(namespace: string, tenantHost?: string): void {
    const cache = getTenantCache(namespace)
    if (tenantHost === undefined) {
        cache.clear()
        return
    }
    cache.delete(cacheKey(namespace, tenantHost))
}

/**
 * Drops every cached tenant namespace.
 *
 * Must be called on logout and successful login so a later account on the same
 * browser cannot read the previous account's cached (potentially personal) data.
 */
export function clearAllCachedTenantData(): void {
    tenantCaches.clear()
}

export interface UseCachedTenantQueryOptions extends UseAuthedQueryOptions {
    namespace: string
    tenantHost: string
}

/**
 * Provides an authenticated query that caches data separately for each tenant.
 *
 * @param fetcher - Fetches tenant data using the tenant host.
 * @param options - Configures the cache namespace, tenant host, and fallback error.
 * @returns The query result with a reload function that clears the tenant cache before fetching fresh data.
 */
export function useCachedTenantQuery<T>(
    fetcher: (host: string) => Promise<T>,
    options: UseCachedTenantQueryOptions,
): UseAuthedQueryResult<T> {
    const {namespace, tenantHost, ...rest} = options

    const fetcherRef = useRef(fetcher)
    fetcherRef.current = fetcher

    const cachedFetcher = useCallback(
        () => fetchCachedTenantData(namespace, tenantHost, fetcherRef.current),
        [namespace, tenantHost],
    )

    const query = useAuthedQuery(cachedFetcher, {
        // #335: forward the caller's options (enabled, mapError, fallbackError, …) instead of
        // silently dropping declared fields; the cache key stays authoritative for identity.
        ...rest,
        queryKey: cacheKey(namespace, tenantHost),
    })

    const reload = useCallback(() => {
        clearCachedTenantData(namespace, tenantHost)
        query.reload()
    }, [namespace, query.reload, tenantHost])

    return {...query, reload}
}

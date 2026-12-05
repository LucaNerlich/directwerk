'use client'

import {useEffect, useState, useCallback} from 'react'

import {clearCachedTenantData, fetchCachedTenantData} from '@directwerk/api/client/useCachedTenantQuery'
import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {getClientTenantHost} from '@directwerk/api/tenant'
import type {StudioOverview} from '@directwerk/api/types'

import {getStudioOverview} from '@/lib/api/studioOverviewApi'

const OVERVIEW_NAMESPACE = 'studio-overview'
/** Counts can lag a fresh publish by this much; mutations still trigger a reload. */
const OVERVIEW_CACHE_MS = 30_000

export interface StudioOverviewState {
    data: StudioOverview | null
    error: string | null
    loading: boolean
    reload: () => void
}

/**
 * One shared overview request for the dashboard. The cached promise dedupes the checklist
 * and the queue, and the auth guard can prefetch it before `/me` resolves.
 */
export function useStudioOverview(fallbackError: string): StudioOverviewState {
    const authRedirect = useAuthRequired()
    const [data, setData] = useState<StudioOverview | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        let active = true
        setLoading(true)
        setError(null)

        const host = getClientTenantHost()
        fetchCachedTenantData(
            OVERVIEW_NAMESPACE,
            host,
            getStudioOverview,
            OVERVIEW_CACHE_MS,
        )
            .then((overview) => {
                if (active) {
                    setData(overview)
                }
            })
            .catch((reason: unknown) => {
                if (!active || authRedirect(reason)) {
                    return
                }
                setError(reason instanceof Error ? reason.message : fallbackError)
            })
            .finally(() => {
                if (active) {
                    setLoading(false)
                }
            })

        return () => {
            active = false
        }
    }, [authRedirect, attempt, fallbackError])

    const reload = useCallback(() => {
        clearCachedTenantData(OVERVIEW_NAMESPACE, getClientTenantHost())
        setAttempt((value) => value + 1)
    }, [])

    return {data, error, loading, reload}
}

/** Starts the shared overview request without subscribing to it. */
export function prefetchStudioOverview(): void {
    void fetchCachedTenantData(
        OVERVIEW_NAMESPACE,
        getClientTenantHost(),
        getStudioOverview,
        OVERVIEW_CACHE_MS,
    ).catch(() => undefined)
}

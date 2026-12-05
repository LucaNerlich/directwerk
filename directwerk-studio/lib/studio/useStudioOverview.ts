'use client'

import {useEffect, useState, useCallback} from 'react'

import {fetchCachedTenantData} from '@directwerk/api/client/useCachedTenantQuery'
import {useAuthRequired} from '@directwerk/api/auth/useAuthRequired'
import {getClientTenantHost} from '@directwerk/api/tenant'
import type {StudioOverview} from '@directwerk/api/types'

import {getStudioOverview} from '@/lib/api/studioOverviewApi'
import {
    invalidateStudioOverview,
    STUDIO_OVERVIEW_CACHE_MS,
    STUDIO_OVERVIEW_NAMESPACE,
} from '@/lib/api/studioOverviewCache'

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
            STUDIO_OVERVIEW_NAMESPACE,
            host,
            getStudioOverview,
            STUDIO_OVERVIEW_CACHE_MS,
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
        invalidateStudioOverview()
        setAttempt((value) => value + 1)
    }, [])

    return {data, error, loading, reload}
}

/** Starts the shared overview request without subscribing to it. */
export function prefetchStudioOverview(): void {
    void fetchCachedTenantData(
        STUDIO_OVERVIEW_NAMESPACE,
        getClientTenantHost(),
        getStudioOverview,
        STUDIO_OVERVIEW_CACHE_MS,
    ).catch(() => undefined)
}

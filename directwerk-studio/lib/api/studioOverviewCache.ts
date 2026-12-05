'use client'

import {clearCachedTenantData} from '@directwerk/api/client/useCachedTenantQuery'
import {getClientTenantHost} from '@directwerk/api/tenant'

export const STUDIO_OVERVIEW_NAMESPACE = 'studio-overview'
/** Counts can lag a fresh publish by this much; content mutations clear the cache explicitly. */
export const STUDIO_OVERVIEW_CACHE_MS = 30_000

/** Drops the cached dashboard snapshot for the current tenant. */
export function invalidateStudioOverview(): void {
    clearCachedTenantData(STUDIO_OVERVIEW_NAMESPACE, getClientTenantHost())
}

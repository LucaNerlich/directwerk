import 'server-only'

import {cache} from 'react'
import {unstable_cache} from 'next/cache'

import {fetchSiteConfigServerOptional as fetchSiteConfigSharedOptional} from '@directwerk/api/server'
import {parseStudioSiteConfigEnvelope} from '@directwerk/api/validation/catalog'

import type {SiteConfig} from '@directwerk/api/types'
import {directwerkFetch} from '@/lib/server/api'

const SITE_CONFIG_CACHE_SECONDS = 30

/**
 * Cross-request cache for the public site config. It changes only on branding or module
 * toggles, so a short window removes one upstream round trip from every dashboard request.
 * The React cache wrapper below then dedupes layout, page, and gate callers in one RSC tree.
 */
const fetchSiteConfigCached = unstable_cache(
    async (host: string): Promise<SiteConfig | null> =>
        fetchSiteConfigSharedOptional({
            fetch: directwerkFetch,
            host,
            parseEnvelope: parseStudioSiteConfigEnvelope,
        }),
    ['studio-site-config'],
    {revalidate: SITE_CONFIG_CACHE_SECONDS},
)

export const fetchSiteConfigServerOptional = cache(fetchSiteConfigCached)

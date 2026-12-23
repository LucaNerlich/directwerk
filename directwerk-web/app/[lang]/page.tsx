import type {Metadata, ResolvingMetadata} from 'next'
import {connection} from 'next/server'

import {
    fetchPublicArticlesServer,
    fetchPublicEpisodesServer,
    fetchPublicProductsServer,
} from '@/lib/site/fetchPublicContentServer'
import {getTenantHost} from '@/lib/site/getTenantHost'
import {resolvePageAlternates} from '@/lib/site/pageAlternates'

import HomeClient, {type HomeInitialData} from './home-client'

/** The home page is the only page whose locale alternates are the bare `/de` and `/en`. */
export async function generateMetadata(
    {params}: {params: Promise<{lang: string}>},
    parent: ResolvingMetadata,
): Promise<Metadata> {
    const {lang} = await params
    return {
        alternates: await resolvePageAlternates(parent, `/${lang}`, {de: '/de', en: '/en'}),
    }
}

/**
 * Server-renders the tenant landing hero and latest content so the first paint
 * does not wait for client JS + API round-trips. `HomeClient` keeps the public
 * data live and re-fetches the entitled catalogs after login.
 */
export default async function HomePage(): Promise<React.JSX.Element> {
    await connection()

    let initialData: HomeInitialData = {
        episodes: null,
        articles: null,
        products: null,
    }
    try {
        const host = await getTenantHost()
        if (host !== null && host.length > 0) {
            const [allEpisodes, allArticles, products] = await Promise.all([
                fetchPublicEpisodesServer(host),
                fetchPublicArticlesServer(host),
                fetchPublicProductsServer(host),
            ])
            // The home hero renders only the newest episode/article and first three products;
            // passing the whole catalog hydrated megabytes of data the page never shows.
            initialData = {
                episodes: allEpisodes?.slice(0, 1) ?? null,
                articles: allArticles?.slice(0, 1) ?? null,
                products: products?.slice(0, 3) ?? null,
            }
        }
    } catch {
        // Fall back to the client fetch; the layout already degrades gracefully.
    }

    return <HomeClient initialData={initialData} />
}

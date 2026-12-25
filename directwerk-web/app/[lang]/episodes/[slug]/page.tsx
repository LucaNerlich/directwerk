import type {Metadata, ResolvingMetadata} from 'next'
import {notFound} from 'next/navigation'

import {isLocale} from '@/lib/i18n/config'
import {localizedPath} from '@/lib/i18n/paths'
import {buildPodcastEpisodeJsonLd, serializeJsonLd} from '@/lib/site/jsonLd'
import {fetchPublicEpisodeServer} from '@/lib/site/fetchPublicContentServer'
import {getTenantHost} from '@/lib/site/getTenantHost'
import {resolvePageAlternates} from '@/lib/site/pageAlternates'
import {resolveTenantOrigin} from '@/lib/site/siteOrigin'

import EpisodeDetailClient from './episode-detail-client'

interface EpisodePageProps {
    params: Promise<{lang: string; slug: string}>
}

function resolveSlug(params: Promise<{slug: string}>): Promise<string> {
    return params.then(({slug}) => (typeof slug === 'string' ? slug : ''))
}

export async function generateMetadata(
    {params}: EpisodePageProps,
    parent: ResolvingMetadata,
): Promise<Metadata> {
    const {lang} = await params
    const slug = await resolveSlug(params)
    if (slug.length === 0 || !isLocale(lang)) {
        return {}
    }

    try {
        const host = await getTenantHost()
        if (host === null) {
            throw new Error('Tenant host unresolved')
        }
        const episode = await fetchPublicEpisodeServer(host, slug)
        if (episode === null) {
            return {}
        }

        const description =
            episode.description !== null
                ? episode.description.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
                : undefined
        return {
            title: episode.title,
            description,
            alternates: await resolvePageAlternates(
                parent,
                localizedPath(lang, `/episodes/${slug}`),
                {
                    de: localizedPath('de', `/episodes/${slug}`),
                    en: localizedPath('en', `/episodes/${slug}`),
                },
            ),
            openGraph: {
                title: episode.title,
                description,
                url: localizedPath(lang, `/episodes/${slug}`),
                type: 'article',
                publishedTime: episode.publishedAt ?? undefined,
                images:
                    episode.coverImageUrl !== null
                        ? [{url: episode.coverImageUrl}]
                        : undefined,
            },
        }
    } catch {
        // Metadata is best-effort; the page itself handles upstream failures.
        return {}
    }
}

export default async function EpisodeDetailPage({params}: EpisodePageProps) {
    const {lang} = await params
    const slug = await resolveSlug(params)
    if (slug.length === 0 || !isLocale(lang)) {
        notFound()
    }

    let initialEpisode = null
    let origin = 'https://localhost'
    let knownMissing = false
    try {
        const host = await getTenantHost()
        if (host === null) {
            throw new Error('Tenant host unresolved')
        }
        origin = resolveTenantOrigin(host)
        initialEpisode = await fetchPublicEpisodeServer(host, slug)
        // The fetcher returns null only for a definitive upstream 404; a transport failure
        // throws, and that still falls back to the client shell (#753).
        knownMissing = initialEpisode === null
    } catch {
        // Public catalog unavailable — the client component retries and can
        // still serve entitled episodes to logged-in subscribers.
        initialEpisode = null
    }

    if (knownMissing) {
        notFound()
    }
    if (initialEpisode === null) {
        return <EpisodeDetailClient slug={slug} />
    }

    const episodeJsonLd = buildPodcastEpisodeJsonLd({
        episode: initialEpisode,
        origin,
        lang,
    })
    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: serializeJsonLd(episodeJsonLd)}}
            />
            <EpisodeDetailClient slug={slug} initialPublicEpisode={initialEpisode} />
        </>
    )
}

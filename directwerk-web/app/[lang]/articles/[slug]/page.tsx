import type {Metadata, ResolvingMetadata} from 'next'
import {notFound} from 'next/navigation'

import {isLocale} from '@/lib/i18n/config'
import {localizedPath} from '@/lib/i18n/paths'
import {buildArticleJsonLd, serializeJsonLd} from '@/lib/site/jsonLd'
import {fetchPublicArticleServer} from '@/lib/site/fetchPublicContentServer'
import {getTenantHost} from '@/lib/site/getTenantHost'
import {resolvePageAlternates} from '@/lib/site/pageAlternates'
import {resolveTenantOrigin} from '@/lib/site/siteOrigin'

import ArticleDetailClient from './article-detail-client'

interface ArticlePageProps {
    params: Promise<{lang: string; slug: string}>
}

function resolveSlug(params: Promise<{slug: string}>): Promise<string> {
    return params.then(({slug}) => (typeof slug === 'string' ? slug : ''))
}

export async function generateMetadata(
    {params}: ArticlePageProps,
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
        const article = await fetchPublicArticleServer(host, slug)
        if (article === null) {
            return {}
        }

        const description =
            article.seoDescription ?? article.excerpt ?? undefined
        return {
            title: article.title,
            description,
            alternates: await resolvePageAlternates(
                parent,
                localizedPath(lang, `/articles/${slug}`),
                {
                    de: localizedPath('de', `/articles/${slug}`),
                    en: localizedPath('en', `/articles/${slug}`),
                },
            ),
            openGraph: {
                title: article.title,
                description,
                url: localizedPath(lang, `/articles/${slug}`),
                type: 'article',
                publishedTime: article.publishedAt ?? undefined,
                images:
                    article.heroImageUrl !== null
                        ? [{url: article.heroImageUrl}]
                        : undefined,
            },
        }
    } catch {
        return {}
    }
}

export default async function ArticleDetailPage({params}: ArticlePageProps) {
    const {lang} = await params
    const slug = await resolveSlug(params)
    if (slug.length === 0 || !isLocale(lang)) {
        notFound()
    }

    let initialArticle = null
    let origin = 'https://localhost'
    let knownMissing = false
    try {
        const host = await getTenantHost()
        if (host === null) {
            throw new Error('Tenant host unresolved')
        }
        origin = resolveTenantOrigin(host)
        initialArticle = await fetchPublicArticleServer(host, slug)
        // The fetcher returns null only for a definitive upstream 404; a transport failure
        // throws, and that still falls back to the client shell (#753).
        knownMissing = initialArticle === null
    } catch {
        initialArticle = null
    }

    if (knownMissing) {
        notFound()
    }
    if (initialArticle === null) {
        return <ArticleDetailClient slug={slug} />
    }

    const articleJsonLd = buildArticleJsonLd({article: initialArticle, origin, lang})
    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: serializeJsonLd(articleJsonLd)}}
            />
            <ArticleDetailClient slug={slug} initialPublicArticle={initialArticle} />
        </>
    )
}

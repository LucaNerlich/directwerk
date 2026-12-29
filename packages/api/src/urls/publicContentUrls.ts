import {isAllowedFeedUrl} from '../validation/primitives'

/**
 * Default public UI locale — keep in sync with Java `PublicContentPaths.DEFAULT_LOCALE`
 * and `@directwerk/ui` `defaultLocale` (`de`).
 */
export const DEFAULT_PUBLIC_LOCALE = 'de' as const

export function publicSiteOrigin(publicSiteUrl: string | null): string | null {
    if (publicSiteUrl != null && publicSiteUrl.trim().length > 0) {
        const candidate = publicSiteUrl.trim().replace(/\/+$/, '')
        return isAllowedFeedUrl(candidate) ? candidate : null
    }
    return null
}

function publicPageUrl(section: string) {
    return (publicSiteUrl: string | null, slug: string): string | null => {
        const origin = publicSiteOrigin(publicSiteUrl)
        const trimmed = slug.trim()
        if (origin === null || trimmed.length === 0) {
            return null
        }

        return `${origin}/${DEFAULT_PUBLIC_LOCALE}/${section}/${encodeURIComponent(trimmed)}`
    }
}

export const publicEpisodePageUrl = publicPageUrl('episodes')
export const publicArticlePageUrl = publicPageUrl('articles')
export const publicNewsletterSubscribeUrl = publicPageUrl('newsletter')

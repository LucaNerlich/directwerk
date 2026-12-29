import type {
    PublicArticle,
    PublicCategory,
    PublicEpisode,
    PublicFormat,
    PublicSiteConfig,
    SubscriberFeedView,
} from '@directwerk/api/types'

export function makePublicCategory(
    overrides: Partial<PublicCategory> & Pick<PublicCategory, 'id' | 'slug' | 'name'>,
): PublicCategory {
    return {parentId: null, ...overrides}
}

export function makePublicFormat(
    overrides: Partial<PublicFormat> & Pick<PublicFormat, 'id' | 'slug' | 'name'>,
): PublicFormat {
    return {
        description: null,
        requiredLevelSortOrder: null,
        sortOrder: 0,
        ...overrides,
    }
}

export function makePublicArticle(
    overrides: Partial<PublicArticle> = {},
): PublicArticle {
    return {
        id: 1,
        slug: 'article-1',
        title: 'Article 1',
        body: null,
        excerpt: null,
        seoDescription: null,
        heroAssetId: null,
        heroImageUrl: null,
        accessPolicy: 'FREE',
        requiredLevelSortOrder: null,
        publishedAt: '2026-01-01T00:00:00Z',
        categories: [],
        ...overrides,
    }
}

export function makePublicEpisode(
    overrides: Partial<PublicEpisode> = {},
): PublicEpisode {
    return {
        id: 1,
        seriesId: 1,
        seriesSlug: 'show',
        episodeNumber: 1,
        slug: 'episode-1',
        title: 'Episode 1',
        description: null,
        durationSeconds: 60,
        accessPolicy: 'FREE',
        requiredLevelSortOrder: null,
        publishedAt: '2026-01-01T00:00:00Z',
        audioCdnUrl: 'https://cdn.example/a.mp3',
        coverImageUrl: null,
        formats: [],
        categories: [],
        ...overrides,
    }
}

export function makeSiteConfig(
    overrides: Partial<PublicSiteConfig> = {},
): PublicSiteConfig {
    return {
        tenant: {slug: 'alpha', name: 'Alpha Show'},
        enabledModules: [],
        branding: {
            siteTitle: 'Alpha Show',
            primaryColor: null,
            secondaryColor: null,
            logoUrl: null,
            faviconUrl: null,
        },
        publicSiteUrl: null,
        publicRssUrl: null,
        publicArticleRssUrl: null,
        analytics: null,
        emailNotifyAvailable: false,
        ...overrides,
    }
}

export function makeSubscriberFeed(
    overrides: Partial<SubscriberFeedView> = {},
): SubscriberFeedView {
    return {
        id: 1,
        title: 'Default',
        isDefault: true,
        enabled: true,
        url: 'https://tenant.example/feeds/u/token123/podcast.xml',
        formatIds: [],
        formats: [],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
        ...overrides,
    }
}

# directwerk-newsletter

Write desk vertical slice for Directwerk: **newsletter / article publications** — blog posts,
paid essays, and classic email newsletters.

A post published on the tenant site and a newsletter issue sent to inboxes are the **same
publication** (`Article`), with different **delivery channels**:

| Channel | Module / mechanism | Notes |
|---------|-------------------|-------|
| **Web** | This module + public API | Substack-style archive, SEO, paid body gating |
| **Email** | `EMAIL_NOTIFY` + newsletter lists + `directwerk-email` | Attach lists on the article; publish enqueues `content-notify` → per-subscriber `email` jobs |

## Newsletter lists

Tenant-scoped mailing lists (many per tenant), managed in studio Write desk → **Listen**.

- Public catalog: `GET /api/v1/public/newsletter-lists` (active lists: slug, name, description)
- Public list page: `GET /api/v1/public/newsletter-lists/{slug}`
- Guest subscribe: `POST /api/v1/public/newsletter-lists/{slug}/subscribe` (double opt-in)
- Confirm / unsubscribe: token endpoints under `/api/v1/public/newsletter/*` (no account)
- Public web pages: `/newsletter` (catalog), `/newsletter/{slug}` (subscribe), `/newsletter/confirm`, `/newsletter/unsubscribe`
- Article attachment: `PUT /api/v1/articles/{id}/newsletter-lists`
- On publish with notify + attached lists: ACTIVE subscriptions receive `NEWSLETTER_ARTICLE_PUBLISHED` (tenant-overridable via the ARTICLE content template)

| Concern | Module / gate |
|---------|----------------|
| Article CRUD + publish workflow | This module |
| Feature flag for write ops | `ARTICLES` (`FeatureModuleKeys.ARTICLES`) |
| Shared taxonomy | `Category` in `directwerk-digital` |
| Send to list subscribers on publish | `EMAIL_NOTIFY` (transport in `directwerk-email`) |
| RSS distribution | `ARTICLE_RSS` (`FeatureModuleKeys.ARTICLE_RSS`) |
| Subscriber-built private feeds filtered by Category | `ARTICLE_FEED_BUILDER` (`FeatureModuleKeys.ARTICLE_FEED_BUILDER`, needs `ARTICLE_RSS` + `SUBSCRIPTION`) |

## Article feeds

Mirrors the podcast RSS/feed stack (`directwerk-podcast`'s `feed`/`service`/`job` packages),
adapted for articles: one default public feed (`/feeds/{tenantSlug}/articles.xml`, all free
published articles), one default private per-user feed, and up to
`FeedProvisioningSupport.MAX_CUSTOM_FEEDS_PER_USER` feed-builder custom feeds filtered by `Category`
(articles have no per-series grouping, so there is no series-feed equivalent). Object storage
mechanics (S3 upload/withdraw/deliver, presence tracking) are shared with the podcast RSS stack
via `directwerk-digital`'s `GeneratedFeedSnapshotStore`/`FeedSnapshotStateStore` — see
[`../docs/rss-feed-storage.md`](../docs/rss-feed-storage.md). Durable regeneration goes through
the `article-rss-feed-refresh` queue (`ArticleRssFeedRefreshJobHandler`/`JobProducer`), reacting
to the same tenant-level content events the podcast producer reacts to
(`TenantEntitlementsChangedEvent`/`TenantRssSnapshotStaleEvent` in `directwerk-common`) since
`directwerk-newsletter` and `directwerk-podcast` are Gradle siblings.

## Article view analytics

Mirrors [`directwerk-podcast`'s episode download analytics](../directwerk-podcast/README.md#episode-download-analytics):
Umami tracking defaults to the platform host configured with `DIRECTWERK_ANALYTICS_*`. A tenant can
replace that host with `TenantBranding.umamiHostUrl` (`tenant_branding.umami_host_url`). The override
must be an absolute HTTPS origin with no credentials, query, fragment, or non-root path, and its
hostname must resolve exclusively to public addresses. Unresolvable hosts and loopback, private,
link-local, multicast, local/internal, or reserved destinations fall back to the platform host.
When an analytics host, the tenant `ANALYTICS` module, and a website ID are all present:
- `GET /api/v1/public/articles/{slug}` emits `article-view {source=public-view}`,
- `GET /api/v1/me/articles/{slug}` emits `article-view {source=private-view}`,
- RSS item links are stable tracked proxies (`/feeds/{tenant}/a/{slug}`,
  `/feeds/{tenant}/articles/u/{token}/a/{slug}`) emitting `rss-click`/`private-rss` then 302
  to the canonical page (`no-store`),
- feed XML fetches emit `feed-fetch {feedKind=article, visibility}`.
Full free-article bodies remain embedded in RSS `description`, so proxy clicks measure
click-through, not offline reads. Analytics is fail-open and never gates the read.

Companion: [`../directwerk-podcast/README.md`](../directwerk-podcast/README.md) (Podcast desk).

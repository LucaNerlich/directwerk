---
title: Changelog
description: Release notes for the Directwerk platform.
outline: deep
---

<!-- source: CHANGELOG.md — run pnpm --filter directwerk-docs sync-changelog after editing -->

All notable changes to this project will be documented in this file.

## [Unreleased]

## [0.12.0] - 2027-01-01

### Added

- Studio: episodes, articles, series, media library, and payments membership searches now run against the API instead of filtering only the loaded page, so older items remain findable.

### Fixed

- Vitest: jsdom storage globals are restored under Node 26 so storage-based frontend test suites pass consistently.

## [0.11.1] - 2026-12-30

### Fixed

- Studio manage, team, settings, and media screens now use the active locale dictionary, so English sessions no longer show German copy.

## [0.11.0] - 2026-12-30

### Changed

- Shared UI: unified responsive page gutters on one token, added consistent link and focus affordances, 44px icon-button targets, balanced headings, and reduced-motion defaults.
- Studio: shared hub tab navigation, standardized empty-state actions, clearer sidebar disclosure state, and localized e-mail template states.
- Admin: icon-labelled navigation with typed icon coverage, `StatCard` storage totals, Card-based loading skeletons, and consistent alerts and link affordances.
- Web: standardized Card and ListPanel surfaces, fixed the nested locked-content state, unified catalogue tiles, aligned player gutters, and synced search hover and keyboard selection.
- Homepage: aligned marketing gutters and section rhythm, replaced unicode/emoji glyphs with S2 icons, restored standard control sizes, and tokenized contact form styling.
- Docs: aligned the VitePress palette and neutral surfaces with the shared theme, replaced emoji feature icons with line SVGs, fixed dark-mode brand button contrast, and added focus and reduced-motion states.

## [0.10.2] - 2026-12-29

### Changed

- Web: collapsed duplicated podcast and article feed UI, consolidated public content fetcher plumbing, and shared test fixtures.
- Admin, homepage and docs: removed single-use auth and validation wrappers, shared form action-state handling and test fixtures, and trimmed duplicate homepage and VitePress CSS/config.
- Studio: flattened content-editor and RSS-import helpers, pruned unused exports and i18n keys, and shared test fixtures.
- Backend tests: compacted repeated test setup, introduced shared full-stack API test support, and removed duplicate test scaffolding without dropping cases or security assertions.

## [0.10.1] - 2026-12-29

### Changed

- Shared UI, Studio, admin, web and homepage: unified spacing, borders, typography, and icons across the frontends, and consolidated theme providers, theme init scripts, Spectrum providers, and link buttons into `@directwerk/ui`.
- Shared API package: removed unused barrels and helpers, reused shared formatters, query builders, page walkers, and validation parsers, and aligned request input types with the generated OpenAPI schemas.
- Frontend config and scripts: shared Vitest and TypeScript bases from `packages/next-config`, dropped stale harness scripts, and compacted the API package and MCP Studio test suites.
- Backend: replaced injection constructors and loggers with Lombok, and removed unused job wiring, media interfaces, and dead code.

### Fixed

- Tenant admin requests now bound `CreateTenantRequest.adminEmail` to 255 characters.
- Proxy query lookups now reject inherited `Object.prototype` keys.

## [0.10.0] - 2026-12-26

### Added

- Self-serve access codes for timed level access: tenant admins can create and deactivate single-use codes, and subscribers can redeem them in the account area for a timed level subscription.

### Fixed

- Studio and admin: preserve product form drafts during Stripe sync, allow empty slugs on new product and category forms, confirm deactivate and disconnect actions, reset email template state on content-type changes, block series publishing and cover uploads while the other is in flight, and hide empty states while tenant lists load or fail.
- Publishing, RSS and feed sync: block mutations that would strand scheduled episodes, re-check episode publish state per fan-out recipient, enqueue RSS refresh when format sort order changes, stop retrying non-idempotent feed sync writes, truncate feed titles before dedupe comparison, and remove stale series-slug episode queries.
- Validation and security: bound invite and branding request payload sizes, restrict manual job actions to processing jobs, and sign the admin tenant host binding cookie, fail closed on missing or invalid bindings, and skip tenant revoke when verification fails.

## [0.9.4] - 2026-12-25

### Fixed

- The public podcast feed builder and web catalog no longer list formats that have no published episodes, such as formats left behind after purging a Sendung.

## [0.9.3] - 2026-12-25

### Fixed

- Shared UI, Studio, admin, web and homepage: unnecessary borders were removed, table row borders no longer overlap, and header buttons and labels are aligned and centered.

## [0.9.2] - 2026-12-25

### Fixed

- Stripe checkouts with a delayed one-time payment no longer leave an incomplete subscription row; the row is created when the async payment succeeds.
- New product and category forms in Studio can be created with an empty slug, falling back to a generated slug instead of being blocked by native form validation.
- Media uploads now reject the upload promise when a 2xx response carries an invalid media payload, instead of leaving the UI stuck waiting.
- Missing episode detail pages on the public site now return 404 instead of rendering an empty client shell with 200.
- Documentation diagrams now use the emitted vp-diagram class so their spacing and responsive SVG sizing apply.

### Changed

- Active newsletter audience resolution is shared between article publish checks and notification fan-out.
- Removed the unused AdminShell wrapper from the shared UI package.

## [0.9.1] - 2026-12-25

### Fixed

- Production Next.js containers now start cleanly after the React Spectrum S2 migration: the parcel macro webpack plugin loads only during builds, so `next start` no longer needs it.

## [0.9.0] - 2026-12-25

### Fixed

- Container builds for Studio, admin, web and homepage now include pnpm patch files, so image builds succeed after the UI migration.

### Changed

- Shared UI, admin, Studio, web and homepage migrated to React Spectrum S2; Tailwind, Base UI and legacy UI layers and styles were removed, and Node 24+ is required for app builds.

## [0.8.3] - 2026-12-25

### Added

- Platform-admin on-demand S3 orphan cleanup job: scans tenant object-storage prefixes, deletes old objects no live media asset references (including tombstoned leftovers), and purges public CDN URLs.

### Fixed

- Podcast series purge no longer fails with a media-asset episode foreign-key error and completes in the background, so Studio no longer waits for deletion.
- Application startup with object storage enabled no longer fails on a circular bean dependency in the series purge job handler.

## [0.8.2] - 2026-12-25

### Fixed

- Podcast series purge previews now load quickly for large Sendungen instead of timing out in Studio.

### Changed

- Podcast series purge now runs as a background job and returns `202` with the job id immediately, so Studio no longer waits for the deletion to finish.

## [0.8.1] - 2026-12-25

### Fixed

- Private and custom RSS feeds: newly created feed snapshots now build when no presence row exists yet, so the tokenized feed URL no longer returns 404.

## [0.8.0] - 2026-12-23

### Added

- Podcast series purge: editors confirm a Sendung by typing its slug, then delete its episodes, access rules and unreferenced media while shared files stay; available in Studio, the REST API and MCP.

### Fixed

- Publishing and notifications: unpublishing applies working drafts; scheduled jobs re-check that items are still due and stop for suspended tenants; notification previews require public episodes; newsletter and email fan-out skips unpublished content and paid articles never derive email excerpts from the body; empty-recipient claims are cleared and disabled email jobs fail visibly.
- Billing and subscriptions: checkout is idempotent before a row exists and clears stale subscription ids; plan changes merge into the existing product row; expired active subscriptions no longer block checkout; every mapped checkout status runs the reactivation guard; Stripe catalog creates use deterministic idempotency keys; handled undeserialized events fail instead of being ignored.
- Accounts and memberships: membership mutations serialize under a tenant lock; re-invites clear acceptance and stale restrictions; invited memberships cannot be deactivated; login-capable admin counts are accurate; failed logins no longer rebind the tenant host, and platform login or session clear resets tenant state.
- Feed sync and import: non-HTTP feed URLs are blocked before curl download; HTTP errors fail sync instead of reporting an empty feed; future pubDates are dropped from imported drafts; duplicate and failed imports clean up assets; feed snapshots refresh on category and token changes; the RSS item cap applies after dropping ineligible episodes.
- Media and storage: S3 deletes wait for transaction commit; asset rows lock during folder moves and renames; abandoned PENDING staging assets are archived without orphan S3 objects; slug-race imports discard assets on rollback; upload keys derive extensions from the MIME type; successful uploads survive refresh errors and transient token failures; archived and tombstoned assets stop counting as live storage; late media pages fetch private previews.
- API validation and security: null list elements are rejected, taxonomy ID sets are bounded, and slug validation is shared with a 64-character unique limit; manifest asset paths stay inside the manifest or source directory; Umami unsubscribe tokens stay out of session replay and auth token caching is scoped per allowed host; Studio detail pages use canonical ID parsing.
- Studio and admin UI: team and subscriber views stay mounted on list reload, manual grants load in tenant product panels, admin-only feeds/formats/newsletter views are gated, dirty editors warn before history navigation, the media picker supports arrow-key navigation and focus return and shows load failures, and dialogs, labels, auth redirects and stale-response races are fixed.
- Web, docs and email: public catalog pages paginate, SSR theme and locale switching stay deterministic while preserving query, hash and html lang, admin login redirects preserve query filters, docs reserve the layout-top height once and serve cleanUrls config statically, and contact/register body caps, Reply-To/Mailgun sending and ALTCHA reset are fixed.
- Queue and MCP tooling: failed enqueue races retry cleanly and lapsed leases renew for the owning worker; MCP actions encode query parameters, honor list_series offset, resolve server paths from the project root and bound loopback concurrency with timeouts; export-openapi accepts the documented separator.

### Changed

- Studio dashboard loads from one overview request and article list pages no longer send full bodies to the client; homepage internal links navigate client-side.
- Dead code, unused helpers and obsolete configuration were removed across the API, queue, MCP, Studio, admin, docs and scripts.
- Workspace update and Gradle dependency scripts handle monorepo packages and double-quoted or path-form dependencies.

## [0.7.0] - 2026-12-02

### Added

- Paged subscriber download library, so large libraries load progressively in the web portal.

### Fixed

- Publishing and retrying subscriber notifications no longer answer 500 after the write commits; both responses carry the stored episode with its resolved artwork.
- Feed sync keeps the enclosure format (m4a stays m4a, PNG artwork stays PNG), reuses uploaded assets by filename, allocates tenant-wide unique slugs, skips items without a parseable date, and no longer re-issues an episode number after a failed item.
- Episode and catalog responses: public series and format lists are bounded, CDN cover URLs resolve from the loaded asset, deleting a published episode demotes its public audio, and publishing requires a public cover image.
- Studio and admin: tenant members and feed admin lists are paged, bulk publication ids are chunked to the API cap, upload confirmation retries use the long proxy deadline, remote ingest polling covers the backend budget, and membership cancel, role defaults and reader labels are correct.
- Web: the player and site shell stay mounted while auth resolves, entitled catalogs load on the signed-in home page, the home payload no longer serializes the whole catalog, theme snapshots are server-deterministic, in-flight refreshes abort on logout/login, and Umami pageviews drop query strings.
- Web/API edge cases: the missing verify-email page and BFF route are added, bodyless HEAD replies no longer become 502, proxy stream errors keep the reader's 400, platform paths are rejected in the tenant BFF proxy, and contact/register byte caps match their UTF-8 limits.
- Security and reliability: forgot-password is throttled per account, the creator's role is rechecked on scheduled publish, media jobs validate their tenant, API-key last-used writes are throttled, upload confirm survives staging-cleanup failures, bulk media delete keeps keys already removed, and the queue drains in one poll.
- Billing and import: async-failed subscriptions cancel under the row lock, the billing dashboard aggregates in SQL, invalid schedules are rejected instead of retried forever, future source pubDates are ignored, and import previews stay out of the transaction.

### Changed

- Next.js upgraded to 16.4.6 for the security fix.
- Removed dead code and duplicated helpers across the API, queue, admin, studio and podcast modules.
- Privacy policy discloses Umami session recording.

## [0.6.0] - 2026-11-28

### Added

- Explicit publication state machines for articles and episodes, with working drafts that can be reviewed before publishing.
- Studio list sorting by published date, last update or title, plus episode filters by series and title/slug search.
- Richer Studio MCP tools: episode creation with audio, duration, formats and categories; clearing episode numbers; bulk category/format replaces with a dry run; and an upstream feed-sync script for hosted archives.
- Light/dark theme toggle on the public site and in Studio.
- Public catalogs with denser grids, format filters and search.
- Configurable mail health indicator for deployments whose SMTP relay cannot do STARTTLS.

### Fixed

- Episode list returned 500 on PostgreSQL for the unfiltered list and for series-only filters (untyped NULL bind).
- Production and stage SMTP now require STARTTLS instead of silently falling back to cleartext.
- Billing and webhook races: external-id rebinds, stale downgrades and manual grants no longer revoke or duplicate entitlements.
- Queue jobs back off exponentially after failures, and coalesced follow-ups keep their slot.
- Newsletter recipient markers are claimed before enqueueing, and anonymous subscribe requests are throttled.
- Uploads use the tenant's limits, manifest audio is uploaded private, and paid bonus publications require private assets.
- Web SEO: one sitemap URL per page with hreflang, page-specific og:url, and series names instead of slugs in JSON-LD.
- Markdown tables render in article bodies, and sanitized HTML no longer carries OWASP cosmetic entities.
- List API offset means rows to skip, matching the documented contract.

### Changed

- Shared HTML-to-plain-text helper across email, search and excerpts; the sanitizer stays out of catalog bundles.
- Public catalog and search responses are bounded; dead code and duplicated feed hooks removed.

## [0.5.1] - 2026-10-31

### Added

- Public docs site `/changelog` route, synced from the root `CHANGELOG.md`.

### Fixed

- Article (and episode) Markdown body rendered as HTML on the public site: Markdown→HTML on write with sanitization, plus shared client HTML rendering.
- Studio mobile sidebar stays open when SideNav remounts.

## [0.5.0] - 2026-10-31

### Added

- Studio content MCP tools for archive/unarchive, cancel schedule, bulk publish/unpublish/delete, notify (+ preview), episode enclosure, article newsletter lists, and media rename/preview/references/limits/storage summary (hosted `/mcp` and stdio `@directwerk/mcp-studio` parity).

### Fixed

- Studio mobile sidebar closes on SideNav navigation (link click and pathname change).

## [0.4.0] - 2026-10-31

### Added

- Hosted Studio content MCP over Streamable HTTP on the API (`/mcp`), alongside the stdio `@directwerk/mcp-studio` package.
- Studio API keys page: MCP setup section with copyable configuration for OpenCode and Claude Desktop/Cursor, with the workspace host prefilled.
- Directwerk MCP server for Studio content management, plus tenant API keys with content scopes.
- Bulk podcast import through the MCP server, including a manifest builder for channel2mp3 output and OpenCode setup docs.
- Studio remembers the last open desk, and shows the tenant favicon in the sidebar and the login workspace picker.
- Short `/e/` and `/a/` content detail aliases on the public website.

### Fixed

- Studio sticky editor action bar now uses the standard card surface (rounded, ring, elevation) and sits below the mobile shell header.
- Studio tenant-name home navigation and language switching in settings.
- Mailgun API key handling hardened against accidental disclosure.

## [0.3.0] - 2026-10-30

### Added

- Studio layout / IA restructure: hub subnavs (manage, media, settings), desk landing, and tenant first-run setup checklist.
- Umami episode-play tracking for podcast plays on the public website.

### Fixed

- Mediathek appears once in the studio sidepanel (duplicate nav removed).
- Studio branding accepts an Umami website ID without a host override.
- Umami website IDs validated as UUIDs; podcast contact email required in branding.

## [0.2.0] - 2026-10-29

### Added

- Tenant contact email on the tenant admin API, surfaced in podcast RSS / iTunes owner tags.
- Studio notify-subscribers preview, delivery status and retry for publish fan-out.
- Studio subscriber entitlement debugger for diagnosing product access.
- Persistent mini-player across public site routes.
- Guided domain verification wizard in studio.
- Private-feed onboarding for new subscribers on the public site.
- Public `GET` episode-by-slug endpoint so web detail pages skip a full catalog scan.
- Brand-driven startpage with an unstretched hero, and matching brand atmosphere on the homepage and studio.
- Mailgun send-test that delivers to all tenant admins via the email job pipeline.
- Shared Fuse.js fuzzy search for studio and admin list UIs.
- Filename search in the studio media library.
- Rename a media asset from its first content reference.

### Changed

- Pinned the workspace to Node 24 and pnpm 10.x, and removed the legacy `.npmrc`.
- Studio Schreiben desk labels renamed to Artikel.
- Email notify publish flow uses locale-aware deep links.

### Fixed

- Public site LCP and SSR: seed catalog pages like home, cache anonymous BFF reads, preload only the true LCP image, drop the hero opacity entrance delay, wrap long brand titles, and keep SSR detail visible while entitled fetches run.
- Studio media library: truthful folder counts, orphan filter, content references, inline audio player, grouped Mediathek search, rename-from-reference UX, move-dialog target stability, and page/search for directories.
- Studio uploads no longer 502 under Coolify: spool before S3 PUT and raise the idle timeout / Traefik labels.
- Episode create keeps selected audio across redirect; article/episode editors, lists and RSS import share parameterised clients with BFF pagination allowlists.
- Stripe live status resolves outside the webhook transaction; canceled rows can rebind; currencies that `priceCents` cannot express are rejected.
- Cross-origin studio logout and tenant-select are rejected.
- Feed and asset safety: cap private snapshot URL lifetime, durable feed-presence invalidation, refuse deleting media still used by published content, and map status-carrying exceptions correctly.
- Analytics: episode identity on download events; Umami branding requires website ID and server; session-replay recorder deferred past hydration / with `lazyOnload`.
- Queue and email: one failing queue no longer starves `pollAll`; after-commit failures no longer fail the request; email transport config validated at startup; Mailgun test uses the email job + template path.
- Misc API: paged episode/article lists, media offset paging, 404 for known-missing slugs, bodyless DELETE through the tenant BFF, robots/sitemap kept out of the locale proxy, and batch rights IDs through the platform proxy.

## [0.1.1] - 2026-10-22

### Changed

- Updated the frontend toolchain: Next.js 16.4.2, React 19.3.1, refreshed testing dependencies, Node 24 / pnpm 12 engine constraints, and workspace policies for minimum release age and dependency trust.

## [0.1.0] - 2026-10-20

First tagged release of the Directwerk platform (REST API, creator studio, public site, admin, homepage and docs).

### Added

- Multi-tenant, API-first platform: verified `Host` to tenant resolution, per-tenant authorization and a REST API documented by OpenAPI.
- Role model (`PLATFORM_ADMIN`, `TENANT_ADMIN`, `EDITOR`, `SUBSCRIBER`, `GUEST`) with tenant memberships, invitations and optional per-member permission limits.
- Feature modules with server-side gating: `DIGITAL_CONTENT`, `PODCAST`, `PODCAST_RSS`, `FEED_BUILDER`, `ARTICLES`, `ARTICLE_RSS`, `ARTICLE_FEED_BUILDER` and `BONUS_CONTENT`.
- Creator studio: write and podcast desks, media library with folders and direct S3 uploads, formats and categories, products and access rules, subscriber directory, team management and analytics.
- Public site and subscriber portal: content catalog, private feeds, bonus downloads, account settings and a billing portal.
- Platform admin: tenant creation and suspension, module assignment, job queue, audit log and domain verification.
- Podcast publishing: series and episodes, public and private RSS feeds, a custom feed builder and per-subscriber feed tokens.
- Articles and newsletter: article RSS, RSS import into the write desk, and newsletter lists with public subscribe and publish fan-out.
- Product-based entitlements with `LEVEL` and `PACKAGE` access rules, manual grants, and billing sources for Stripe, Patreon and Steady — including Stripe Connect checkout, portal and webhooks.
- Transactional email and background jobs: SMTP and Mailgun transports, templates, retries and a database-backed job queue.
- Tenant branding: logo, favicon, custom domains and per-tenant Umami analytics settings.
- German and English path-based localisation across studio, web, admin, homepage and docs.
- Public documentation site with operator guides, API reference and an OpenAPI changelog, plus the platform marketing site.

### Changed

- Assets live in S3 under tenant-prefixed public and private keys; private downloads are served only through entitlement-checked signed URLs.
- Tenant customisation comes from one site config (branding, enabled modules, feed URLs) instead of per-page refetches.
- Content access is evaluated per asset instead of relying on the `SUBSCRIBER` role alone.
- The public namespace uses same-origin feed proxies for podcast and article feeds.

### Fixed

- Private feed tokens are cryptographically random and rotatable, and custom feeds always apply the entitlement filter.
- Stripe, Patreon and Steady webhook signatures are verified before processing.
- The media library keeps the folder the user navigated to when an upload finishes, and stale responses can no longer overwrite a newer folder load.
- Large directory reads no longer issue per-row queries: tenant members load in one query and platform lists are paged.
- Invitations record a `USER_INVITED` audit event.
- Umami analytics honours the configured mask level and no longer uses a closed HTTP client while events are in flight.

### Security

- Pre-signed uploads are restricted by MIME type and size, and staging keys are scoped to `{tenant}/staging/`.
- Module gates, private asset access and feed tokens are enforced server-side, never in the UI.

# AGENTS.md — Whitelabel Publisher Platform

## Project Overview

Multi-tenant **API-first** podcast SaaS. **Primary audience:** non-technical creators who use
**`directwerk-studio`** (dashboard) and **`directwerk-web`** (public site) on their domain. The REST API
is the contract; agencies may build custom frontends against the same endpoints.

See [`docs/platform-design.md`](docs/platform-design.md) for the full design specification. **How to run / deploy the API:**
[`Directwerk/docs/build-and-deploy.md`](Directwerk/docs/build-and-deploy.md) (Compose Postgres +
Mailpit, host `bootRun`, Docker image, Coolify/prod). **Public docs site:** [`directwerk-docs/`](directwerk-docs/) (VitePress). OpenAPI export: `./Directwerk/gradlew :directwerk-app:exportOpenApi`. Companion docs: [`docs/poc-alpha-setup.md`](docs/poc-alpha-setup.md),
[`Directwerk/docs/jobs-and-email.md`](Directwerk/docs/jobs-and-email.md),
[`Directwerk/docs/multi-tenancy.md`](Directwerk/docs/multi-tenancy.md),
[`docs/user-backend-implementation.md`](docs/user-backend-implementation.md),
[`docs/directwerk-studio-implementation.md`](docs/directwerk-studio-implementation.md),
[`docs/directwerk-admin-implementation.md`](docs/directwerk-admin-implementation.md),
[`docs/directwerk-studio.md`](docs/directwerk-studio.md),
[`docs/content-creation-implementation.md`](docs/content-creation-implementation.md),
[`docs/content-platform-strategy.md`](docs/content-platform-strategy.md),
[`docs/content-subscriptions-and-entitlements.md`](docs/content-subscriptions-and-entitlements.md),
[`docs/payment.md`](docs/payment.md),
[`docs/state-machines.md`](docs/state-machines.md),
[`docs/patreon-steady-integration.md`](docs/patreon-steady-integration.md),
[`docs/product-naming.md`](docs/product-naming.md), [`docs/asset-storage.md`](docs/asset-storage.md).
Manual API tests: [`Directwerk/http/`](Directwerk/http/). Product UIs are `directwerk-admin`,
`directwerk-studio`, and `directwerk-web`.

**Public docs site:** [`directwerk-docs/`](directwerk-docs/) (VitePress). Internal doc index: [`docs/README.md`](docs/README.md).

**Stack**: Java 21 · Spring Boot 4.1.0 · Gradle 9.x · Flyway 12+ · PostgreSQL 19 (beta) · Hetzner/Bunny S3 (EU) · Stripe Connect · Patreon/Steady API

Alpha storage: `Directwerk/directwerk-digital` (`MediaAsset`, S3, upload-url/confirm, private
presign). See [`docs/asset-storage.md`](docs/asset-storage.md). Podcast Phase 3 domain brief:
[`Directwerk/directwerk-podcast/README.md`](Directwerk/directwerk-podcast/README.md).

**Reference frontends (default bundled apps for creators):**
- `directwerk-studio/` — **creator dashboard** (see [`docs/directwerk-studio.md`](docs/directwerk-studio.md))
- `directwerk-web/` — public site + subscriber portal (Phase 9)
- `directwerk-admin/` — platform superadmin dashboard (Phase 5)
- `homepage/` — **platform marketing site** + API excerpt at `/developers` ([`homepage/README.md`](homepage/README.md))
- `directwerk-docs/` — **public documentation** (VitePress — install, operators, API reference)

**Deployment**: Docker via Coolify on Hetzner Cloud — see [`Directwerk/docs/build-and-deploy.md`](Directwerk/docs/build-and-deploy.md)

**Package**: `de.pnnit.directwerk`

## Build / Dev / Test Commands

All Directwerk commands run from `Directwerk/` (not the parent `directwerk/` folder).
Full detail: [`Directwerk/docs/build-and-deploy.md`](Directwerk/docs/build-and-deploy.md).

```sh
cd Directwerk
cp .env.example .env                    # set secrets once
docker compose up -d                    # Postgres :5433 + Mailpit :1025 / UI :8025
./gradlew :directwerk-app:bootRun       # profile=local from .env

./gradlew test
./gradlew :directwerk-app:bootJar

# Optional Flyway CLI (app also migrates on startup)
set -a && source .env && set +a
./gradlew :directwerk-app:flywayMigrate

# Full stack in containers
docker compose --profile stack up --build
```

**Local endpoints:**

- Health: `http://localhost:8080/actuator/health`
- Swagger: `http://localhost:8080/swagger-ui.html`
- Mailpit UI: `http://127.0.0.1:8025`
- Directwerk admin / example FE: `http://localhost:3001` / `http://localhost:3000`
- Docs site: `http://localhost:5173` (`pnpm --filter directwerk-docs dev`)

## MCP tooling (Studio content)

**Hosted (preferred):** Streamable HTTP on the API at `{API}/mcp`, authenticated with
`Authorization: Bearer dwk_…` and tenant `Host` / `X-Tenant-Host`. Studio → Settings → API keys
shows a copy-paste remote config. OpenCode remote entries should set `oauth: false`.

**Local stdio:** [`packages/mcp-studio`](packages/mcp-studio/README.md) for monorepo developers
(and filesystem bulk import). The root [`opencode.json`](opencode.json) registers stdio for every
session. It contains **no secrets**: `{env:DIRECTWERK_API_KEY}` and the required
`{env:DIRECTWERK_TENANT_HOST}` (both export in `~/.bashrc`; an unset tenant host resolves empty and
the server exits); the `bash -ic` wrapper is required because OpenCode's background service keeps its startup environment.

```sh
pnpm --filter @directwerk/mcp-studio build   # after changing src/
opencode mcp list                            # must show ✓ directwerk-studio connected
```

Editing `dist/` does not reload a running server - save the config or reconnect via `/mcps`.
Bulk import: `import_podcast_manifest` + [`scripts/build-manifest.py`](packages/mcp-studio/scripts/build-manifest.py);
flow, manifest schema, and backend constraints (64-char slug limit, format required before publish,
back-dating via publish `publishedAt`, schedule field `scheduledAt`) are documented in the package
README. Upstream feed sync for the hosted archives: `packages/mcp-studio/scripts/sync-feeds.mjs`
(config `scripts/feeds.json`, runbook `packages/mcp-studio/docs/feed-sync.md`). It imports only
missing episodes and is safe to re-run.

Keep MCP tools in lockstep with controller changes, same as Bruno and `http/`.

## Domain Model (summary)

**Core entities:** Tenant, User, TenantMembership, PodcastSeries, Episode, Format, Category,
SubscriptionProduct, ProductAccessRule, Subscription, SubscriberFeed (default private),
CustomFeed (feed builder), MediaAsset, DigitalPublication.

**Billing sources:** `STRIPE`, `PATREON`, `STEADY`, `MANUAL` — unified product-based entitlements (LEVEL + PACKAGE).

**Roles:** `PLATFORM_ADMIN`, `TENANT_ADMIN`, `EDITOR`, `SUBSCRIBER`, `GUEST`.

**Feature modules:** `DIGITAL_CONTENT` (base) → `PODCAST` → `PODCAST_RSS` → `FEED_BUILDER`, and in
parallel → `ARTICLES` → `ARTICLE_RSS` → `ARTICLE_FEED_BUILDER`, and → `BONUS_CONTENT`
(entitlement-gated subscriber downloads, independent of podcast/article content).
`ModuleService` + `@RequiresModule` AOP — see README Feature Modules section.

Multi-tenancy: verified `Host` → `TenantContext`, JWT `tenant_id` cross-check, Hibernate
`tenantFilter` + write guards. Details: [`Directwerk/docs/multi-tenancy.md`](Directwerk/docs/multi-tenancy.md).

## API-First Rules

1. Every feature must have REST endpoints — no UI-only workflows
2. OpenAPI spec is a product deliverable; keep in sync with code
3. Reference frontends (`directwerk-web`) call the same public API customers use — no private shortcuts
4. Use structured error `code` fields for integrators
5. **Bruno + http stay in lockstep with controllers** — update
   [`Directwerk/bruno/`](Directwerk/bruno/) **and** [`Directwerk/http/`](Directwerk/http/) in the
   **same change** as every new/changed REST endpoint (paths, request/response shapes, status codes,
   error `code`s). Do not ship controller work without Bruno coverage.

## Code Style

Follow [`projects/courses/AGENTS.md`](../courses/AGENTS.md) Java conventions.

### Next.js UI

The five Next.js apps in this directory use Tailwind CSS v4 and the shared
shadcn-based `@directwerk/ui` package in `packages/ui`. This is a directwerk-scoped
exception to the monorepo's general “no Tailwind” convention; do not extend it
to unrelated projects without an explicit migration.

- Import shared primitives directly from `@directwerk/ui/components/*`; no barrels.
- Keep domain logic in the app and reusable presentation in `packages/ui`.
- Use semantic theme tokens and `BrandTheme` for tenant primary colors.
- Follow [`docs/ui-system.md`](docs/ui-system.md) for responsive and accessibility
  expectations.

Package layout includes: `modules/digital/`, `modules/podcast/`, `feeds/`, `integrations/`,
`payments/`, `storage/`, `multitenancy/`.

## Security Rules

1. Feed tokens must be cryptographically random (128+ bits); rotatable
2. Custom feeds must always apply entitlement filter — never leak paid episodes
3. **All assets in S3** — tenant-prefixed keys; `public/` vs `private/` visibility enforced
4. Private assets only via `AssetAccessService` signed URLs after entitlement check
5. **Module gating** — `@RequiresModule` before presign; `DIGITAL_CONTENT` is core; optional modules gate podcast/subscription flows — see [`docs/asset-storage.md`](docs/asset-storage.md#module-gating)
6. **Role vs subscription** — `SUBSCRIBER` role ≠ paid access; entitlements evaluated per asset — see [`docs/asset-storage.md`](docs/asset-storage.md#access-control-model)
7. Verify all webhook signatures (Stripe, Patreon, Steady)
8. Pre-signed S3 uploads: mime/size allow-lists; keys scoped to `{tenant}/staging/`
9. Never log pre-signed S3 URLs
10. No secrets in code — env vars via `@ConfigurationProperties`

## Files to Never Commit

`.env`, `.env.local`, `application-prod.yml` (if contains secrets), `build/`, `.gradle/`,
database credentials, Stripe/Patreon/Steady keys, S3 credentials.

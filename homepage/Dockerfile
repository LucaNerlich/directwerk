# syntax=docker/dockerfile:1
#
# Coolify
#   Base Directory: repository root (.) — not homepage/
#   Dockerfile: homepage/Dockerfile
#   Port: 3005
#
# Local:
#   docker build -f homepage/Dockerfile -t homepage:local .

FROM node:24-alpine AS build
WORKDIR /workspace

ENV PNPM_HOME="/root/.local/share/pnpm"
ENV PATH="${PNPM_HOME}/bin:${PATH}"
# Keep the pnpm version in sync with the root package.json ("packageManager" and
# engines.pnpm). Use the npm/JS install, not the get.pnpm.io standalone native
# binary: on Alpine (musl) that native binary cannot delegate to a 10.x
# packageManager pin and fails closed with ERR_PNPM_PNPM_ENGINE_IDENTITY_UNVERIFIABLE
# because pnpm never published a 10.x musl platform binary (pnpm/pnpm#13622). The JS
# install has no native binary to verify and matches the pin, so it never delegates.
RUN apk add --no-cache bash \
    && npm install -g pnpm@10.33.2

COPY . /ctx
RUN chmod +x /ctx/scripts/docker-assemble-app.sh \
    && /ctx/scripts/docker-assemble-app.sh homepage

RUN --mount=type=cache,target=/root/.local/share/pnpm/store \
    pnpm install --frozen-lockfile --filter homepage... --filter directwerk-apps

ENV NEXT_TELEMETRY_DISABLED=1
# `NEXT_PUBLIC_*` is inlined at build time; the homepage build fails without it.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
# NEXT_PUBLIC_* values are inlined at build time; a runtime env alone is a no-op.
ARG NEXT_PUBLIC_DOCS_URL=https://docs.directwerk.org
ENV NEXT_PUBLIC_DOCS_URL=${NEXT_PUBLIC_DOCS_URL}
ARG NEXT_PUBLIC_SWAGGER_URL
ENV NEXT_PUBLIC_SWAGGER_URL=${NEXT_PUBLIC_SWAGGER_URL}
# Optional Umami analytics — read at build time for CSP and inlined into the page.
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID
ENV NEXT_PUBLIC_UMAMI_WEBSITE_ID=${NEXT_PUBLIC_UMAMI_WEBSITE_ID}
ARG NEXT_PUBLIC_UMAMI_URL
ENV NEXT_PUBLIC_UMAMI_URL=${NEXT_PUBLIC_UMAMI_URL}
ARG NEXT_PUBLIC_UMAMI_SAMPLE_RATE=0.25
ENV NEXT_PUBLIC_UMAMI_SAMPLE_RATE=${NEXT_PUBLIC_UMAMI_SAMPLE_RATE}
ARG NEXT_PUBLIC_UMAMI_MASK_LEVEL=moderate
ENV NEXT_PUBLIC_UMAMI_MASK_LEVEL=${NEXT_PUBLIC_UMAMI_MASK_LEVEL}
ARG NEXT_PUBLIC_UMAMI_MAX_DURATION=300000
ENV NEXT_PUBLIC_UMAMI_MAX_DURATION=${NEXT_PUBLIC_UMAMI_MAX_DURATION}
RUN mkdir -p homepage/public \
    && pnpm --filter homepage build \
    && pnpm deploy --filter=homepage --prod --legacy /deploy \
    && cp -a homepage/.next /deploy/.next \
    && cp -a homepage/public /deploy/public

FROM node:24-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3005
ENV HOSTNAME=0.0.0.0

RUN addgroup -S nextjs && adduser -S nextjs -G nextjs

COPY --from=build --chown=nextjs:nextjs /deploy ./
COPY --from=build --chown=nextjs:nextjs /workspace/packages/next-config /packages/next-config

USER nextjs
EXPOSE 3005

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["sh", "-c", "node node_modules/next/dist/bin/next start -p ${PORT}"]

# Backend image (API + worker). Build context must be the REPO ROOT (bun workspace).
#   docker build -f src/backend/Dockerfile -t ledgerly-backend .
FROM oven/bun:1.4-alpine AS deps
WORKDIR /app
COPY package.json bun.lock ./
COPY src/backend/package.json ./src/backend/package.json
COPY src/frontend/package.json ./src/frontend/package.json
# Backend runtime deps only: no devDependencies, no frontend workspace, and no
# peer installs (better-auth's optional Next/React peers alone add ~370 MB).
RUN bun install --frozen-lockfile --production --omit peer --filter ledgerly-backend
# prisma-client-js generates into the installed @prisma/client, so generate here
# and ship the node_modules that already contain the client.
COPY src/backend/prisma ./src/backend/prisma
COPY src/backend/prisma.config.ts ./src/backend/prisma.config.ts
RUN apk add --no-cache openssl && cd src/backend && bun run db:generate

# Only PostgreSQL is deployed. Keep the generated client and migrate deploy,
# excluding the other compilers, Studio UI, declaration files and source maps.
# Prisma's local dev database embeds two copies of PostgreSQL. Production
# migrations use the native schema engine against the external database.
# The Bun client loads its .wasm-base64.js copy. Keep that and check it
# before dropping the duplicate edge WASM and unused browser/FP date bundles.
RUN cd node_modules/.bun && \
    test -s @prisma+client@*/node_modules/.prisma/client/query_compiler_fast_bg.wasm-base64.js && \
    find . -type f \( -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' \) -delete && \
    rm -rf prisma@*/node_modules/prisma/build/studio.* \
      @prisma+get-platform@*/node_modules/@prisma/get-platform/dist/test-utils \
      @prisma+dev@*/node_modules/@prisma/dev/dist/runtime-assets \
      @electric-sql+pglite@*/node_modules/@electric-sql/pglite/dist/*.wasm \
      @electric-sql+pglite@*/node_modules/@electric-sql/pglite/dist/*.data \
      @electric-sql+pglite@*/node_modules/@electric-sql/pglite/dist/*.tar.gz \
      effect@*/node_modules/effect/src \
      @prisma+studio-core@*/node_modules/@prisma/studio-core/dist/ui \
      @prisma+studio-core@*/node_modules/@prisma/studio-core/dist/metafile-*.json \
      date-fns@*/node_modules/date-fns/fp \
      date-fns@*/node_modules/date-fns/cdn* \
      date-fns@*/node_modules/date-fns/locale/*/cdn* \
      date-fns@*/node_modules/date-fns/locale/cdn* \
      @prisma+client@*/node_modules/.prisma/client/query_compiler_fast_bg.wasm \
      prisma@*/node_modules/prisma/build/query_compiler_* \
      @prisma+client@*/node_modules/@prisma/client/runtime/query_compiler_*

FROM oven/bun:1.4-alpine AS runtime
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY src/backend ./src/backend
# Push notifications reuse the canonical localized catalogs from the frontend.
COPY src/frontend/src/i18n ./src/frontend/src/i18n
# Copied AFTER the source: node_modules is dockerignored, so the source COPY
# never shadows it.
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/src/backend/node_modules ./src/backend/node_modules
# Release notes served by /api/settings/release: the CHANGELOG.md of the commit being built.
# Last, so a release-only commit reuses every layer above.
COPY CHANGELOG.md ./CHANGELOG.md
WORKDIR /app/src/backend
USER bun
EXPOSE 3001
# Apply migrations, run the idempotent seed, then start the server.
CMD ["sh", "-c", "bun run db:deploy && bun run db:seed && bun run start"]

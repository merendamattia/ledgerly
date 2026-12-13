# Backend image (API + worker). Build context must be the REPO ROOT (bun workspace).
#   docker build -f src/backend/Dockerfile -t ledgerly-backend .
FROM oven/bun:1.4-slim AS deps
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
RUN cd src/backend && bun run db:generate

FROM oven/bun:1.4-slim AS runtime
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

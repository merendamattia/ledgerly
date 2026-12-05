# Frontend image. Build context must be the REPO ROOT (bun workspace).
#   docker build -f src/frontend/Dockerfile --build-arg NEXT_PUBLIC_API_URL=https://api.example .
# NEXT_PUBLIC_API_URL is baked into the client bundle at build time.
FROM oven/bun:1.3 AS build
WORKDIR /app
COPY package.json bun.lock ./
COPY src/backend/package.json ./src/backend/package.json
COPY src/frontend/package.json ./src/frontend/package.json
RUN bun install --frozen-lockfile
COPY CHANGELOG.md ./CHANGELOG.md
# Backend source is needed for the typed RPC import + its generated Prisma types.
COPY src/backend ./src/backend
COPY src/frontend ./src/frontend
WORKDIR /app/src/backend
RUN bun run db:generate
WORKDIR /app/src/frontend
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_APPLE_PAY_SHORTCUT_URL=https://www.icloud.com/shortcuts/482dbff891ee48098294df6ac773702f
ENV NEXT_PUBLIC_APPLE_PAY_SHORTCUT_URL=$NEXT_PUBLIC_APPLE_PAY_SHORTCUT_URL
# Type-checked by the CI frontend job; see next.config.ts.
RUN NEXT_SKIP_TYPECHECK=1 bun run build

# Runtime ships only the traced standalone server (no node_modules, no sources).
FROM oven/bun:1.3-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
# Owned by `bun` so Next can write its runtime cache (.next/cache: ISR, optimized images).
COPY --from=build --chown=bun:bun /app/src/frontend/.next/standalone ./
WORKDIR /app/src/frontend
USER bun
EXPOSE 3000
CMD ["bun", "server.js"]
